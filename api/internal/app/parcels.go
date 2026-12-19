package app

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

func itoa(i int) string { return strconv.Itoa(i) }

// prefixCols нь "id::text, name" → "p.id::text, p.name".
func prefixCols(cols, alias string) string {
	parts := strings.Split(cols, ",")
	for i, c := range parts {
		parts[i] = alias + "." + strings.TrimSpace(c)
	}
	return strings.Join(parts, ", ")
}

// branchScope нь салбарын ажилтныг зөвхөн өөрийн салбарын ачаагаар хязгаарлана.
func branchScope(ac actor) *string {
	if ac.Role == "branch_staff" {
		if ac.BranchID == nil {
			none := "00000000-0000-0000-0000-000000000000"
			return &none
		}
		return ac.BranchID
	}
	return nil
}

func (a *App) getParcel(ctx context.Context, q querier, where string, args ...any) (*Parcel, error) {
	rows, _ := q.Query(ctx, `select `+parcelCols+` from parcels where `+where, args...)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Parcel])
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (a *App) checkScope(r *http.Request, p *Parcel) error {
	if b := branchScope(actorOf(r)); b != nil && (p.BranchID == nil || *p.BranchID != *b) {
		return errForbidden
	}
	return nil
}

func (a *App) listParcels(w http.ResponseWriter, r *http.Request) error {
	qs := r.URL.Query()
	where, args := []string{"true"}, []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where = append(where, strings.ReplaceAll(cond, "$?", "$"+itoa(len(args))))
	}
	if v := qs.Get("route_id"); v != "" {
		add("p.route_id = $?", v)
	}
	if v := qs.Get("status_id"); v != "" {
		add("p.status_id = $?", v)
	}
	if v := qs.Get("branch_id"); v != "" {
		add("p.branch_id = $?", v)
	}
	if b := branchScope(actorOf(r)); b != nil {
		add("p.branch_id = $?", *b)
	}
	switch qs.Get("paid") {
	case "yes":
		where = append(where, "p.paid")
	case "no":
		where = append(where, "not p.paid")
	}
	if qs.Get("owner") == "none" {
		where = append(where, "p.customer_id is null")
	}
	if v := strings.TrimSpace(qs.Get("q")); v != "" {
		args = append(args, "%"+v+"%", "%"+normCode(v)+"%")
		n1, n2 := itoa(len(args)-1), itoa(len(args))
		where = append(where, `(p.track_code ilike $`+n2+` or p.note ilike $`+n1+` or c.phone ilike $`+n1+` or c.name ilike $`+n1+` or c.customer_code ilike $`+n1+`)`)
	}
	rows, _ := a.db.Query(r.Context(), `select `+prefixCols(parcelCols, "p")+` from parcels p left join profiles c on c.id = p.customer_id
		where `+strings.Join(where, " and ")+` order by p.updated_at desc limit 5000`, args...)
	ps, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Parcel])
	if err != nil {
		return err
	}
	if err := a.decorate(r.Context(), ps...); err != nil {
		return err
	}
	return ok(w, ps)
}

func (a *App) parcelByCode(w http.ResponseWriter, r *http.Request) error {
	p, err := a.getParcel(r.Context(), a.db, `track_code = $1`, normCode(r.PathValue("code")))
	if err != nil {
		return err
	}
	if err := a.decorate(r.Context(), p); err != nil {
		return err
	}
	return ok(w, p)
}

