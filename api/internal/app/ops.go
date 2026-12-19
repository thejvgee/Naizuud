package app

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var ubTZ = func() *time.Location {
	if l, err := time.LoadLocation("Asia/Ulaanbaatar"); err == nil {
		return l
	}
	return time.FixedZone("ULAT", 8*3600)
}()

// ================= Хадгалалтын төлбөр, ачилтын мэдээлэл =================

// storageFee: салбарт ирснээс хойш үнэгүй хоног өнгөрсөн, төлөгдөөгүй, олгогдоогүй ачаанд өдөр тутам.
func storageFee(p *Parcel, final bool, ops OpsSettings, now time.Time) float64 {
	if p.Paid || final || p.MergedInto != nil || p.ArrivedAt == nil || ops.StorageFeePerDay <= 0 {
		return 0
	}
	a := p.ArrivedAt.In(ubTZ)
	n := now.In(ubTZ)
	days := int(time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, ubTZ).Sub(time.Date(a.Year(), a.Month(), a.Day(), 0, 0, 0, 0, ubTZ)).Hours() / 24)
	over := days - ops.StorageFreeDays
	if over <= 0 {
		return 0
	}
	return math.Round(float64(over) * ops.StorageFeePerDay)
}

// decorate нь ачаанд тооцоолсон талбаруудыг (хадгалалтын төлбөр, ачилтын код, хүрэх огноо) нэмнэ.
func (a *App) decorate(ctx context.Context, ps ...*Parcel) error {
	if len(ps) == 0 {
		return nil
	}
	s, err := a.loadSettings(ctx)
	if err != nil {
		return err
	}
	finals := map[string]bool{}
	rows, err := a.db.Query(ctx, `select id::text from route_statuses where is_final`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id string
		_ = rows.Scan(&id)
		finals[id] = true
	}
	rows.Close()
	var shipIDs []string
	for _, p := range ps {
		if p.ShipmentID != nil {
			shipIDs = append(shipIDs, *p.ShipmentID)
		}
	}
	type sh struct{ code, eta *string }
	ships := map[string]sh{}
	if len(shipIDs) > 0 {
		rows, err := a.db.Query(ctx, `select id::text, code, to_char(eta, 'YYYY-MM-DD') from shipments where id = any($1::uuid[])`, shipIDs)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id string
			var x sh
			_ = rows.Scan(&id, &x.code, &x.eta)
			ships[id] = x
		}
		rows.Close()
	}
	now := time.Now()
	for _, p := range ps {
		p.StorageFee = storageFee(p, finals[p.StatusID], s.Ops, now)
		if p.ShipmentID != nil {
			x := ships[*p.ShipmentID]
			p.ShipmentCode, p.ShipmentETA = x.code, x.eta
		}
	}
	return nil
}

// payItem нь нэг төлбөрт орсон ачааны мөр (И-баримт, хадгалалтын төлбөрийг хадгалахад).
type payItem struct {
	ParcelID  string  `json:"parcel_id"`
	TrackCode string  `json:"track_code"`
	Price     float64 `json:"price"`
	Storage   float64 `json:"storage"`
}

// parcelCharges нь төлөх ачаануудын дүнг серверт тооцно (харилцагчийн илгээсэн дүнд итгэхгүй).
func (a *App) parcelCharges(ctx context.Context, q querier, ids []string, customerID string, branch *string) ([]payItem, float64, error) {
	cond, args := `id = any($1::uuid[]) and customer_id = $2 and not paid`, []any{ids, customerID}
	if branch != nil {
		cond += ` and branch_id = $3`
		args = append(args, *branch)
	}
	rows, _ := q.Query(ctx, `select `+parcelCols+` from parcels where `+cond+` for update`, args...)
	ps, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Parcel])
	if err != nil {
		return nil, 0, err
	}
	if len(ps) != len(ids) {
		return nil, 0, errf(http.StatusBadRequest, "Зарим ачаа олдсонгүй эсвэл аль хэдийн төлөгдсөн")
	}
	if err := a.decorate(ctx, ps...); err != nil {
		return nil, 0, err
	}
	var items []payItem
	var total float64
	for _, p := range ps {
		items = append(items, payItem{p.ID, p.TrackCode, p.Price, p.StorageFee})
		total += p.Price + p.StorageFee
	}
	return items, total, nil
}

// applyPaidItems нь ачааг төлсөн болгож, тухайн үеийн хадгалалтын төлбөрийг хадгална.
func applyPaidItems(ctx context.Context, q querier, items []payItem) error {
	for _, it := range items {
		if _, err := q.Exec(ctx, `update parcels set paid = true, storage_paid = $2, updated_at = now() where id = $1`, it.ParcelID, it.Storage); err != nil {
			return err
		}
	}
	return nil
}

// afterPaid: төлбөр баталгаажсаны дараах ажлууд (И-баримт, урамшуулал).
func (a *App) afterPaid(payID, customerID string) {
	go a.issueEbarimt(context.Background(), payID)
	go a.rewardReferral(context.Background(), customerID)
}

// ================= Ачилт =================

type Shipment struct {
	ID         string     `json:"id"`
	Code       string     `json:"code"`
	RouteID    string     `json:"route_id"`
	StatusID   *string    `json:"status_id"`
	Vehicle    string     `json:"vehicle"`
	Note       string     `json:"note"`
	DepartedAt *time.Time `json:"departed_at"`
	ETA        *string    `json:"eta"`
	CreatedAt  time.Time  `json:"created_at"`
	UpdatedAt  time.Time  `json:"updated_at"`
	Count      int        `json:"count"`
	TotalKg    float64    `json:"total_kg"`
	Revenue    float64    `json:"revenue"`
}

const shipmentSelect = `select s.id::text, s.code, s.route_id::text, s.status_id::text, s.vehicle, s.note, s.departed_at,
	to_char(s.eta, 'YYYY-MM-DD'), s.created_at, s.updated_at,
	(select count(*) from parcels p where p.shipment_id = s.id)::int,
	(select coalesce(sum(p.chargeable_kg),0) from parcels p where p.shipment_id = s.id)::float8,
	(select coalesce(sum(p.price),0) from parcels p where p.shipment_id = s.id)::float8
	from shipments s`

