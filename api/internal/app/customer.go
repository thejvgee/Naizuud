package app

// Харилцагчийн вэб/апп-д зориулсан endpoint-ууд: /public/* (нэвтрэлтгүй), /my/* (нэвтэрсэн).

import (
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ---------- Нийтийн ----------

// publicRoutes: идэвхтэй чиглэлүүд, үнэ, хугацаа. Агуулахын хаяг зөвхөн нэвтэрсэн хэрэглэгчид.
func (a *App) publicRoutes(w http.ResponseWriter, r *http.Request) error {
	rs, err := a.loadRoutes(r.Context(), a.db, `where active`)
	if err != nil {
		return err
	}
	for i := range rs {
		rs[i].WarehouseAddress = ""
	}
	return ok(w, rs)
}

func (a *App) publicBranches(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+branchCols+` from branches where active order by created_at`)
	bs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Branch])
	if err != nil {
		return err
	}
	return ok(w, bs)
}

func (a *App) publicCompany(w http.ResponseWriter, r *http.Request) error {
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	return ok(w, s.Company)
}

// publicOps: харилцагчид харагдах үйлчилгээний нөхцөл (хадгалалт, хүргэлт, урамшуулал)
func (a *App) publicOps(w http.ResponseWriter, r *http.Request) error {
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	return ok(w, s.Ops)
}

// ---------- Миний ----------

func (a *App) myRoutes(w http.ResponseWriter, r *http.Request) error {
	p, err := a.getProfile(r.Context(), actorOf(r).ID)
	if err != nil {
		return err
	}
	rs, err := a.loadRoutes(r.Context(), a.db, `where active`)
	if err != nil {
		return err
	}
	code := ""
	if p.CustomerCode != nil {
		code = *p.CustomerCode
	}
	rep := strings.NewReplacer("{code}", code, "{phone}", p.Phone)
	for i := range rs {
		rs[i].WarehouseAddress = rep.Replace(rs[i].WarehouseAddress)
	}
	return ok(w, rs)
}

func (a *App) myParcels(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+parcelCols+` from parcels where customer_id = $1 order by updated_at desc limit 1000`, actorOf(r).ID)
	ps, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Parcel])
	if err != nil {
		return err
	}
	if err := a.decorate(r.Context(), ps...); err != nil {
		return err
	}
	return ok(w, ps)
}

func (a *App) myPayments(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+paymentCols+` from payments where customer_id = $1 and status <> 'failed' order by created_at desc limit 200`, actorOf(r).ID)
	ps, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Payment])
	if err != nil {
		return err
	}
	return ok(w, ps)
}

func (a *App) myParcelEvents(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select e.id, e.parcel_id::text, e.status_id::text, null::text, e.note, e.created_at
		from parcel_events e join parcels p on p.id = e.parcel_id
		where e.parcel_id = $1 and p.customer_id = $2 order by e.created_at, e.id`, r.PathValue("id"), actorOf(r).ID)
	es, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ParcelEvent])
	if err != nil {
		return err
	}
	return ok(w, es)
}

// myTrack: трак кодоор хайх. Өөрийнх бол дэлгэрэнгүй; эзэнгүй бол «ирсэн, бүртгүүлэх боломжтой»;
// өөр хүнийх эсвэл байхгүй бол адилхан «олдсонгүй» (бусдын мэдээлэл задруулахгүй).
func (a *App) myTrack(w http.ResponseWriter, r *http.Request) error {
	p, err := a.getParcel(r.Context(), a.db, `track_code = $1`, normCode(r.PathValue("code")))
	if err == pgx.ErrNoRows {
		return ok(w, map[string]any{"state": "not_found"})
	}
	if err != nil {
		return err
	}
	me := actorOf(r).ID
	switch {
	case p.CustomerID != nil && *p.CustomerID == me:
		_ = a.decorate(r.Context(), p)
		return ok(w, map[string]any{"state": "mine", "parcel": p})
	case p.CustomerID == nil:
		return ok(w, map[string]any{"state": "unclaimed", "route_id": p.RouteID})
	default:
		return ok(w, map[string]any{"state": "not_found"})
	}
}

// myRegisterParcel: трак кодыг урьдчилан бүртгэх. Агуулахад ирсэн эзэнгүй ачаа байвал өөрт холбоно.
func (a *App) myRegisterParcel(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TrackCode string `json:"track_code"`
		RouteID   string `json:"route_id"`
		Note      string `json:"note"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	code := normCode(in.TrackCode)
	if len(code) < 6 || len(code) > 40 {
		return errf(http.StatusBadRequest, "Трак код буруу байна")
	}
	ac := actorOf(r)
	var out *Parcel
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var branch *string
		_ = tx.QueryRow(r.Context(), `select branch_id::text from profiles where id = $1`, ac.ID).Scan(&branch)
		p, err := a.getParcel(r.Context(), tx, `track_code = $1 for update`, code)
		switch {
		case err == pgx.ErrNoRows:
			route, err := a.getRoute(r.Context(), tx, in.RouteID)
			if err != nil || !route.Active {
				return errf(http.StatusBadRequest, "Чиглэлээ сонгоно уу")
			}
			p = &Parcel{TrackCode: code, CustomerID: &ac.ID, RouteID: route.ID, BranchID: branch, StatusID: route.Statuses[0].ID, Note: strings.TrimSpace(in.Note)}
			if err := saveParcel(r.Context(), tx, p); err != nil {
				return err
			}
			if err := addEvent(r.Context(), tx, p.ID, p.StatusID, ac, "Харилцагч бүртгэсэн"); err != nil {
				return err
			}
		case err != nil:
			return err
		case p.CustomerID == nil:
			p.CustomerID = &ac.ID
			if p.BranchID == nil {
				p.BranchID = branch
			}
			if n := strings.TrimSpace(in.Note); n != "" {
				p.Note = n
			}
			if err := saveParcel(r.Context(), tx, p); err != nil {
				return err
			}
		case *p.CustomerID == ac.ID:
			if n := strings.TrimSpace(in.Note); n != "" && n != p.Note {
				p.Note = n
				if err := saveParcel(r.Context(), tx, p); err != nil {
					return err
				}
			}
		default:
			return errf(http.StatusConflict, "Энэ трак код өөр хэрэглэгч дээр бүртгэлтэй байна. Асуудал гарвал салбартай холбогдоно уу.")
		}
		a.audit(r.Context(), tx, ac, "parcel.customer_register", "parcel", code, nil)
		out = p
		return nil
	})
	if err != nil {
		return err
	}
	return ok(w, out)
}

