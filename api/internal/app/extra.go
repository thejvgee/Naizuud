package app

// Касс хаалт, мэдэгдлийн хайрцаг, хөнгөлөлтийн код, зардал ба ашиг/алдагдал, даатгал, ачаа нэгтгэх,
// хууль эрх зүйн текст.

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"math"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// ================= Касс хаалт =================

type CashTotals struct {
	Cash     float64 `json:"cash"`
	Transfer float64 `json:"transfer"`
	QPay     float64 `json:"qpay"`
	Wallet   float64 `json:"wallet"`
	Discount float64 `json:"discount"`
	Count    int     `json:"count"`
}

type CashClosing struct {
	ID           string     `json:"id"`
	StaffID      string     `json:"staff_id"`
	StaffName    string     `json:"staff_name"`
	BranchID     *string    `json:"branch_id"`
	FromAt       time.Time  `json:"from_at"`
	ToAt         time.Time  `json:"to_at"`
	Totals       CashTotals `json:"totals"`
	ExpectedCash float64    `json:"expected_cash"`
	CountedCash  float64    `json:"counted_cash"`
	Diff         float64    `json:"diff"`
	Note         string     `json:"note"`
	CreatedAt    time.Time  `json:"created_at"`
}

// cashShift нь ажилтны сүүлийн хаалтаас хойш авсан төлбөрийг тооцно.
func (a *App) cashShift(ctx context.Context, q querier, staffID string, to time.Time) (time.Time, CashTotals, []Payment, error) {
	var from time.Time
	if err := q.QueryRow(ctx, `select coalesce((select max(to_at) from cash_closings where staff_id = $1), 'epoch'::timestamptz)`, staffID).Scan(&from); err != nil {
		return from, CashTotals{}, nil, err
	}
	rows, _ := q.Query(ctx, `select `+paymentCols+` from payments where created_by = $1 and status = 'paid' and paid_at > $2 and paid_at <= $3
		order by paid_at`, staffID, from, to)
	ps, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Payment])
	if err != nil {
		return from, CashTotals{}, nil, err
	}
	var t CashTotals
	for _, p := range ps {
		switch p.Method {
		case "cash":
			t.Cash += p.Amount
		case "transfer":
			t.Transfer += p.Amount
		case "qpay":
			t.QPay += p.Amount
		case "wallet":
			t.Wallet += p.Amount
		}
		t.Discount += p.Discount
		t.Count++
	}
	if ps == nil {
		ps = []Payment{}
	}
	return from, t, ps, nil
}

func (a *App) cashCurrent(w http.ResponseWriter, r *http.Request) error {
	now := time.Now()
	from, t, ps, err := a.cashShift(r.Context(), a.db, actorOf(r).ID, now)
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"from": from, "to": now, "totals": t, "expected_cash": t.Cash, "payments": ps})
}