func (a *App) listShipments(w http.ResponseWriter, r *http.Request) error {
	where, args := "true", []any{}
	if v := r.URL.Query().Get("route_id"); v != "" {
		where, args = "s.route_id = $1", []any{v}
	}
	rows, _ := a.db.Query(r.Context(), shipmentSelect+` where `+where+` order by s.created_at desc limit 300`, args...)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Shipment])
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) getShipment(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), shipmentSelect+` where s.id = $1`, r.PathValue("id"))
	s, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Shipment])
	if err != nil {
		return err
	}
	prow, _ := a.db.Query(r.Context(), `select `+parcelCols+` from parcels where shipment_id = $1 order by track_code`, s.ID)
	ps, err := pgx.CollectRows(prow, pgx.RowToAddrOfStructByPos[Parcel])
	if err != nil {
		return err
	}
	brow, _ := a.db.Query(r.Context(), `select id::text, billed_kg::float8, amount::float8, currency, fx_rate::float8, note, created_at
		from partner_bills where shipment_id = $1 order by created_at`, s.ID)
	bills, err := pgx.CollectRows(brow, pgx.RowToStructByPos[PartnerBill])
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"shipment": s, "parcels": ps, "bills": bills})
}

func (a *App) saveShipment(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Code       string     `json:"code"`
		RouteID    string     `json:"route_id"`
		Vehicle    string     `json:"vehicle"`
		Note       string     `json:"note"`
		DepartedAt *time.Time `json:"departed_at"`
		ETA        *string    `json:"eta"`
		StatusID   *string    `json:"status_id"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.ETA != nil && *in.ETA == "" {
		in.ETA = nil
	}
	ac := actorOf(r)
	id := r.PathValue("id")
	var changed []*Parcel
	var st *RouteStatus
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		if id == "" {
			route, err := a.getRoute(r.Context(), tx, in.RouteID)
			if err != nil {
				return errf(http.StatusBadRequest, "Чиглэл сонгоно уу")
			}
			code := strings.ToUpper(strings.TrimSpace(in.Code))
			if code == "" {
				var n int
				_ = tx.QueryRow(r.Context(), `select count(*) + 1 from shipments where route_id = $1`, route.ID).Scan(&n)
				prefix := strings.ToUpper(string([]rune(route.Name)[0:min(3, len([]rune(route.Name)))]))
				code = fmt.Sprintf("%s-%s-%03d", prefix, time.Now().In(ubTZ).Format("0601"), n)
			}
			return tx.QueryRow(r.Context(), `insert into shipments (code, route_id, vehicle, note, departed_at, eta)
				values ($1, $2, $3, $4, $5, $6::date) returning id::text`, code, route.ID, in.Vehicle, in.Note, in.DepartedAt, in.ETA).Scan(&id)
		}
		var routeID string
		var oldStatus *string
		if err := tx.QueryRow(r.Context(), `select route_id::text, status_id::text from shipments where id = $1 for update`, id).Scan(&routeID, &oldStatus); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `update shipments set vehicle = $2, note = $3, departed_at = $4, eta = $5::date, updated_at = now() where id = $1`,
			id, in.Vehicle, in.Note, in.DepartedAt, in.ETA); err != nil {
			return err
		}
		// Багцын төлөв солигдвол доторх бүх ачааны төлөв солигдоно (олгосон ачааг хөндөхгүй).
		if in.StatusID != nil && *in.StatusID != "" && (oldStatus == nil || *oldStatus != *in.StatusID) {
			route, err := a.getRoute(r.Context(), tx, routeID)
			if err != nil {
				return err
			}
			if st = statusIn(route, *in.StatusID); st == nil {
				return errf(http.StatusBadRequest, "Төлөв энэ чиглэлд хамаарахгүй")
			}
			if _, err := tx.Exec(r.Context(), `update shipments set status_id = $2 where id = $1`, id, st.ID); err != nil {
				return err
			}
			rows, _ := tx.Query(r.Context(), `update parcels p set status_id = $2, updated_at = now() where p.shipment_id = $1 and p.status_id <> $2
				and not exists (select 1 from route_statuses s where s.id = p.status_id and s.is_final) returning `+parcelCols, id, st.ID)
			ps, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Parcel])
			if err != nil {
				return err
			}
			for _, p := range ps {
				if err := addEvent(r.Context(), tx, p.ID, st.ID, ac, "Ачилт"); err != nil {
					return err
				}
			}
			changed = ps
		}
		a.audit(r.Context(), tx, ac, "shipment.update", "shipment", id, map[string]any{"status_changed": len(changed)})
		return nil
	})
	if err != nil {
		return err
	}
	for _, p := range changed {
		a.notifyStatus(p, st)
	}
	r.SetPathValue("id", id)
	return a.getShipment(w, r)
}

// shipmentParcels нь трак кодуудаар ачааг ачилтад нэмнэ/хасна.
func (a *App) shipmentParcels(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Codes  []string `json:"codes"`
		Remove bool     `json:"remove"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	id := r.PathValue("id")
	var routeID string
	if err := a.db.QueryRow(r.Context(), `select route_id::text from shipments where id = $1`, id).Scan(&routeID); err != nil {
		return err
	}
	codes := make([]string, 0, len(in.Codes))
	for _, c := range in.Codes {
		if c = normCode(c); c != "" {
			codes = append(codes, c)
		}
	}
	var done []string
	if in.Remove {
		rows, _ := a.db.Query(r.Context(), `update parcels set shipment_id = null, updated_at = now() where shipment_id = $1 and track_code = any($2) returning track_code`, id, codes)
		done, _ = pgx.CollectRows(rows, pgx.RowTo[string])
	} else {
		rows, _ := a.db.Query(r.Context(), `update parcels set shipment_id = $1, updated_at = now() where route_id = $2 and track_code = any($3) returning track_code`, id, routeID, codes)
		done, _ = pgx.CollectRows(rows, pgx.RowTo[string])
	}
	missing := []string{}
	set := map[string]bool{}
	for _, c := range done {
		set[c] = true
	}
	for _, c := range codes {
		if !set[c] {
			missing = append(missing, c)
		}
	}
	a.audit(r.Context(), a.db, actorOf(r), "shipment.parcels", "shipment", id, map[string]any{"count": len(done), "remove": in.Remove})
	return ok(w, map[string]any{"updated": len(done), "missing": missing})
}