func (a *App) parcelEvents(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select id, parcel_id::text, status_id::text, actor_id::text, note, created_at
		from parcel_events where parcel_id = $1 order by created_at, id`, r.PathValue("id"))
	es, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ParcelEvent])
	if err != nil {
		return err
	}
	return ok(w, es)
}

// saveParcel нь ачааг бүхэлд нь хадгална (insert эсвэл update).
func saveParcel(ctx context.Context, q querier, p *Parcel) error {
	// Төлөгдсөн ачааны үнийг өөрчлөхгүй; бусад үед VIP хөнгөлөлт, даатгалыг тооцож эцсийн үнийг гаргана.
	if !p.Paid {
		var disc float64
		if p.CustomerID != nil {
			_ = q.QueryRow(ctx, `select discount_pct::float8 from profiles where id = $1`, *p.CustomerID).Scan(&disc)
		}
		p.Price = finalPrice(p.BasePrice, disc, p.InsuranceFee+p.ExtraFee, p.MergedInto != nil)
	}
	if p.ID == "" {
		return q.QueryRow(ctx, `insert into parcels (track_code, customer_id, route_id, branch_id, status_id, order_id, weight_kg,
			length_cm, width_cm, height_cm, chargeable_kg, price, paid, note, shipment_id, shelf,
			base_price, declared_value, insured, insurance_fee, merged_into, extra_fee)
			values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) returning id::text, created_at, updated_at, arrived_at`,
			p.TrackCode, p.CustomerID, p.RouteID, p.BranchID, p.StatusID, p.OrderID, p.WeightKg, p.LengthCm, p.WidthCm, p.HeightCm,
			p.ChargeableKg, p.Price, p.Paid, p.Note, p.ShipmentID, p.Shelf,
			p.BasePrice, p.Declared, p.Insured, p.InsuranceFee, p.MergedInto, p.ExtraFee).Scan(&p.ID, &p.CreatedAt, &p.UpdatedAt, &p.ArrivedAt)
	}
	return q.QueryRow(ctx, `update parcels set customer_id=$2, route_id=$3, branch_id=$4, status_id=$5, order_id=$6, weight_kg=$7,
		length_cm=$8, width_cm=$9, height_cm=$10, chargeable_kg=$11, price=$12, paid=$13, note=$14, shipment_id=$15, shelf=$16,
		base_price=$17, declared_value=$18, insured=$19, insurance_fee=$20, merged_into=$21, extra_fee=$22, updated_at=now()
		where id=$1 returning updated_at, arrived_at`,
		p.ID, p.CustomerID, p.RouteID, p.BranchID, p.StatusID, p.OrderID, p.WeightKg, p.LengthCm, p.WidthCm, p.HeightCm,
		p.ChargeableKg, p.Price, p.Paid, p.Note, p.ShipmentID, p.Shelf,
		p.BasePrice, p.Declared, p.Insured, p.InsuranceFee, p.MergedInto, p.ExtraFee).Scan(&p.UpdatedAt, &p.ArrivedAt)
}

func addEvent(ctx context.Context, q querier, parcelID, statusID string, ac actor, note string) error {
	var actorID *string
	if ac.ID != "" {
		actorID = &ac.ID
	}
	_, err := q.Exec(ctx, `insert into parcel_events (parcel_id, status_id, actor_id, note) values ($1,$2,$3,$4)`, parcelID, statusID, actorID, note)
	return err
}

func statusIn(r *Route, id string) *RouteStatus {
	for i := range r.Statuses {
		if r.Statuses[i].ID == id {
			return &r.Statuses[i]
		}
	}
	return nil
}

// notifyStatus нь төлөв солигдоход харилцагчид push илгээнэ.
func (a *App) notifyStatus(p *Parcel, st *RouteStatus) {
	if st == nil || !st.Notify || p.CustomerID == nil {
		return
	}
	a.sendPushTo([]string{*p.CustomerID}, st.Name, fmt.Sprintf("%s: %s", p.TrackCode, st.Description),
		map[string]any{"type": "parcel", "parcel_id": p.ID})
}

func (a *App) updateParcel(w http.ResponseWriter, r *http.Request) error {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		return err
	}
	var extra struct {
		EventNote string `json:"event_note"`
	}
	_ = json.Unmarshal(body, &extra)
	ac := actorOf(r)
	var out *Parcel
	var notify *RouteStatus
	err = a.tx(r.Context(), func(tx pgx.Tx) error {
		p, err := a.getParcel(r.Context(), tx, `id = $1 for update`, r.PathValue("id"))
		if err != nil {
			return err
		}
		if err := a.checkScope(r, p); err != nil {
			return err
		}
		before := *p
		// Ирсэн талбаруудыг л дарж бичнэ; өөрчилж болохгүй талбарыг сэргээнэ.
		if err := json.Unmarshal(body, p); err != nil {
			return errf(http.StatusBadRequest, "Буруу өгөгдөл")
		}
		p.ID, p.TrackCode, p.CreatedAt, p.OrderID = before.ID, before.TrackCode, before.CreatedAt, before.OrderID
		p.ArrivedAt, p.StoragePaid, p.Paid = before.ArrivedAt, before.StoragePaid, before.Paid // төлбөрийг зөвхөн төлбөрөөр
		p.MergedInto, p.ExtraFee = before.MergedInto, before.ExtraFee
		if p.Declared < 0 {
			p.Declared = 0
		}
		if s, err := a.loadSettings(r.Context()); err == nil {
			p.InsuranceFee = insuranceFee(p.Insured, p.Declared, s.Ops)
		}
		p.Shelf = strings.ToUpper(strings.TrimSpace(p.Shelf))
		if branchScope(ac) != nil {
			p.BranchID = before.BranchID // салбарын ажилтан өөр салбар руу шилжүүлэхгүй
		}
		route, err := a.getRoute(r.Context(), tx, p.RouteID)
		if err != nil {
			return err
		}
		if statusIn(route, p.StatusID) == nil {
			if p.RouteID != before.RouteID {
				p.StatusID = route.Statuses[0].ID
			} else {
				return errf(http.StatusBadRequest, "Төлөв энэ чиглэлд хамаарахгүй")
			}
		}
		if p.WeightKg < 0 {
			p.WeightKg = 0
		}
		reprice(p, route)
		if p.Paid { // төлөгдсөн ачааны үнэ өөрчлөгдөхгүй
			p.Price, p.InsuranceFee = before.Price, before.InsuranceFee
		}
		if err := saveParcel(r.Context(), tx, p); err != nil {
			return err
		}
		if p.StatusID != before.StatusID {
			if err := addEvent(r.Context(), tx, p.ID, p.StatusID, ac, extra.EventNote); err != nil {
				return err
			}
			notify = statusIn(route, p.StatusID)
		}
		a.audit(r.Context(), tx, ac, "parcel.update", "parcel", p.TrackCode, diffParcel(&before, p))
		out = p
		return nil
	})
	if err != nil {
		return err
	}
	a.notifyStatus(out, notify)
	_ = a.decorate(r.Context(), out)
	return ok(w, out)
}

func diffParcel(a, b *Parcel) map[string]any {
	d := map[string]any{}
	s := func(p *string) any {
		if p == nil {
			return nil
		}
		return *p
	}
	f := func(p *float64) any {
		if p == nil {
			return nil
		}
		return *p
	}
	if a.StatusID != b.StatusID {
		d["status_id"] = []any{a.StatusID, b.StatusID}
	}
	if a.RouteID != b.RouteID {
		d["route_id"] = []any{a.RouteID, b.RouteID}
	}
	if s(a.CustomerID) != s(b.CustomerID) {
		d["customer_id"] = []any{s(a.CustomerID), s(b.CustomerID)}
	}
	if s(a.BranchID) != s(b.BranchID) {
		d["branch_id"] = []any{s(a.BranchID), s(b.BranchID)}
	}
	if a.WeightKg != b.WeightKg {
		d["weight_kg"] = []any{a.WeightKg, b.WeightKg}
	}
	if f(a.LengthCm) != f(b.LengthCm) || f(a.WidthCm) != f(b.WidthCm) || f(a.HeightCm) != f(b.HeightCm) {
		d["dims"] = []any{fmt.Sprint(f(a.LengthCm), f(a.WidthCm), f(a.HeightCm)), fmt.Sprint(f(b.LengthCm), f(b.WidthCm), f(b.HeightCm))}
	}
	if a.Price != b.Price {
		d["price"] = []any{a.Price, b.Price}
	}
	if a.Paid != b.Paid {
		d["paid"] = []any{a.Paid, b.Paid}
	}
	if a.Note != b.Note {
		d["note"] = []any{a.Note, b.Note}
	}
	return d
}

func (a *App) bulkStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		IDs      []string `json:"ids"`
		StatusID string   `json:"status_id"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ac := actorOf(r)
	var changed []*Parcel
	var st *RouteStatus
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var routeID string
		if err := tx.QueryRow(r.Context(), `select route_id::text from route_statuses where id = $1`, in.StatusID).Scan(&routeID); err != nil {
			return errf(http.StatusBadRequest, "Төлөв олдсонгүй")
		}
		route, err := a.getRoute(r.Context(), tx, routeID)
		if err != nil {
			return err
		}
		st = statusIn(route, in.StatusID)
		cond, args := `id = any($1::uuid[]) and route_id = $2 and status_id <> $3`, []any{in.IDs, routeID, in.StatusID}
		if b := branchScope(ac); b != nil {
			cond += ` and branch_id = $4`
			args = append(args, *b)
		}
		rows, _ := tx.Query(r.Context(), `update parcels set status_id = $3, updated_at = now() where `+cond+` returning `+parcelCols, args...)
		ps, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Parcel])
		if err != nil {
			return err
		}
		for _, p := range ps {
			if err := addEvent(r.Context(), tx, p.ID, in.StatusID, ac, ""); err != nil {
				return err
			}
		}
		changed = ps
		a.audit(r.Context(), tx, ac, "parcel.bulk_status", "parcel", "", map[string]any{"count": len(ps), "status": st.Name})
		return nil
	})
	if err != nil {
		return err
	}
	for _, p := range changed {
		a.notifyStatus(p, st)
	}
	return ok(w, map[string]int{"updated": len(changed)})
}