func (a *App) cashClose(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		CountedCash float64 `json:"counted_cash"`
		Note        string  `json:"note"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.CountedCash < 0 {
		return errf(http.StatusBadRequest, "Тоолсон мөнгө буруу")
	}
	ac := actorOf(r)
	var out CashClosing
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		// Нэг ажилтан зэрэг хоёр хаалт хийхээс сэргийлнэ.
		if _, err := tx.Exec(r.Context(), `select pg_advisory_xact_lock(hashtext('cash:' || $1))`, ac.ID); err != nil {
			return err
		}
		now := time.Now()
		from, t, _, err := a.cashShift(r.Context(), tx, ac.ID, now)
		if err != nil {
			return err
		}
		tb, _ := json.Marshal(t)
		diff := math.Round(in.CountedCash - t.Cash)
		if err := tx.QueryRow(r.Context(), `insert into cash_closings (staff_id, branch_id, from_at, to_at, totals, expected_cash, counted_cash, diff, note)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id::text, created_at`,
			ac.ID, ac.BranchID, from, now, string(tb), t.Cash, in.CountedCash, diff, strings.TrimSpace(in.Note)).Scan(&out.ID, &out.CreatedAt); err != nil {
			return err
		}
		out = CashClosing{ID: out.ID, StaffID: ac.ID, BranchID: ac.BranchID, FromAt: from, ToAt: now, Totals: t, ExpectedCash: t.Cash,
			CountedCash: in.CountedCash, Diff: diff, Note: strings.TrimSpace(in.Note), CreatedAt: out.CreatedAt}
		a.audit(r.Context(), tx, ac, "cash.close", "cash_closing", out.ID, map[string]any{"expected": t.Cash, "counted": in.CountedCash, "diff": diff})
		return nil
	})
	if err != nil {
		return err
	}
	if out.Diff != 0 {
		a.alert(fmt.Sprintf("Касс хаалт: зөрүү %.0f₮ (хүлээгдсэн %.0f₮, тоолсон %.0f₮)", out.Diff, out.ExpectedCash, out.CountedCash))
	}
	return ok(w, out)
}

func (a *App) cashClosings(w http.ResponseWriter, r *http.Request) error {
	ac := actorOf(r)
	where, args := "true", []any{}
	if ac.Role != "admin" {
		where, args = "c.staff_id = $1", []any{ac.ID}
	} else if v := r.URL.Query().Get("staff_id"); v != "" {
		where, args = "c.staff_id::text = $1", []any{v}
	}
	rows, _ := a.db.Query(r.Context(), `select c.id::text, c.staff_id::text, coalesce(nullif(p.name, ''), p.username, ''), c.branch_id::text, c.from_at, c.to_at,
		c.totals, c.expected_cash::float8, c.counted_cash::float8, c.diff::float8, c.note, c.created_at
		from cash_closings c join profiles p on p.id = c.staff_id where `+where+` order by c.to_at desc limit 300`, args...)
	defer rows.Close()
	out := []CashClosing{}
	for rows.Next() {
		var c CashClosing
		var tb []byte
		if err := rows.Scan(&c.ID, &c.StaffID, &c.StaffName, &c.BranchID, &c.FromAt, &c.ToAt, &tb, &c.ExpectedCash, &c.CountedCash, &c.Diff, &c.Note, &c.CreatedAt); err != nil {
			return err
		}
		_ = json.Unmarshal(tb, &c.Totals)
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return ok(w, out)
}

// ================= Мэдэгдлийн хайрцаг =================

type InboxItem struct {
	ID        int64           `json:"id"`
	Title     string          `json:"title"`
	Body      string          `json:"body"`
	Data      json.RawMessage `json:"data"`
	ReadAt    *time.Time      `json:"read_at"`
	CreatedAt time.Time       `json:"created_at"`
}

func (a *App) inboxAdd(ctx context.Context, ids []string, title, body string, data map[string]any) error {
	if len(ids) == 0 {
		return nil
	}
	b, _ := json.Marshal(data)
	if data == nil {
		b = []byte("{}")
	}
	_, err := a.db.Exec(ctx, `insert into inbox (profile_id, title, body, data)
		select p.id, $2, $3, $4 from profiles p where p.id = any($1::uuid[]) and p.role = 'customer'`, ids, title, body, string(b))
	return err
}

func (a *App) myInbox(w http.ResponseWriter, r *http.Request) error {
	id := actorOf(r).ID
	rows, _ := a.db.Query(r.Context(), `select id, title, body, data, read_at, created_at from inbox where profile_id = $1
		order by created_at desc limit 100`, id)
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[InboxItem])
	if err != nil {
		return err
	}
	if items == nil {
		items = []InboxItem{}
	}
	var unread int
	_ = a.db.QueryRow(r.Context(), `select count(*) from inbox where profile_id = $1 and read_at is null`, id).Scan(&unread)
	return ok(w, map[string]any{"items": items, "unread": unread})
}

func (a *App) myInboxRead(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		IDs []int64 `json:"ids"`
		All bool    `json:"all"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	id := actorOf(r).ID
	var err error
	if in.All {
		_, err = a.db.Exec(r.Context(), `update inbox set read_at = now() where profile_id = $1 and read_at is null`, id)
	} else if len(in.IDs) > 0 {
		_, err = a.db.Exec(r.Context(), `update inbox set read_at = now() where profile_id = $1 and id = any($2) and read_at is null`, id, in.IDs)
	}
	if err != nil {
		return err
	}
	return noContent(w)
}