type PartnerBill struct {
	ID        string    `json:"id"`
	BilledKg  float64   `json:"billed_kg"`
	Amount    float64   `json:"amount"`
	Currency  string    `json:"currency"`
	FxRate    float64   `json:"fx_rate"`
	Note      string    `json:"note"`
	CreatedAt time.Time `json:"created_at"`
}

func (a *App) addPartnerBill(w http.ResponseWriter, r *http.Request) error {
	var in PartnerBill
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.Currency == "" {
		in.Currency = "CNY"
	}
	if in.FxRate <= 0 {
		in.FxRate = 1
	}
	if _, err := a.db.Exec(r.Context(), `insert into partner_bills (shipment_id, billed_kg, amount, currency, fx_rate, note) values ($1,$2,$3,$4,$5,$6)`,
		r.PathValue("id"), in.BilledKg, in.Amount, in.Currency, in.FxRate, in.Note); err != nil {
		return err
	}
	a.audit(r.Context(), a.db, actorOf(r), "shipment.bill", "shipment", r.PathValue("id"), in)
	return a.getShipment(w, r)
}

func (a *App) deletePartnerBill(w http.ResponseWriter, r *http.Request) error {
	if _, err := a.db.Exec(r.Context(), `delete from partner_bills where id = $1 and shipment_id = $2`, r.PathValue("bill"), r.PathValue("id")); err != nil {
		return err
	}
	return a.getShipment(w, r)
}