// myDeleteParcel: агуулахад ирээгүй (эхний төлөвт) өөрийн бүртгэлийг устгах.
func (a *App) myDeleteParcel(w http.ResponseWriter, r *http.Request) error {
	ac := actorOf(r)
	tag, err := a.db.Exec(r.Context(), `delete from parcels p using route_statuses s
		where p.id = $1 and p.customer_id = $2 and s.id = p.status_id and s.sort = 1 and p.weight_kg = 0 and not p.paid`,
		r.PathValue("id"), ac.ID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errf(http.StatusConflict, "Агуулахад ирсэн ачааг устгах боломжгүй")
	}
	return noContent(w)
}

func (a *App) myProfile(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name     string  `json:"name"`
		BranchID *string `json:"branch_id"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.BranchID != nil {
		var n int
		_ = a.db.QueryRow(r.Context(), `select count(*) from branches where id::text = $1 and active`, *in.BranchID).Scan(&n)
		if n == 0 {
			return errf(http.StatusBadRequest, "Салбар олдсонгүй")
		}
	}
	rows, _ := a.db.Query(r.Context(), `update profiles set name = $2, branch_id = coalesce($3::uuid, branch_id) where id = $1 returning `+profileCols,
		actorOf(r).ID, strings.TrimSpace(in.Name), in.BranchID)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile])
	if err != nil {
		return err
	}
	return ok(w, p)
}

func (a *App) myPay(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ParcelIDs []string `json:"parcel_ids"`
		PromoCode string   `json:"promo_code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if len(in.ParcelIDs) == 0 {
		return errf(http.StatusBadRequest, "Төлөх ачаагаа сонгоно уу")
	}
	p, inv, err := a.createQPayInvoice(r, actorOf(r).ID, in.ParcelIDs, nil, in.PromoCode)
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"payment_id": p.ID, "invoice_id": inv.InvoiceID, "qr_text": inv.QRText, "qr_image": inv.QRImage, "urls": inv.URLs, "amount": p.Amount})
}

func (a *App) myPaymentStatus(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	var n int
	_ = a.db.QueryRow(r.Context(), `select count(*) from payments where id::text = $1 and customer_id = $2`, id, actorOf(r).ID).Scan(&n)
	if n == 0 {
		return errNotFound
	}
	st, err := a.checkQPay(r.Context(), id)
	if err != nil {
		return err
	}
	return ok(w, map[string]string{"status": st})
}

func (a *App) myPushToken(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Token    string `json:"token"`
		Platform string `json:"platform"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.Token == "" {
		return errf(http.StatusBadRequest, "token хоосон")
	}
	if !contains([]string{"", "expo", "fcm", "web"}, in.Platform) {
		return errf(http.StatusBadRequest, "platform буруу")
	}
	_, err := a.db.Exec(r.Context(), `insert into push_tokens (profile_id, token, platform) values ($1, $2, coalesce(nullif($3, ''), 'expo'))
		on conflict do nothing`, actorOf(r).ID, in.Token, in.Platform)
	if err != nil {
		return err
	}
	return noContent(w)
}

// devQPayPay: зөвхөн APP_ENV=dev ба QPay тохируулаагүй үед — туршилтын төлбөрийг төлсөн болгоно.
func (a *App) devQPayPay(w http.ResponseWriter, r *http.Request) error {
	if a.cfg.Env != "dev" {
		return errNotFound
	}
	if _, isMock := a.qpay.(mockQPay); !isMock {
		return errNotFound
	}
	id := r.PathValue("id")
	var n int
	_ = a.db.QueryRow(r.Context(), `select count(*) from payments where id::text = $1 and customer_id = $2`, id, actorOf(r).ID).Scan(&n)
	if n == 0 {
		return errNotFound
	}
	if err := a.markPaid(r.Context(), id); err != nil {
		return err
	}
	return ok(w, map[string]string{"status": "paid"})
}