// ================= Хөнгөлөлтийн код =================

type Promo struct {
	Code        string    `json:"code"`
	Kind        string    `json:"kind"`
	Value       float64   `json:"value"`
	MinAmount   float64   `json:"min_amount"`
	MaxUses     *int      `json:"max_uses"`
	PerCustomer int       `json:"per_customer"`
	ValidUntil  *string   `json:"valid_until"`
	Active      bool      `json:"active"`
	Note        string    `json:"note"`
	CreatedAt   time.Time `json:"created_at"`
	Used        int       `json:"used"`
	Discounted  float64   `json:"discounted"`
}

const promoSelect = `select c.code, c.kind, c.value::float8, c.min_amount::float8, c.max_uses, c.per_customer, to_char(c.valid_until, 'YYYY-MM-DD'),
	c.active, c.note, c.created_at,
	(select count(*) from payments p where p.promo_code = c.code and p.status = 'paid')::int,
	(select coalesce(sum(p.discount), 0) from payments p where p.promo_code = c.code and p.status = 'paid')::float8
	from promo_codes c`

// promoDiscount нь кодын төрлөөс хамаарч хөнгөлөлтийн дүнг тооцно (нийт дүнгээс хэтрэхгүй).
func promoDiscount(kind string, value, total float64) float64 {
	d := value
	if kind == "percent" {
		d = math.Round(total * math.Min(value, 100) / 100)
	}
	return math.Max(0, math.Min(d, total))
}

// applyPromo нь кодыг шалгаж хөнгөлөлтийн дүнг буцаана. Код хоосон бол 0.
func (a *App) applyPromo(ctx context.Context, q querier, code, customerID string, total float64) (float64, *string, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return 0, nil, nil
	}
	rows, _ := q.Query(ctx, promoSelect+` where c.code = $1`, code)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Promo])
	invalid := errf(http.StatusBadRequest, "Урамшууллын код хүчингүй байна")
	if err != nil || !p.Active {
		return 0, nil, invalid
	}
	if p.ValidUntil != nil && *p.ValidUntil < time.Now().In(ubTZ).Format("2006-01-02") {
		return 0, nil, errf(http.StatusBadRequest, "Урамшууллын кодын хугацаа дууссан")
	}
	if total < p.MinAmount {
		return 0, nil, errf(http.StatusBadRequest, fmt.Sprintf("Энэ код %.0f₮-өөс дээш төлбөрт хүчинтэй", p.MinAmount))
	}
	if p.MaxUses != nil && p.Used >= *p.MaxUses {
		return 0, nil, errf(http.StatusBadRequest, "Урамшууллын кодын тоо дууссан")
	}
	if p.PerCustomer > 0 {
		var mine int
		_ = q.QueryRow(ctx, `select count(*) from payments where promo_code = $1 and customer_id = $2 and status = 'paid'`, code, customerID).Scan(&mine)
		if mine >= p.PerCustomer {
			return 0, nil, errf(http.StatusBadRequest, "Та энэ кодыг аль хэдийн ашигласан байна")
		}
	}
	return promoDiscount(p.Kind, p.Value, total), &p.Code, nil
}

func (a *App) listPromos(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), promoSelect+` order by c.created_at desc`)
	ps, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Promo])
	if err != nil {
		return err
	}
	if ps == nil {
		ps = []Promo{}
	}
	return ok(w, ps)
}