// shipmentReport: ачилт бүрийн орлого, түншийн зардал, ашиг (тооцоо нийлэлт).
func (a *App) shipmentReport(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select s.id::text, s.code, s.route_id::text, s.created_at,
		(select count(*) from parcels p where p.shipment_id = s.id)::int,
		(select coalesce(sum(p.chargeable_kg),0) from parcels p where p.shipment_id = s.id)::float8,
		(select coalesce(sum(p.price + p.storage_paid),0) from parcels p where p.shipment_id = s.id)::float8,
		(select coalesce(sum(p.price),0) from parcels p where p.shipment_id = s.id and p.paid)::float8,
		(select coalesce(sum(b.billed_kg),0) from partner_bills b where b.shipment_id = s.id)::float8,
		(select coalesce(sum(b.amount * b.fx_rate),0) from partner_bills b where b.shipment_id = s.id)::float8
		from shipments s order by s.created_at desc limit 500`)
	type row struct {
		ID        string    `json:"id"`
		Code      string    `json:"code"`
		RouteID   string    `json:"route_id"`
		CreatedAt time.Time `json:"created_at"`
		Count     int       `json:"count"`
		OurKg     float64   `json:"our_kg"`
		Revenue   float64   `json:"revenue"`
		Collected float64   `json:"collected"`
		BilledKg  float64   `json:"billed_kg"`
		CostMNT   float64   `json:"cost_mnt"`
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[row])
	if err != nil {
		return err
	}
	return ok(w, out)
}

// ================= Тавиур =================

// shelfSuggest: тухайн харилцагчийн салбарт хүлээгдэж буй өөр ачаа байвал ижил тавиурыг санал болгоно.
func (a *App) shelfSuggest(w http.ResponseWriter, r *http.Request) error {
	var shelf string
	_ = a.db.QueryRow(r.Context(), `select p.shelf from parcels p join route_statuses s on s.id = p.status_id
		where p.customer_id = $1 and p.branch_id = $2 and s.is_arrived and p.shelf <> '' order by p.updated_at desc limit 1`,
		r.URL.Query().Get("customer_id"), r.URL.Query().Get("branch_id")).Scan(&shelf)
	return ok(w, map[string]string{"shelf": shelf})
}

// ================= Зураг =================

const maxPhoto = 2 << 20

func (a *App) signPhoto(id string, exp int64) string {
	m := hmac.New(sha256.New, []byte(a.cfg.JWTSecret+":photo"))
	fmt.Fprintf(m, "%s:%d", id, exp)
	return hex.EncodeToString(m.Sum(nil))[:32]
}

func (a *App) photoURLs(ctx context.Context, parcelID string) ([]map[string]string, error) {
	rows, _ := a.db.Query(ctx, `select id::text from parcel_photos where parcel_id = $1 order by created_at`, parcelID)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, err
	}
	exp := time.Now().Add(6 * time.Hour).Unix()
	out := []map[string]string{}
	for _, id := range ids {
		out = append(out, map[string]string{"id": id, "url": fmt.Sprintf("%s/photos/%s?exp=%d&sig=%s", a.cfg.PublicURL, id, exp, a.signPhoto(id, exp))})
	}
	return out, nil
}

func (a *App) uploadPhoto(ctx context.Context, r *http.Request, w http.ResponseWriter, parcelID string, ac actor) error {
	mime := r.Header.Get("Content-Type")
	if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
		return errf(http.StatusBadRequest, "Зөвхөн JPEG, PNG, WebP зураг")
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPhoto))
	if err != nil {
		return errf(http.StatusRequestEntityTooLarge, "Зураг 2MB-аас бага байна")
	}
	var n int
	_ = a.db.QueryRow(ctx, `select count(*) from parcel_photos where parcel_id = $1`, parcelID).Scan(&n)
	if n >= 10 {
		return errf(http.StatusBadRequest, "Нэг ачаанд 10 хүртэл зураг")
	}
	var by *string
	if ac.ID != "" {
		by = &ac.ID
	}
	if _, err := a.db.Exec(ctx, `insert into parcel_photos (parcel_id, mime, data, created_by) values ($1, $2, $3, $4)`, parcelID, mime, b, by); err != nil {
		return err
	}
	return nil
}

func (a *App) adminUploadPhoto(w http.ResponseWriter, r *http.Request) error {
	p, err := a.getParcel(r.Context(), a.db, `id = $1`, r.PathValue("id"))
	if err != nil {
		return err
	}
	if err := a.checkScope(r, p); err != nil {
		return err
	}
	if err := a.uploadPhoto(r.Context(), r, w, p.ID, actorOf(r)); err != nil {
		return err
	}
	urls, err := a.photoURLs(r.Context(), p.ID)
	if err != nil {
		return err
	}
	return ok(w, urls)
}

func (a *App) adminPhotos(w http.ResponseWriter, r *http.Request) error {
	urls, err := a.photoURLs(r.Context(), r.PathValue("id"))
	if err != nil {
		return err
	}
	return ok(w, urls)
}

func (a *App) adminDeletePhoto(w http.ResponseWriter, r *http.Request) error {
	if _, err := a.db.Exec(r.Context(), `delete from parcel_photos where id = $1 and parcel_id = $2`, r.PathValue("photo"), r.PathValue("id")); err != nil {
		return err
	}
	return a.adminPhotos(w, r)
}

func (a *App) myPhotos(w http.ResponseWriter, r *http.Request) error {
	var n int
	_ = a.db.QueryRow(r.Context(), `select count(*) from parcels where id::text = $1 and customer_id = $2`, r.PathValue("id"), actorOf(r).ID).Scan(&n)
	if n == 0 {
		return errNotFound
	}
	return a.adminPhotos(w, r)
}

// servePhoto: <img>-д Authorization толгой явуулах боломжгүй тул гарын үсэгтэй, хугацаатай URL.
func (a *App) servePhoto(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	exp, _ := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if exp < time.Now().Unix() || !hmac.Equal([]byte(r.URL.Query().Get("sig")), []byte(a.signPhoto(id, exp))) {
		return errForbidden
	}
	var mime string
	var data []byte
	if err := a.db.QueryRow(r.Context(), `select mime, data from parcel_photos where id = $1`, id).Scan(&mime, &data); err != nil {
		return err
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "private, max-age=21600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, err := w.Write(data)
	return err
}

// ================= Ачаа авах QR =================

func (a *App) pickupToken(customerID string, exp int64) string {
	m := hmac.New(sha256.New, []byte(a.cfg.JWTSecret+":pickup"))
	fmt.Fprintf(m, "%s:%d", customerID, exp)
	sig := hex.EncodeToString(m.Sum(nil)[:16]) // hex: сканнер том/жижиг үсэг андуурсан ч таниулна
	return fmt.Sprintf("NZP.%s.%d.%s", customerID, exp, sig)
}

func (a *App) myPickupToken(w http.ResponseWriter, r *http.Request) error {
	exp := time.Now().Add(15 * time.Minute).Unix()
	return ok(w, map[string]any{"token": a.pickupToken(actorOf(r).ID, exp), "expires_at": time.Unix(exp, 0)})
}

func (a *App) resolvePickup(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Token string }
	if err := readJSON(r, &in); err != nil {
		return err
	}
	// Сканнер Caps Lock-той байсан ч таних: id, гарын үсэг нь жижиг hex
	parts := strings.Split(strings.TrimSpace(in.Token), ".")
	if len(parts) == 4 {
		parts[0], parts[1], parts[3] = strings.ToUpper(parts[0]), strings.ToLower(parts[1]), strings.ToLower(parts[3])
		in.Token = strings.Join(parts, ".")
	}
	if len(parts) != 4 || parts[0] != "NZP" {
		return errf(http.StatusBadRequest, "QR буруу")
	}
	exp, _ := strconv.ParseInt(parts[2], 10, 64)
	if exp < time.Now().Unix() {
		return errf(http.StatusBadRequest, "QR-ийн хугацаа дууссан. Харилцагч шинээр гаргана")
	}
	if !hmac.Equal([]byte(in.Token), []byte(a.pickupToken(parts[1], exp))) {
		return errf(http.StatusBadRequest, "QR хүчингүй")
	}
	rows, _ := a.db.Query(r.Context(), `select `+profileCols+` from profiles where id = $1 and role = 'customer'`, parts[1])
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile])
	if err != nil {
		return err
	}
	return ok(w, p)
}

// ================= Түрийвч =================

type WalletTx struct {
	ID        int64     `json:"id"`
	Amount    float64   `json:"amount"`
	Reason    string    `json:"reason"`
	Note      string    `json:"note"`
	RefID     *string   `json:"ref_id"`
	CreatedAt time.Time `json:"created_at"`
}

// walletMove нь үлдэгдлийг өөрчилж гүйлгээ бичнэ. Сөрөг үлдэгдэл үүсгэхгүй.
func walletMove(ctx context.Context, q querier, customerID string, amount float64, reason, note string, ref *string, ac actor) error {
	var bal float64
	if err := q.QueryRow(ctx, `update profiles set balance = balance + $2 where id = $1 and balance + $2 >= 0 returning balance::float8`,
		customerID, amount).Scan(&bal); err != nil {
		if err == pgx.ErrNoRows {
			return errf(http.StatusBadRequest, "Түрийвчний үлдэгдэл хүрэлцэхгүй")
		}
		return err
	}
	var by *string
	if ac.ID != "" {
		by = &ac.ID
	}
	_, err := q.Exec(ctx, `insert into wallet_tx (customer_id, amount, reason, note, ref_id, actor_id) values ($1,$2,$3,$4,$5,$6)`,
		customerID, amount, reason, note, ref, by)
	return err
}

func (a *App) walletOf(ctx context.Context, customerID string) (map[string]any, error) {
	var bal float64
	if err := a.db.QueryRow(ctx, `select balance::float8 from profiles where id = $1`, customerID).Scan(&bal); err != nil {
		return nil, err
	}
	rows, _ := a.db.Query(ctx, `select id, amount::float8, reason, note, ref_id, created_at from wallet_tx where customer_id = $1 order by created_at desc limit 200`, customerID)
	txs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[WalletTx])
	if err != nil {
		return nil, err
	}
	return map[string]any{"balance": bal, "transactions": txs}, nil
}

func (a *App) adminWallet(w http.ResponseWriter, r *http.Request) error {
	out, err := a.walletOf(r.Context(), r.PathValue("id"))
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) adminWalletAdjust(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Amount float64 `json:"amount"`
		Reason string  `json:"reason"`
		Note   string  `json:"note"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.Amount == 0 || !contains([]string{"refund", "adjust", "compensation", "topup"}, in.Reason) {
		return errf(http.StatusBadRequest, "Дүн, шалтгаан буруу")
	}
	ac := actorOf(r)
	id := r.PathValue("id")
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		if err := walletMove(r.Context(), tx, id, in.Amount, in.Reason, in.Note, nil, ac); err != nil {
			return err
		}
		a.audit(r.Context(), tx, ac, "wallet.adjust", "profile", id, in)
		return nil
	})
	if err != nil {
		return err
	}
	return a.adminWallet(w, r)
}