func (a *App) deleteParcel(w http.ResponseWriter, r *http.Request) error {
	var code string
	if err := a.db.QueryRow(r.Context(), `delete from parcels where id = $1 returning track_code`, r.PathValue("id")).Scan(&code); err != nil {
		return err
	}
	a.audit(r.Context(), a.db, actorOf(r), "parcel.delete", "parcel", code, nil)
	return noContent(w)
}

type importErr struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

func (a *App) importParcels(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Rows []ParcelInput `json:"rows"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	res, err := a.importRows(r.Context(), actorOf(r), in.Rows, "Импорт")
	if err != nil {
		return err
	}
	return ok(w, res)
}

type importResult struct {
	Created int         `json:"created"`
	Updated int         `json:"updated"`
	Errors  []importErr `json:"errors"`
}

// importRows: Excel импорт болон түншийн API хоёулаа ашиглана.
// Байгаа кодыг шинэчилнэ (жин, хэмжээ, төлөв, эзэн, ачилт, тавиур), байхгүйг шинээр үүсгэнэ.
func (a *App) importRows(ctx context.Context, ac actor, in []ParcelInput, eventNote string) (*importResult, error) {
	if len(in) > 5000 {
		return nil, errf(http.StatusBadRequest, "Нэг удаад 5000 мөрөөс ихгүй")
	}
	res := &importResult{Errors: []importErr{}}
	type pending struct {
		p  *Parcel
		st *RouteStatus
	}
	var notify []pending

	err := a.tx(ctx, func(tx pgx.Tx) error {
		routes := map[string]*Route{}
		ships := map[string]string{}
		var defBranch *string
		if b := branchScope(ac); b != nil {
			defBranch = b
		} else {
			_ = tx.QueryRow(ctx, `select id::text from branches where active order by created_at limit 1`).Scan(&defBranch)
		}
		for i, row := range in {
			n := i + 1
			code := normCode(row.TrackCode)
			if len(code) < 6 {
				res.Errors = append(res.Errors, importErr{n, "Трак код буруу"})
				continue
			}
			route := routes[row.RouteID]
			if route == nil {
				rt, err := a.getRoute(ctx, tx, row.RouteID)
				if err != nil {
					res.Errors = append(res.Errors, importErr{n, "Чиглэл олдсонгүй"})
					continue
				}
				routes[row.RouteID], route = rt, rt
			}
			p, err := a.getParcel(ctx, tx, `track_code = $1 for update`, code)
			isNew := err == pgx.ErrNoRows
			if err != nil && !isNew {
				return err
			}
			if isNew {
				p = &Parcel{TrackCode: code, RouteID: route.ID, BranchID: defBranch, StatusID: route.Statuses[0].ID}
			} else if p.RouteID != route.ID {
				res.Errors = append(res.Errors, importErr{n, "Энэ код өөр чиглэлд бүртгэлтэй"})
				continue
			}
			oldStatus := p.StatusID
			if row.StatusID != "" {
				if statusIn(route, row.StatusID) == nil {
					res.Errors = append(res.Errors, importErr{n, "Төлөв буруу"})
					continue
				}
				p.StatusID = row.StatusID
			}
			if ph := normPhone(row.CustomerPhone); len(ph) == 8 {
				c, err := a.findOrCreateCustomer(ctx, tx, ph)
				if err != nil {
					return err
				}
				p.CustomerID = &c.ID
			} else if cc := strings.ToUpper(strings.TrimSpace(row.CustomerCode)); cc != "" && p.CustomerID == nil {
				var cid string
				if err := tx.QueryRow(ctx, `select id::text from profiles where customer_code = $1`, cc).Scan(&cid); err == nil {
					p.CustomerID = &cid
				}
			}
			if sc := strings.ToUpper(strings.TrimSpace(row.ShipmentCode)); sc != "" {
				sid, ok := ships[sc]
				if !ok {
					// Ачилт байхгүй бол автоматаар үүсгэнэ
					if err := tx.QueryRow(ctx, `insert into shipments (code, route_id) values ($1, $2)
						on conflict (code) do update set code = excluded.code returning id::text`, sc, route.ID).Scan(&sid); err != nil {
						return err
					}
					ships[sc] = sid
				}
				p.ShipmentID = &sid
			}
			if sh := strings.ToUpper(strings.TrimSpace(row.Shelf)); sh != "" {
				p.Shelf = sh
			}
			if row.WeightKg > 0 {
				p.WeightKg = row.WeightKg
			}
			if row.LengthCm != nil && *row.LengthCm > 0 {
				p.LengthCm, p.WidthCm, p.HeightCm = row.LengthCm, row.WidthCm, row.HeightCm
			}
			if row.Note != "" {
				p.Note = row.Note
			}
			if !p.Paid {
				reprice(p, route)
			}
			if err := saveParcel(ctx, tx, p); err != nil {
				return err
			}
			if isNew || p.StatusID != oldStatus {
				if err := addEvent(ctx, tx, p.ID, p.StatusID, ac, eventNote); err != nil {
					return err
				}
				notify = append(notify, pending{p, statusIn(route, p.StatusID)})
			}
			if isNew {
				res.Created++
			} else {
				res.Updated++
			}
		}
		a.audit(ctx, tx, ac, "parcel.import", "parcel", "", map[string]any{"created": res.Created, "updated": res.Updated, "errors": len(res.Errors), "source": eventNote})
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, n := range notify {
		a.notifyStatus(n.p, n.st)
	}
	return res, nil
}