func (a *App) savePromo(w http.ResponseWriter, r *http.Request) error {
	var p Promo
	if err := readJSON(r, &p); err != nil {
		return err
	}
	p.Code = strings.ToUpper(normCode(p.Code))
	if pv := r.PathValue("code"); pv != "" {
		p.Code = strings.ToUpper(pv)
	}
	if len(p.Code) < 3 || len(p.Code) > 30 {
		return errf(http.StatusBadRequest, "Код 3–30 үсэг, тоо байна")
	}
	if p.Kind != "percent" && p.Kind != "amount" {
		return errf(http.StatusBadRequest, "Төрөл буруу")
	}
	if p.Value <= 0 || (p.Kind == "percent" && p.Value > 100) || p.MinAmount < 0 || p.PerCustomer < 0 {
		return errf(http.StatusBadRequest, "Утга буруу")
	}
	if p.ValidUntil != nil && *p.ValidUntil == "" {
		p.ValidUntil = nil
	}
	_, err := a.db.Exec(r.Context(), `insert into promo_codes (code, kind, value, min_amount, max_uses, per_customer, valid_until, active, note)
		values ($1, $2, $3, $4, $5, $6, $7::date, $8, $9)
		on conflict (code) do update set kind = excluded.kind, value = excluded.value, min_amount = excluded.min_amount,
			max_uses = excluded.max_uses, per_customer = excluded.per_customer, valid_until = excluded.valid_until,
			active = excluded.active, note = excluded.note`,
		p.Code, p.Kind, p.Value, p.MinAmount, p.MaxUses, p.PerCustomer, p.ValidUntil, p.Active, strings.TrimSpace(p.Note))
	if err != nil {
		return err
	}
	a.audit(r.Context(), a.db, actorOf(r), "promo.save", "promo", p.Code, p)
	rows, _ := a.db.Query(r.Context(), promoSelect+` where c.code = $1`, p.Code)
	out, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Promo])
	if err != nil {
		return err
	}
	return ok(w, out)
}

// myPromoCheck: харилцагч төлөхөөс өмнө кодын хөнгөлөлтийг урьдчилан харна.
func (a *App) myPromoCheck(w http.ResponseWriter, r *http.Request) error {
	return a.promoCheck(w, r, actorOf(r).ID)
}

// adminPromoCheck: касс дээр харилцагчийн ачаанд код хэрэглэхэд хөнгөлөлтийг урьдчилан харуулна.
func (a *App) adminPromoCheck(w http.ResponseWriter, r *http.Request) error {
	return a.promoCheck(w, r, "")
}