func (a *App) myWallet(w http.ResponseWriter, r *http.Request) error {
	out, err := a.walletOf(r.Context(), actorOf(r).ID)
	if err != nil {
		return err
	}
	return ok(w, out)
}

// payFromWallet нь ачааны төлбөрийг түрийвчнээс төлнө (харилцагч эсвэл ажилтан).
func (a *App) payFromWallet(ctx context.Context, customerID string, ids []string, branch *string, ac actor, promoCode string) (*Payment, error) {
	var out Payment
	err := a.tx(ctx, func(tx pgx.Tx) error {
		items, total, err := a.parcelCharges(ctx, tx, ids, customerID, branch)
		if err != nil {
			return err
		}
		discount, promo, err := a.applyPromo(ctx, tx, promoCode, customerID, total)
		if err != nil {
			return err
		}
		total -= discount
		if total <= 0 {
			return errf(http.StatusBadRequest, "Төлөх дүн алга")
		}
		ib, _ := json.Marshal(items)
		var by *string
		if ac.ID != "" && ac.Role != "customer" {
			by = &ac.ID
		}
		rows, _ := tx.Query(ctx, `insert into payments (customer_id, amount, method, status, parcel_ids, items, created_by, paid_at, discount, promo_code)
			values ($1, $2, 'wallet', 'paid', $3::uuid[], $4, $5, now(), $6, $7) returning `+paymentCols, customerID, total, ids, string(ib), by, discount, promo)
		p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Payment])
		if err != nil {
			return err
		}
		if err := walletMove(ctx, tx, customerID, -total, "payment", fmt.Sprintf("%d ачаа", len(ids)), &p.ID, ac); err != nil {
			return err
		}
		if err := applyPaidItems(ctx, tx, items); err != nil {
			return err
		}
		a.audit(ctx, tx, ac, "payment.wallet", "payment", p.ID, map[string]any{"amount": total})
		out = p
		return nil
	})
	if err != nil {
		return nil, err
	}
	a.afterPaid(out.ID, customerID)
	return &out, nil
}

func (a *App) myPayWallet(w http.ResponseWriter, r *http.Request) error {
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
	p, err := a.payFromWallet(r.Context(), actorOf(r).ID, in.ParcelIDs, nil, actorOf(r), in.PromoCode)
	if err != nil {
		return err
	}
	return ok(w, p)
}

// ================= Урамшуулал (найзаа урих) =================

// rewardReferral: урьсан харилцагчийн анхны төлбөр баталгаажихад урьсан хүнд урамшуулал.
func (a *App) rewardReferral(ctx context.Context, customerID string) {
	s, err := a.loadSettings(ctx)
	if err != nil || s.Ops.ReferralBonus <= 0 {
		return
	}
	_ = a.tx(ctx, func(tx pgx.Tx) error {
		var ref *string
		if err := tx.QueryRow(ctx, `update profiles set referral_rewarded = true where id = $1 and referred_by is not null and not referral_rewarded
			returning referred_by::text`, customerID).Scan(&ref); err != nil || ref == nil {
			return nil
		}
		return walletMove(ctx, tx, *ref, s.Ops.ReferralBonus, "referral", "Найзаа урьсан урамшуулал", &customerID, actor{})
	})
}

// ================= Хүргэлт =================