func (a *App) promoCheck(w http.ResponseWriter, r *http.Request, customerID string) error {
	var in struct {
		Code       string   `json:"code"`
		ParcelIDs  []string `json:"parcel_ids"`
		CustomerID string   `json:"customer_id"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if customerID == "" {
		customerID = in.CustomerID
	}
	if customerID == "" {
		return errf(400, "Харилцагч сонгоно уу")
	}
	_, total, err := a.parcelCharges(r.Context(), a.db, in.ParcelIDs, customerID, nil)
	if err != nil {
		return err
	}
	d, _, err := a.applyPromo(r.Context(), a.db, in.Code, customerID, total)
	if err != nil {
		return err
	}
	return ok(w, map[string]float64{"total": total, "discount": d, "amount": total - d})
}

// ================= Зардал, ашиг/алдагдал =================

type Expense struct {
	ID         string    `json:"id"`
	SpentOn    string    `json:"spent_on"`
	Category   string    `json:"category"`
	Amount     float64   `json:"amount"`
	Note       string    `json:"note"`
	BranchID   *string   `json:"branch_id"`
	ShipmentID *string   `json:"shipment_id"`
	CreatedBy  *string   `json:"created_by"`
	CreatedAt  time.Time `json:"created_at"`
}

const expenseCols = `id::text, to_char(spent_on, 'YYYY-MM-DD'), category, amount::float8, note, branch_id::text, shipment_id::text, created_by::text, created_at`

// monthRange: ?month=YYYY-MM эсвэл ?from=YYYY-MM-DD&to=YYYY-MM-DD (хоосон бол энэ сар).
func monthRange(r *http.Request) (string, string) {
	if m, err := time.ParseInLocation("2006-01", r.URL.Query().Get("month"), ubTZ); err == nil {
		return m.Format("2006-01-02"), m.AddDate(0, 1, -1).Format("2006-01-02")
	}
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	now := time.Now().In(ubTZ)
	if _, err := time.Parse("2006-01-02", from); err != nil {
		from = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, ubTZ).Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", to); err != nil {
		to = now.Format("2006-01-02")
	}
	return from, to
}

func (a *App) listExpenses(w http.ResponseWriter, r *http.Request) error {
	from, to := monthRange(r)
	rows, _ := a.db.Query(r.Context(), `select `+expenseCols+` from expenses where spent_on between $1::date and $2::date order by spent_on desc, created_at desc`, from, to)
	es, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Expense])
	if err != nil {
		return err
	}
	if es == nil {
		es = []Expense{}
	}
	return ok(w, es)
}

func (a *App) createExpense(w http.ResponseWriter, r *http.Request) error {
	var e Expense
	if err := readJSON(r, &e); err != nil {
		return err
	}
	e.Category = strings.TrimSpace(e.Category)
	if e.Category == "" || e.Amount <= 0 {
		return errf(http.StatusBadRequest, "Ангилал, дүнгээ оруулна уу")
	}
	if _, err := time.Parse("2006-01-02", e.SpentOn); err != nil {
		e.SpentOn = time.Now().In(ubTZ).Format("2006-01-02")
	}
	for _, p := range []**string{&e.BranchID, &e.ShipmentID} {
		if *p != nil && **p == "" {
			*p = nil
		}
	}
	ac := actorOf(r)
	rows, _ := a.db.Query(r.Context(), `insert into expenses (spent_on, category, amount, note, branch_id, shipment_id, created_by)
		values ($1::date, $2, $3, $4, $5, $6, $7) returning `+expenseCols, e.SpentOn, e.Category, e.Amount, strings.TrimSpace(e.Note), e.BranchID, e.ShipmentID, ac.ID)
	out, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Expense])
	if err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, "expense.create", "expense", out.ID, map[string]any{"category": out.Category, "amount": out.Amount})
	return ok(w, out)
}

func (a *App) deleteExpense(w http.ResponseWriter, r *http.Request) error {
	tag, err := a.db.Exec(r.Context(), `delete from expenses where id = $1`, r.PathValue("id"))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	a.audit(r.Context(), a.db, actorOf(r), "expense.delete", "expense", r.PathValue("id"), nil)
	return noContent(w)
}

type PnL struct {
	From         string             `json:"from"`
	To           string             `json:"to"`
	Revenue      map[string]float64 `json:"revenue"` // төлбөрийн хэлбэрээр
	RevenueTotal float64            `json:"revenue_total"`
	DeliveryFees float64            `json:"delivery_fees"`
	Discounts    float64            `json:"discounts"`
	PartnerCost  float64            `json:"partner_cost"`
	Expenses     map[string]float64 `json:"expenses"` // ангиллаар
	ExpenseTotal float64            `json:"expense_total"`
	Compensation float64            `json:"compensation"`
	Referral     float64            `json:"referral"`
	Profit       float64            `json:"profit"`
}

func (a *App) pnlReport(w http.ResponseWriter, r *http.Request) error {
	from, to := monthRange(r)
	ctx := r.Context()
	p := PnL{From: from, To: to, Revenue: map[string]float64{}, Expenses: map[string]float64{}}
	// Хугацааг Улаанбаатарын цагаар: [from 00:00, to+1 00:00)
	rng := `>= ($1::date)::timestamp at time zone 'Asia/Ulaanbaatar' and %s < ($2::date + 1)::timestamp at time zone 'Asia/Ulaanbaatar'`
	q := func(col string) string { return col + " " + fmt.Sprintf(rng, col) }
	rows, err := a.db.Query(ctx, `select method::text, coalesce(sum(amount), 0)::float8, coalesce(sum(discount), 0)::float8 from payments
		where status = 'paid' and `+q("paid_at")+` group by method`, from, to)
	if err != nil {
		return err
	}
	for rows.Next() {
		var m string
		var v, d float64
		_ = rows.Scan(&m, &v, &d)
		p.Revenue[m] = v
		p.RevenueTotal += v
		p.Discounts += d
	}
	rows.Close()
	_ = a.db.QueryRow(ctx, `select coalesce(sum(fee), 0)::float8 from deliveries where fee_paid and status = 'delivered' and `+q("updated_at"), from, to).Scan(&p.DeliveryFees)
	_ = a.db.QueryRow(ctx, `select coalesce(sum(amount * fx_rate), 0)::float8 from partner_bills where `+q("created_at"), from, to).Scan(&p.PartnerCost)
	rows, err = a.db.Query(ctx, `select category, sum(amount)::float8 from expenses where spent_on between $1::date and $2::date group by category order by 2 desc`, from, to)
	if err != nil {
		return err
	}
	for rows.Next() {
		var c string
		var v float64
		_ = rows.Scan(&c, &v)
		p.Expenses[c] = v
		p.ExpenseTotal += v
	}
	rows.Close()
	_ = a.db.QueryRow(ctx, `select coalesce(sum(compensation), 0)::float8 from claims where compensated_at is not null and `+q("compensated_at"), from, to).Scan(&p.Compensation)
	_ = a.db.QueryRow(ctx, `select coalesce(sum(amount), 0)::float8 from wallet_tx where reason = 'referral' and `+q("created_at"), from, to).Scan(&p.Referral)
	p.Profit = math.Round(p.RevenueTotal + p.DeliveryFees - p.PartnerCost - p.ExpenseTotal - p.Compensation - p.Referral)
	return ok(w, p)
}

// ================= Ачаа нэгтгэх =================

type Consolidation struct {
	ID             string    `json:"id"`
	CustomerID     string    `json:"customer_id"`
	ParcelIDs      []string  `json:"parcel_ids"`
	Status         string    `json:"status"`
	Note           string    `json:"note"`
	AdminNote      string    `json:"admin_note"`
	ResultParcelID *string   `json:"result_parcel_id"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

const consolidationCols = `id::text, customer_id::text, parcel_ids::text[], status, note, admin_note, result_parcel_id::text, created_at, updated_at`

func (a *App) myConsolidations(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+consolidationCols+` from consolidations where customer_id = $1 order by created_at desc limit 100`, actorOf(r).ID)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Consolidation])
	if err != nil {
		return err
	}
	if out == nil {
		out = []Consolidation{}
	}
	return ok(w, out)
}