type Delivery struct {
	ID         string    `json:"id"`
	CustomerID string    `json:"customer_id"`
	ParcelIDs  []string  `json:"parcel_ids"`
	Address    string    `json:"address"`
	Phone      string    `json:"phone"`
	Note       string    `json:"note"`
	Fee        float64   `json:"fee"`
	Status     string    `json:"status"`
	Driver     string    `json:"driver"`
	FeePaid    bool      `json:"fee_paid"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
	Kind       string    `json:"kind"`     // ub | province
	Province   string    `json:"province"` // аймаг
	Carrier    string    `json:"carrier"`  // унаа, шуудан гэх мэт
	Waybill    string    `json:"waybill"`  // тээврийн баримтын дугаар
}

const deliveryCols = `id::text, customer_id::text, parcel_ids::text[], address, phone, note, fee::float8, status, driver, fee_paid, created_at, updated_at,
	kind, province, carrier, waybill`

// Монголын 21 аймаг (орон нутгийн хүргэлтэд).
var provinces = []string{"Архангай", "Баян-Өлгий", "Баянхонгор", "Булган", "Говь-Алтай", "Говьсүмбэр", "Дархан-Уул", "Дорноговь",
	"Дорнод", "Дундговь", "Завхан", "Орхон", "Өвөрхангай", "Өмнөговь", "Сүхбаатар", "Сэлэнгэ", "Төв", "Увс", "Ховд", "Хөвсгөл", "Хэнтий"}

func (a *App) myDeliveries(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+deliveryCols+` from deliveries where customer_id = $1 order by created_at desc limit 100`, actorOf(r).ID)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Delivery])
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) myRequestDelivery(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ParcelIDs []string `json:"parcel_ids"`
		Address   string   `json:"address"`
		Phone     string   `json:"phone"`
		Note      string   `json:"note"`
		Kind      string   `json:"kind"`
		Province  string   `json:"province"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	in.Address, in.Phone = strings.TrimSpace(in.Address), normPhone(in.Phone)
	if in.Kind == "" {
		in.Kind = "ub"
	}
	if in.Kind != "ub" && in.Kind != "province" {
		return errf(http.StatusBadRequest, "Хүргэлтийн төрөл буруу")
	}
	if in.Kind == "province" && !contains(provinces, in.Province) {
		return errf(http.StatusBadRequest, "Аймгаа сонгоно уу")
	}
	if in.Kind == "ub" {
		in.Province = ""
	}
	if len(in.ParcelIDs) == 0 || len(in.Address) < 5 || len(in.Phone) != 8 {
		return errf(http.StatusBadRequest, "Ачаа, хаяг, утсаа бүрэн оруулна уу")
	}
	ac := actorOf(r)
	var n int
	// Зөвхөн салбарт ирсэн, төлөгдсөн, өөр хүргэлтэд ороогүй ачаа
	if err := a.db.QueryRow(r.Context(), `select count(*) from parcels p join route_statuses s on s.id = p.status_id
		where p.id = any($1::uuid[]) and p.customer_id = $2 and s.is_arrived and p.paid
		and not exists (select 1 from deliveries d where p.id = any(d.parcel_ids) and d.status not in ('delivered','cancelled'))`,
		in.ParcelIDs, ac.ID).Scan(&n); err != nil {
		return err
	}
	if n != len(in.ParcelIDs) {
		return errf(http.StatusBadRequest, "Зөвхөн салбарт ирсэн, төлбөр нь төлөгдсөн ачааг хүргүүлэх боломжтой")
	}
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	fee := s.Ops.DeliveryFee
	if in.Kind == "province" {
		fee = s.Ops.ProvinceFee
	}
	rows, _ := a.db.Query(r.Context(), `insert into deliveries (customer_id, parcel_ids, address, phone, note, fee, kind, province)
		values ($1, $2::uuid[], $3, $4, $5, $6, $7, $8) returning `+deliveryCols, ac.ID, in.ParcelIDs, in.Address, in.Phone, in.Note, fee, in.Kind, in.Province)
	d, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Delivery])
	if err != nil {
		return err
	}
	return ok(w, d)
}

func (a *App) myCancelDelivery(w http.ResponseWriter, r *http.Request) error {
	tag, err := a.db.Exec(r.Context(), `update deliveries set status = 'cancelled', updated_at = now() where id = $1 and customer_id = $2 and status = 'requested'`,
		r.PathValue("id"), actorOf(r).ID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errf(http.StatusBadRequest, "Зөвхөн хүлээгдэж буй хүсэлтийг цуцална")
	}
	return noContent(w)
}