func (a *App) myRequestConsolidation(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ParcelIDs []string `json:"parcel_ids"`
		Note      string   `json:"note"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if len(in.ParcelIDs) < 2 || len(in.ParcelIDs) > 50 {
		return errf(http.StatusBadRequest, "Нэгтгэх 2-оос дээш ачаа сонгоно уу")
	}
	ac := actorOf(r)
	var out Consolidation
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var n, routes int
		// Өөрийн, төлөгдөөгүй, нэгтгэгдээгүй, ачилтад ороогүй, хараахан ирээгүй ачаа; нэг чиглэл.
		if err := tx.QueryRow(r.Context(), `select count(*), count(distinct p.route_id) from parcels p join route_statuses s on s.id = p.status_id
			where p.id = any($1::uuid[]) and p.customer_id = $2 and not p.paid and p.merged_into is null and p.shipment_id is null
			and not s.is_arrived and not s.is_final
			and not exists (select 1 from consolidations c where p.id = any(c.parcel_ids) and c.status = 'requested')`,
			in.ParcelIDs, ac.ID).Scan(&n, &routes); err != nil {
			return err
		}
		if n != len(in.ParcelIDs) {
			return errf(http.StatusBadRequest, "Зөвхөн гадаад агуулахад байгаа, ачилтад ороогүй өөрийн ачааг нэгтгэнэ")
		}
		if routes != 1 {
			return errf(http.StatusBadRequest, "Нэг чиглэлийн ачааг л нэгтгэнэ")
		}
		rows, _ := tx.Query(r.Context(), `insert into consolidations (customer_id, parcel_ids, note) values ($1, $2::uuid[], $3) returning `+consolidationCols,
			ac.ID, in.ParcelIDs, strings.TrimSpace(in.Note))
		var err error
		out, err = pgx.CollectOneRow(rows, pgx.RowToStructByPos[Consolidation])
		return err
	})
	if err != nil {
		return err
	}
	return ok(w, out)
}

func (a *App) myCancelConsolidation(w http.ResponseWriter, r *http.Request) error {
	tag, err := a.db.Exec(r.Context(), `update consolidations set status = 'cancelled', updated_at = now() where id = $1 and customer_id = $2 and status = 'requested'`,
		r.PathValue("id"), actorOf(r).ID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errf(http.StatusBadRequest, "Зөвхөн хүлээгдэж буй хүсэлтийг цуцална")
	}
	return noContent(w)
}

func (a *App) listConsolidations(w http.ResponseWriter, r *http.Request) error {
	where, args := "true", []any{}
	if v := r.URL.Query().Get("status"); v != "" {
		where, args = "status = $1", []any{v}
	}
	rows, _ := a.db.Query(r.Context(), `select `+consolidationCols+` from consolidations where `+where+` order by created_at desc limit 500`, args...)
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Consolidation])
	if err != nil {
		return err
	}
	if out == nil {
		out = []Consolidation{}
	}
	return ok(w, out)
}

func randomDigits(n int) string {
	var b strings.Builder
	for i := 0; i < n; i++ {
		d, _ := rand.Int(rand.Reader, big.NewInt(10))
		b.WriteByte(byte('0' + d.Int64()))
	}
	return b.String()
}

// completeConsolidation: агуулах олон ачааг нэг хайрцагт хийж, шинэ ачаа үүсгэнэ. Доторх ачаа үнэгүй болно.
func (a *App) completeConsolidation(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TrackCode string   `json:"track_code"`
		WeightKg  float64  `json:"weight_kg"`
		LengthCm  *float64 `json:"length_cm"`
		WidthCm   *float64 `json:"width_cm"`
		HeightCm  *float64 `json:"height_cm"`
		AdminNote string   `json:"admin_note"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.WeightKg < 0 {
		return errf(http.StatusBadRequest, "Жин буруу")
	}
	ac := actorOf(r)
	var master *Parcel
	var customer string
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var c Consolidation
		rows, _ := tx.Query(r.Context(), `select `+consolidationCols+` from consolidations where id = $1 for update`, r.PathValue("id"))
		var err error
		if c, err = pgx.CollectOneRow(rows, pgx.RowToStructByPos[Consolidation]); err != nil {
			return err
		}
		if c.Status != "requested" {
			return errf(http.StatusBadRequest, "Энэ хүсэлт аль хэдийн шийдэгдсэн")
		}
		prow, _ := tx.Query(r.Context(), `select `+parcelCols+` from parcels where id = any($1::uuid[]) for update`, c.ParcelIDs)
		kids, err := pgx.CollectRows(prow, pgx.RowToAddrOfStructByPos[Parcel])
		if err != nil {
			return err
		}
		if len(kids) != len(c.ParcelIDs) {
			return errf(http.StatusBadRequest, "Зарим ачаа олдсонгүй")
		}
		for _, k := range kids {
			if k.Paid || k.MergedInto != nil {
				return errf(http.StatusBadRequest, k.TrackCode+": төлөгдсөн эсвэл нэгтгэгдсэн ачаа")
			}
		}
		route, err := a.getRoute(r.Context(), tx, kids[0].RouteID)
		if err != nil {
			return err
		}
		s, err := a.loadSettings(r.Context())
		if err != nil {
			return err
		}
		code := normCode(in.TrackCode)
		if code == "" {
			code = "NZC" + randomDigits(9)
		}
		var exists int
		_ = tx.QueryRow(r.Context(), `select count(*) from parcels where track_code = $1`, code).Scan(&exists)
		if exists > 0 {
			return errf(http.StatusConflict, "Энэ трак код бүртгэлтэй байна")
		}
		codes := make([]string, 0, len(kids))
		var declared float64
		var insured bool
		for _, k := range kids {
			codes = append(codes, k.TrackCode)
			declared += k.Declared
			insured = insured || k.Insured
		}
		master = &Parcel{TrackCode: code, CustomerID: kids[0].CustomerID, RouteID: route.ID, BranchID: kids[0].BranchID, StatusID: kids[0].StatusID,
			WeightKg: in.WeightKg, LengthCm: in.LengthCm, WidthCm: in.WidthCm, HeightCm: in.HeightCm,
			Declared: declared, Insured: insured, ExtraFee: s.Ops.ConsolidationFee,
			Note: "Нэгтгэсэн: " + strings.Join(codes, ", ")}
		master.InsuranceFee = insuranceFee(master.Insured, master.Declared, s.Ops)
		reprice(master, route)
		if err := saveParcel(r.Context(), tx, master); err != nil {
			return err
		}
		if err := addEvent(r.Context(), tx, master.ID, master.StatusID, ac, master.Note); err != nil {
			return err
		}
		for _, k := range kids {
			k.MergedInto = &master.ID
			k.InsuranceFee = 0
			if err := saveParcel(r.Context(), tx, k); err != nil {
				return err
			}
			if err := addEvent(r.Context(), tx, k.ID, k.StatusID, ac, "Нэгтгэгдсэн → "+code); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `update consolidations set status = 'done', result_parcel_id = $2, admin_note = $3, updated_at = now() where id = $1`,
			c.ID, master.ID, strings.TrimSpace(in.AdminNote)); err != nil {
			return err
		}
		customer = c.CustomerID
		a.audit(r.Context(), tx, ac, "consolidation.done", "consolidation", c.ID, map[string]any{"track_code": code, "parcels": codes})
		return nil
	})
	if err != nil {
		return err
	}
	a.sendPushTo([]string{customer}, "Ачаа нэгтгэгдлээ", fmt.Sprintf("Таны ачааг нэгтгэж %s кодтой болголоо.", master.TrackCode),
		map[string]any{"type": "parcel", "parcel_id": master.ID})
	_ = a.decorate(r.Context(), master)
	return ok(w, master)
}