func (a *App) listDeliveries(w http.ResponseWriter, r *http.Request) error {
	where, args := "true", []any{}
	if v := r.URL.Query().Get("status"); v != "" {
		where, args = "status = $1", []any{v}
	}
	rows, _ := a.db.Query(r.Context(), `select `+deliveryCols+` from deliveries where `+where+` order by created_at desc limit 500`, args...)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Delivery])
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) updateDelivery(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status  string   `json:"status"`
		Driver  string   `json:"driver"`
		FeePaid bool     `json:"fee_paid"`
		Carrier string   `json:"carrier"`
		Waybill string   `json:"waybill"`
		Fee     *float64 `json:"fee"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.Fee != nil && *in.Fee < 0 {
		return errf(http.StatusBadRequest, "Төлбөр буруу")
	}
	if !contains([]string{"requested", "assigned", "out", "delivered", "cancelled"}, in.Status) {
		return errf(http.StatusBadRequest, "Төлөв буруу")
	}
	ac := actorOf(r)
	var d Delivery
	var changed []*Parcel
	finalOf := map[string]*RouteStatus{}
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var old string
		if err := tx.QueryRow(r.Context(), `select status from deliveries where id = $1 for update`, r.PathValue("id")).Scan(&old); err != nil {
			return err
		}
		if old == "delivered" || old == "cancelled" {
			if in.Status != old {
				return errf(http.StatusBadRequest, "Дууссан хүргэлтийг өөрчлөх боломжгүй")
			}
		}
		rows, _ := tx.Query(r.Context(), `update deliveries set status = $2, driver = $3, fee_paid = $4, carrier = $5, waybill = $6,
			fee = case when $7::numeric is not null and not fee_paid then $7::numeric else fee end, updated_at = now()
			where id = $1 returning `+deliveryCols,
			r.PathValue("id"), in.Status, in.Driver, in.FeePaid, strings.TrimSpace(in.Carrier), strings.TrimSpace(in.Waybill), in.Fee)
		var err error
		if d, err = pgx.CollectOneRow(rows, pgx.RowToStructByPos[Delivery]); err != nil {
			return err
		}
		if in.Status == "delivered" && old != "delivered" {
			prow, _ := tx.Query(r.Context(), `select `+parcelCols+` from parcels where id = any($1::uuid[]) for update`, d.ParcelIDs)
			ps, err := pgx.CollectRows(prow, pgx.RowToAddrOfStructByPos[Parcel])
			if err != nil {
				return err
			}
			for _, p := range ps {
				route, err := a.getRoute(r.Context(), tx, p.RouteID)
				if err != nil {
					return err
				}
				var fin *RouteStatus
				for i := range route.Statuses {
					if route.Statuses[i].IsFinal {
						fin = &route.Statuses[i]
					}
				}
				if fin == nil || p.StatusID == fin.ID {
					continue
				}
				if _, err := tx.Exec(r.Context(), `update parcels set status_id = $2, updated_at = now() where id = $1`, p.ID, fin.ID); err != nil {
					return err
				}
				if err := addEvent(r.Context(), tx, p.ID, fin.ID, ac, "Хүргэж өгсөн"); err != nil {
					return err
				}
				changed = append(changed, p)
				finalOf[p.ID] = fin
			}
		}
		a.audit(r.Context(), tx, ac, "delivery.update", "delivery", d.ID, in)
		return nil
	})
	if err != nil {
		return err
	}
	for _, p := range changed {
		a.notifyStatus(p, finalOf[p.ID])
	}
	if in.Status == "out" {
		msg := "Таны ачаа хүргэлтэд гарлаа. Жолооч: " + d.Driver
		if d.Kind == "province" {
			msg = fmt.Sprintf("Таны ачаа %s руу илгээгдлээ. %s %s", d.Province, d.Carrier, d.Waybill)
		}
		a.sendPushTo([]string{d.CustomerID}, "Хүргэлтэд гарлаа", strings.TrimSpace(msg), map[string]any{"type": "delivery"})
	}
	return ok(w, d)
}

// ================= Гомдол =================

type Claim struct {
	ID            string     `json:"id"`
	CustomerID    string     `json:"customer_id"`
	ParcelID      *string    `json:"parcel_id"`
	Type          string     `json:"type"`
	Description   string     `json:"description"`
	Status        string     `json:"status"`
	Resolution    string     `json:"resolution"`
	Compensation  float64    `json:"compensation"`
	CompensatedAt *time.Time `json:"compensated_at"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

const claimCols = `id::text, customer_id::text, parcel_id::text, type, description, status, resolution, compensation::float8, compensated_at, created_at, updated_at`

func (a *App) myClaims(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+claimCols+` from claims where customer_id = $1 order by created_at desc`, actorOf(r).ID)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Claim])
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) myCreateClaim(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ParcelID    *string `json:"parcel_id"`
		Type        string  `json:"type"`
		Description string  `json:"description"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	in.Description = strings.TrimSpace(in.Description)
	if !contains([]string{"damaged", "missing", "wrong", "late", "other"}, in.Type) || len(in.Description) < 5 || len(in.Description) > 2000 {
		return errf(http.StatusBadRequest, "Гомдлын төрөл, тайлбараа бөглөнө үү")
	}
	ac := actorOf(r)
	if in.ParcelID != nil && *in.ParcelID != "" {
		var n int
		_ = a.db.QueryRow(r.Context(), `select count(*) from parcels where id::text = $1 and customer_id = $2`, *in.ParcelID, ac.ID).Scan(&n)
		if n == 0 {
			return errNotFound
		}
	} else {
		in.ParcelID = nil
	}
	var open int
	_ = a.db.QueryRow(r.Context(), `select count(*) from claims where customer_id = $1 and status in ('open','reviewing')`, ac.ID).Scan(&open)
	if open >= 10 {
		return errf(http.StatusTooManyRequests, "Шийдэгдээгүй гомдол хэт олон байна")
	}
	rows, _ := a.db.Query(r.Context(), `insert into claims (customer_id, parcel_id, type, description) values ($1, $2, $3, $4) returning `+claimCols,
		ac.ID, in.ParcelID, in.Type, in.Description)
	c, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Claim])
	if err != nil {
		return err
	}
	return ok(w, c)
}

func (a *App) listClaims(w http.ResponseWriter, r *http.Request) error {
	where, args := "true", []any{}
	if v := r.URL.Query().Get("status"); v != "" {
		where, args = "status = $1", []any{v}
	}
	rows, _ := a.db.Query(r.Context(), `select `+claimCols+` from claims where `+where+` order by created_at desc limit 500`, args...)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Claim])
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) updateClaim(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status       string  `json:"status"`
		Resolution   string  `json:"resolution"`
		Compensation float64 `json:"compensation"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if !contains([]string{"open", "reviewing", "resolved", "rejected"}, in.Status) || in.Compensation < 0 {
		return errf(http.StatusBadRequest, "Мэдээлэл буруу")
	}
	ac := actorOf(r)
	var c Claim
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		rows, _ := tx.Query(r.Context(), `update claims set status = $2, resolution = $3,
			compensation = case when compensated_at is null then $4 else compensation end, updated_at = now()
			where id = $1 returning `+claimCols, r.PathValue("id"), in.Status, in.Resolution, in.Compensation)
		var err error
		if c, err = pgx.CollectOneRow(rows, pgx.RowToStructByPos[Claim]); err != nil {
			return err
		}
		// Шийдвэрлэсэн бөгөөд нөхөн төлбөртэй бол түрийвчинд нэг л удаа орно.
		if c.Status == "resolved" && c.Compensation > 0 && c.CompensatedAt == nil {
			if err := walletMove(r.Context(), tx, c.CustomerID, c.Compensation, "compensation", "Гомдлын нөхөн төлбөр", &c.ID, ac); err != nil {
				return err
			}
			if err := tx.QueryRow(r.Context(), `update claims set compensated_at = now() where id = $1 returning compensated_at`, c.ID).Scan(&c.CompensatedAt); err != nil {
				return err
			}
		}
		a.audit(r.Context(), tx, ac, "claim.update", "claim", c.ID, in)
		return nil
	})
	if err != nil {
		return err
	}
	if c.Status == "resolved" || c.Status == "rejected" {
		title := map[string]string{"resolved": "Гомдол шийдвэрлэгдлээ", "rejected": "Гомдлын хариу"}[c.Status]
		a.sendPushTo([]string{c.CustomerID}, title, c.Resolution, map[string]any{"type": "claim"})
	}
	return ok(w, c)
}

// ================= Хятадын түнш (API түлхүүр) =================

type Partner struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	RouteID   string    `json:"route_id"`
	KeyHint   string    `json:"key_hint"`
	Active    bool      `json:"active"`
	CreatedAt time.Time `json:"created_at"`
}

const partnerCols = `id::text, name, route_id::text, key_hint, active, created_at`

func hashKey(k string) string { h := sha256.Sum256([]byte(k)); return hex.EncodeToString(h[:]) }

func newAPIKey() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return "nzk_" + base64.RawURLEncoding.EncodeToString(b)
}

func (a *App) listPartners(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+partnerCols+` from partners order by created_at`)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Partner])
	if err != nil {
		return err
	}
	return ok(w, out)
}

// savePartner: шинээр үүсгэх эсвэл rotate=true үед API түлхүүрийг нэг л удаа харуулна.
func (a *App) savePartner(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name    string `json:"name"`
		RouteID string `json:"route_id"`
		Active  *bool  `json:"active"`
		Rotate  bool   `json:"rotate"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ac := actorOf(r)
	id := r.PathValue("id")
	key := ""
	if id == "" || in.Rotate {
		key = newAPIKey()
	}
	var p Partner
	var rows pgx.Rows
	if id == "" {
		if strings.TrimSpace(in.Name) == "" || in.RouteID == "" {
			return errf(http.StatusBadRequest, "Нэр, чиглэл заавал")
		}
		rows, _ = a.db.Query(r.Context(), `insert into partners (name, route_id, api_key_hash, key_hint) values ($1, $2, $3, $4) returning `+partnerCols,
			strings.TrimSpace(in.Name), in.RouteID, hashKey(key), key[:8])
	} else {
		active := true
		if in.Active != nil {
			active = *in.Active
		}
		q := `update partners set name = coalesce(nullif($2, ''), name), active = $3 where id = $1 returning ` + partnerCols
		args := []any{id, strings.TrimSpace(in.Name), active}
		if key != "" {
			q = `update partners set name = coalesce(nullif($2, ''), name), active = $3, api_key_hash = $4, key_hint = $5 where id = $1 returning ` + partnerCols
			args = append(args, hashKey(key), key[:8])
		}
		rows, _ = a.db.Query(r.Context(), q, args...)
	}
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Partner])
	if err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, "partner.save", "partner", p.ID, map[string]any{"name": p.Name, "rotated": key != ""})
	return ok(w, map[string]any{"partner": p, "api_key": key})
}

type partnerCtxKey struct{}

// partnerAuth: X-Api-Key толгойгоор түншийг таньж, түүний чиглэлээр хязгаарлана.
func (a *App) partnerAuth(h handlerFunc) http.HandlerFunc {
	return a.wrap(func(w http.ResponseWriter, r *http.Request) error {
		k := r.Header.Get("X-Api-Key")
		if k == "" {
			return errf(http.StatusUnauthorized, "X-Api-Key required")
		}
		rows, _ := a.db.Query(r.Context(), `select `+partnerCols+` from partners where api_key_hash = $1 and active`, hashKey(k))
		p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Partner])
		if err != nil {
			return errf(http.StatusUnauthorized, "invalid api key")
		}
		ctx := context.WithValue(r.Context(), partnerCtxKey{}, p)
		return h(w, r.WithContext(ctx))
	})
}

func partnerOf(r *http.Request) Partner {
	p, _ := r.Context().Value(partnerCtxKey{}).(Partner)
	return p
}

// partnerImport: түнш ачааны мэдээллээ (трак, жин, хэмжээ, NZ код, ачилтын дугаар) шууд илгээнэ.
//
//	POST /partner/v1/parcels  {"rows":[{"track_code":"YT1..","weight_kg":1.2,"customer_code":"NZ1001","shipment_code":"ERN-2412-001","status":"received"}]}
//
// status: received (агуулахад ирсэн) | shipped (ачигдсан) | эсвэл хоосон.
func (a *App) partnerImport(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Rows []struct {
			ParcelInput
			Status string `json:"status"`
		} `json:"rows"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	p := partnerOf(r)
	route, err := a.getRoute(r.Context(), a.db, p.RouteID)
	if err != nil {
		return err
	}
	// "received" → 2 дахь алхам, "shipped" → 3 дахь алхам (чиглэлийн төлөвүүдийн дарааллаар)
	stepOf := map[string]int{"received": 1, "shipped": 2}
	rows := make([]ParcelInput, 0, len(in.Rows))
	for _, x := range in.Rows {
		row := x.ParcelInput
		row.RouteID = route.ID
		row.CustomerPhone = "" // түнш утас өөрчлөхгүй, зөвхөн NZ код
		if i, ok := stepOf[x.Status]; ok && i < len(route.Statuses) && !route.Statuses[i].IsArrived && !route.Statuses[i].IsFinal {
			row.StatusID = route.Statuses[i].ID
		} else {
			row.StatusID = ""
		}
		rows = append(rows, row)
	}
	res, err := a.importRows(r.Context(), actor{Role: "partner"}, rows, "Түнш: "+p.Name)
	if err != nil {
		return err
	}
	return ok(w, res)
}

func (a *App) partnerPhoto(w http.ResponseWriter, r *http.Request) error {
	pt := partnerOf(r)
	p, err := a.getParcel(r.Context(), a.db, `track_code = $1 and route_id = $2`, normCode(r.PathValue("code")), pt.RouteID)
	if err != nil {
		return err
	}
	if err := a.uploadPhoto(r.Context(), r, w, p.ID, actor{}); err != nil {
		return err
	}
	return noContent(w)
}

func (a *App) partnerParcels(w http.ResponseWriter, r *http.Request) error {
	since := r.URL.Query().Get("since")
	if since == "" {
		since = time.Now().Add(-7 * 24 * time.Hour).Format(time.RFC3339)
	}
	rows, _ := a.db.Query(r.Context(), `select p.track_code, coalesce(c.customer_code, ''), p.weight_kg::float8, s.name, p.updated_at
		from parcels p left join profiles c on c.id = p.customer_id join route_statuses s on s.id = p.status_id
		where p.route_id = $1 and p.updated_at >= $2::timestamptz order by p.updated_at desc limit 2000`, partnerOf(r).RouteID, since)
	type row struct {
		TrackCode    string    `json:"track_code"`
		CustomerCode string    `json:"customer_code"`
		WeightKg     float64   `json:"weight_kg"`
		Status       string    `json:"status"`
		UpdatedAt    time.Time `json:"updated_at"`
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[row])
	if err != nil {
		return err
	}
	return ok(w, out)
}