func (a *App) cancelConsolidation(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		AdminNote string `json:"admin_note"`
	}
	_ = readJSON(r, &in)
	tag, err := a.db.Exec(r.Context(), `update consolidations set status = 'cancelled', admin_note = $2, updated_at = now() where id = $1 and status = 'requested'`,
		r.PathValue("id"), strings.TrimSpace(in.AdminNote))
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errf(http.StatusBadRequest, "Зөвхөн хүлээгдэж буй хүсэлтийг цуцална")
	}
	a.audit(r.Context(), a.db, actorOf(r), "consolidation.cancel", "consolidation", r.PathValue("id"), nil)
	return noContent(w)
}

// ================= Хууль эрх зүй, нийтийн мэдээлэл =================

func (a *App) publicLegal(w http.ResponseWriter, r *http.Request) error {
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"legal": s.Legal, "company": s.Company})
}

func (a *App) publicWebPushKey(w http.ResponseWriter, r *http.Request) error {
	return ok(w, map[string]string{"key": a.cfg.VAPIDPublic})
}

// myInsurance: харилцагч ачааныхаа үнийг мэдүүлж, даатгуулна (төлөгдөөгүй, хүлээлгэж өгөөгүй ачаанд).
func (a *App) myInsurance(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Declared float64 `json:"declared_value"`
		Insured  bool    `json:"insured"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if in.Declared < 0 || in.Declared > 1e9 {
		return errf(http.StatusBadRequest, "Мэдүүлсэн үнэ буруу")
	}
	ac := actorOf(r)
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	var out *Parcel
	err = a.tx(r.Context(), func(tx pgx.Tx) error {
		p, err := a.getParcel(r.Context(), tx, `id = $1 and customer_id = $2 for update`, r.PathValue("id"), ac.ID)
		if err != nil {
			return err
		}
		var arrived bool
		_ = tx.QueryRow(r.Context(), `select is_arrived or is_final from route_statuses where id = $1`, p.StatusID).Scan(&arrived)
		if p.Paid || p.MergedInto != nil || arrived {
			return errf(http.StatusBadRequest, "Ирсэн эсвэл төлөгдсөн ачааны даатгалыг өөрчлөх боломжгүй")
		}
		p.Declared, p.Insured = in.Declared, in.Insured && in.Declared > 0
		p.InsuranceFee = insuranceFee(p.Insured, p.Declared, s.Ops)
		if err := saveParcel(r.Context(), tx, p); err != nil {
			return err
		}
		a.audit(r.Context(), tx, ac, "parcel.insurance", "parcel", p.TrackCode, map[string]any{"declared": p.Declared, "insured": p.Insured})
		out = p
		return nil
	})
	if err != nil {
		return err
	}
	_ = a.decorate(r.Context(), out)
	return ok(w, out)
}
