package app

// Захиалга, төлбөр, мэдэгдэл, хянах самбар, аудит

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ---------- Захиалга ----------

func (a *App) getOrder(r *http.Request, q querier, id string, lock bool) (*Order, error) {
	sql := `select ` + orderCols + ` from orders where id = $1`
	if lock {
		sql += ` for update`
	}
	rows, _ := q.Query(r.Context(), sql, id)
	o, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Order])
	return &o, err
}

func (a *App) listOrders(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+orderCols+` from orders order by created_at desc limit 2000`)
	os, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Order])
	if err != nil {
		return err
	}
	return ok(w, os)
}

var orderStatuses = []string{"requested", "quoted", "paid", "purchased", "shipped", "cancelled"}

func (a *App) updateOrder(w http.ResponseWriter, r *http.Request) error {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		return err
	}
	ac := actorOf(r)
	var out *Order
	var quoted bool
	err = a.tx(r.Context(), func(tx pgx.Tx) error {
		o, err := a.getOrder(r, tx, r.PathValue("id"), true)
		if err != nil {
			return err
		}
		before := *o
		if err := json.Unmarshal(body, o); err != nil {
			return errf(http.StatusBadRequest, "Буруу өгөгдөл")
		}
		o.ID, o.CustomerID, o.RouteID, o.Items, o.CreatedAt = before.ID, before.CustomerID, before.RouteID, before.Items, before.CreatedAt
		if !contains(orderStatuses, o.Status) {
			return errf(http.StatusBadRequest, "Төлөв буруу")
		}
		if o.Status == "quoted" && orderTotal(o) == nil {
			return errf(http.StatusBadRequest, "Үнэ, ханшаа оруулна уу")
		}
		o.TotalMNT = orderTotal(o)
		if err := tx.QueryRow(r.Context(), `update orders set status=$2::order_status, item_total=$3, fx_rate=$4, service_fee_pct=$5,
			local_shipping=$6, total_mnt=$7, admin_note=$8, updated_at=now() where id=$1 returning updated_at`,
			o.ID, o.Status, o.ItemTotal, o.FxRate, o.ServiceFeePct, o.LocalShipping, o.TotalMNT, o.AdminNote).Scan(&o.UpdatedAt); err != nil {
			return err
		}
		quoted = o.Status == "quoted" && before.Status != "quoted"
		a.audit(r.Context(), tx, ac, "order.update", "order", o.ID, map[string]any{"status": []string{before.Status, o.Status}, "total_mnt": o.TotalMNT})
		out = o
		return nil
	})
	if err != nil {
		return err
	}
	if quoted {
		a.sendPushTo([]string{out.CustomerID}, "Захиалгын үнэ ирлээ", fmt.Sprintf("Нийт %.0f₮. Апп-аас төлбөрөө төлнө үү.", *out.TotalMNT),
			map[string]any{"type": "order", "order_id": out.ID})
	}
	return ok(w, out)
}

func (a *App) orderToParcel(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TrackCode string `json:"track_code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	code := normCode(in.TrackCode)
	if len(code) < 6 {
		return errf(http.StatusBadRequest, "Трак код буруу")
	}
	ac := actorOf(r)
	var p *Parcel
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		o, err := a.getOrder(r, tx, r.PathValue("id"), true)
		if err != nil {
			return err
		}
		if o.Status != "purchased" && o.Status != "paid" {
			return errf(http.StatusBadRequest, "Захиалга худалдан авагдсан төлөвт байх ёстой")
		}
		var exists int
		_ = tx.QueryRow(r.Context(), `select count(*) from parcels where track_code = $1`, code).Scan(&exists)
		if exists > 0 {
			return errf(http.StatusConflict, "Энэ трак код бүртгэлтэй байна")
		}
		route, err := a.getRoute(r.Context(), tx, o.RouteID)
		if err != nil {
			return err
		}
		var branch *string
		_ = tx.QueryRow(r.Context(), `select branch_id::text from profiles where id = $1`, o.CustomerID).Scan(&branch)
		p = &Parcel{TrackCode: code, CustomerID: &o.CustomerID, RouteID: route.ID, BranchID: branch, StatusID: route.Statuses[0].ID, OrderID: &o.ID, Note: "Захиалга"}
		if err := saveParcel(r.Context(), tx, p); err != nil {
			return err
		}
		if err := addEvent(r.Context(), tx, p.ID, p.StatusID, ac, "Захиалгаас"); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `update orders set status = 'shipped', updated_at = now() where id = $1`, o.ID); err != nil {
			return err
		}
		a.audit(r.Context(), tx, ac, "order.to_parcel", "order", o.ID, map[string]any{"track_code": code})
		return nil
	})
	if err != nil {
		return err
	}
	return ok(w, p)
}

// ---------- Төлбөр ----------

func (a *App) listPayments(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+paymentCols+` from payments order by created_at desc limit 5000`)
	ps, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Payment])
	if err != nil {
		return err
	}
	return ok(w, ps)
}

// createPayment нь салбар дээр гараар (бэлэн, шилжүүлэг, QPay-ийн апп-аар) авсан төлбөрийг бүртгэнэ.
func (a *App) createPayment(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		CustomerID string   `json:"customer_id"`
		Amount     float64  `json:"amount"`
		Method     string   `json:"method"`
		ParcelIDs  []string `json:"parcel_ids"`
		OrderID    *string  `json:"order_id"`
		PromoCode  string   `json:"promo_code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	if !contains([]string{"cash", "transfer", "qpay", "wallet"}, in.Method) || in.Amount <= 0 {
		return errf(http.StatusBadRequest, "Төлбөрийн мэдээлэл буруу")
	}
	if in.ParcelIDs == nil {
		in.ParcelIDs = []string{}
	}
	ac := actorOf(r)
	if in.Method == "wallet" {
		p, err := a.payFromWallet(r.Context(), in.CustomerID, in.ParcelIDs, branchScope(ac), ac, in.PromoCode)
		if err != nil {
			return err
		}
		return ok(w, p)
	}
	var out Payment
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		// Ачааны нийт дүнг (хадгалалтын төлбөр орсон) серверт тооцож шалгана.
		var items []payItem
		var discount float64
		var promo *string
		if len(in.ParcelIDs) > 0 {
			var total float64
			var err error
			if items, total, err = a.parcelCharges(r.Context(), tx, in.ParcelIDs, in.CustomerID, branchScope(ac)); err != nil {
				return err
			}
			if discount, promo, err = a.applyPromo(r.Context(), tx, in.PromoCode, in.CustomerID, total); err != nil {
				return err
			}
			if math.Abs(total-discount-in.Amount) > 0.5 {
				return errf(http.StatusBadRequest, fmt.Sprintf("Дүн таарахгүй: төлөх дүн %.0f₮", total-discount))
			}
			if err := applyPaidItems(r.Context(), tx, items); err != nil {
				return err
			}
		}
		if in.OrderID != nil {
			if _, err := tx.Exec(r.Context(), `update orders set status = 'paid', updated_at = now() where id = $1 and status = 'quoted'`, *in.OrderID); err != nil {
				return err
			}
		}
		if items == nil {
			items = []payItem{}
		}
		ib, _ := json.Marshal(items)
		rows, _ := tx.Query(r.Context(), `insert into payments (customer_id, amount, method, status, parcel_ids, order_id, created_by, paid_at, items, discount, promo_code)
			values ($1, $2, $3::payment_method, 'paid', $4::uuid[], $5, $6, now(), $7, $8, $9) returning `+paymentCols,
			in.CustomerID, in.Amount, in.Method, in.ParcelIDs, in.OrderID, ac.ID, string(ib), discount, promo)
		p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Payment])
		if err != nil {
			return err
		}
		out = p
		a.audit(r.Context(), tx, ac, "payment.create", "payment", p.ID, map[string]any{"amount": in.Amount, "method": in.Method})
		return nil
	})
	if err != nil {
		return err
	}
	a.afterPaid(out.ID, out.CustomerID)
	return ok(w, out)
}

func (a *App) adminPayWallet(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		CustomerID string   `json:"customer_id"`
		ParcelIDs  []string `json:"parcel_ids"`
		PromoCode  string   `json:"promo_code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ac := actorOf(r)
	p, err := a.payFromWallet(r.Context(), in.CustomerID, in.ParcelIDs, branchScope(ac), ac, in.PromoCode)
	if err != nil {
		return err
	}
	return ok(w, p)
}

// createQPayInvoice нь ачаа эсвэл захиалгын төлбөрийн QPay нэхэмжлэл үүсгэнэ.
func (a *App) createQPayInvoice(r *http.Request, customerID string, parcelIDs []string, orderID *string, promoCode string) (*Payment, *QPayInvoice, error) {
	var amount float64
	items := []payItem{}
	desc := "Найзууд Карго"
	if orderID != nil {
		if err := a.db.QueryRow(r.Context(), `select coalesce(total_mnt,0)::float8 from orders where id = $1 and customer_id = $2 and status = 'quoted'`,
			*orderID, customerID).Scan(&amount); err != nil {
			return nil, nil, errf(http.StatusBadRequest, "Захиалга төлөх боломжгүй төлөвт байна")
		}
		desc += " захиалга"
	} else {
		var err error
		if items, amount, err = a.parcelCharges(r.Context(), a.db, parcelIDs, customerID, nil); err != nil {
			return nil, nil, err
		}
		desc += fmt.Sprintf(" %d ачаа", len(items))
	}
	discount, promo, err := a.applyPromo(r.Context(), a.db, promoCode, customerID, amount)
	if err != nil {
		return nil, nil, err
	}
	amount -= discount
	if amount <= 0 {
		return nil, nil, errf(http.StatusBadRequest, "Төлөх дүн алга")
	}
	if parcelIDs == nil {
		parcelIDs = []string{}
	}
	var payID string
	ib, _ := json.Marshal(items)
	var by *string
	if ac := actorOf(r); ac.ID != "" && ac.Role != "customer" {
		by = &ac.ID
	}
	if err := a.db.QueryRow(r.Context(), `insert into payments (customer_id, amount, method, status, parcel_ids, order_id, items, discount, promo_code, created_by)
		values ($1, $2, 'qpay', 'pending', $3::uuid[], $4, $5, $6, $7, $8) returning id::text`, customerID, amount, parcelIDs, orderID, string(ib), discount, promo, by).Scan(&payID); err != nil {
		return nil, nil, err
	}
	inv, err := a.qpay.CreateInvoice(r.Context(), payID, customerID, desc, amount, a.cfg.PublicURL+"/qpay/callback?payment_id="+payID)
	if err != nil {
		slog.Error("qpay invoice", "err", err)
		_, _ = a.db.Exec(r.Context(), `update payments set status = 'failed' where id = $1`, payID)
		return nil, nil, errf(http.StatusBadGateway, "QPay нэхэмжлэл үүсгэж чадсангүй")
	}
	rows, _ := a.db.Query(r.Context(), `update payments set qpay_invoice_id = $2 where id = $1 returning `+paymentCols, payID, inv.InvoiceID)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Payment])
	return &p, inv, err
}

func (a *App) adminQPayInvoice(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		CustomerID string   `json:"customer_id"`
		ParcelIDs  []string `json:"parcel_ids"`
		PromoCode  string   `json:"promo_code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	p, inv, err := a.createQPayInvoice(r, in.CustomerID, in.ParcelIDs, nil, in.PromoCode)
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"invoice_id": inv.InvoiceID, "qr_text": inv.QRText, "qr_image": inv.QRImage, "urls": inv.URLs, "amount": p.Amount, "payment_id": p.ID})
}

// qpayCallback: QPay энэ URL-ийг дуудахад төлбөрийг QPay-ээс дахин шалгаж баталгаажуулна (callback-д шууд итгэхгүй).
func (a *App) qpayCallback(w http.ResponseWriter, r *http.Request) error {
	st, err := a.checkQPay(r.Context(), r.URL.Query().Get("payment_id"))
	if err != nil {
		return err
	}
	return ok(w, map[string]string{"status": st})
}

// markPaid нь pending төлбөрийг төлсөн болгож, ачаа/захиалгыг шинэчилнэ. Давтан дуудахад аюулгүй.
func (a *App) markPaid(ctx context.Context, payID string) error {
	var customer string
	err := a.tx(ctx, func(tx pgx.Tx) error {
		var parcels []string
		var order *string
		var itemsJSON []byte
		if err := tx.QueryRow(ctx, `update payments set status = 'paid', paid_at = now() where id = $1 and status = 'pending'
			returning customer_id::text, parcel_ids::text[], order_id::text, items`, payID).Scan(&customer, &parcels, &order, &itemsJSON); err != nil {
			return err
		}
		var items []payItem
		_ = json.Unmarshal(itemsJSON, &items)
		if len(items) > 0 {
			if err := applyPaidItems(ctx, tx, items); err != nil {
				return err
			}
		} else if len(parcels) > 0 {
			if _, err := tx.Exec(ctx, `update parcels set paid = true, updated_at = now() where id = any($1::uuid[])`, parcels); err != nil {
				return err
			}
		}
		if order != nil {
			if _, err := tx.Exec(ctx, `update orders set status = 'paid', updated_at = now() where id = $1`, *order); err != nil {
				return err
			}
		}
		a.audit(ctx, tx, actor{}, "payment.qpay_paid", "payment", payID, nil)
		return nil
	})
	if err == pgx.ErrNoRows {
		return nil // аль хэдийн төлөгдсөн
	}
	if err != nil {
		return err
	}
	a.sendPushTo([]string{customer}, "Төлбөр амжилттай", "Таны QPay төлбөр баталгаажлаа.", map[string]any{"type": "payment"})
	a.afterPaid(payID, customer)
	return nil
}

// checkQPay нь pending төлбөрийг QPay-ээс шалгаж, төлөгдсөн бол бүртгэнэ. Төлөвийг буцаана.
func (a *App) checkQPay(ctx context.Context, payID string) (string, error) {
	var invoice *string
	var status string
	var amount float64
	if err := a.db.QueryRow(ctx, `select qpay_invoice_id, status::text, amount::float8 from payments where id = $1`, payID).Scan(&invoice, &status, &amount); err != nil {
		return "", errNotFound
	}
	if status != "pending" || invoice == nil {
		return status, nil
	}
	paid, err := a.qpay.PaidAmount(ctx, *invoice)
	if err != nil {
		slog.Error("qpay check", "err", err)
		return "", errf(http.StatusBadGateway, "QPay шалгаж чадсангүй")
	}
	if paid+0.5 < amount { // дутуу төлбөрийг төлсөнд тооцохгүй
		if paid > 0 {
			slog.Warn("qpay: дутуу төлбөр", "payment", payID, "paid", paid, "amount", amount)
		}
		return "pending", nil
	}
	if err := a.markPaid(ctx, payID); err != nil {
		return "", err
	}
	return "paid", nil
}

// ---------- Мэдэгдэл ----------

func (a *App) listNotifications(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select id::text, title, body, target, target_id::text, sent_count, created_at
		from notifications order by created_at desc limit 500`)
	ns, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Notification])
	if err != nil {
		return err
	}
	return ok(w, ns)
}

func (a *App) sendNotification(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Title    string  `json:"title"`
		Body     string  `json:"body"`
		Target   string  `json:"target"`
		TargetID *string `json:"target_id"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	in.Title, in.Body = strings.TrimSpace(in.Title), strings.TrimSpace(in.Body)
	if in.Title == "" || in.Body == "" {
		return errf(http.StatusBadRequest, "Гарчиг, агуулга оруулна уу")
	}
	var q string
	var args []any
	switch in.Target {
	case "all":
		q = `select id::text from profiles where role = 'customer' and active`
	case "branch":
		q, args = `select id::text from profiles where role = 'customer' and active and branch_id = $1`, []any{in.TargetID}
	case "route":
		q, args = `select distinct customer_id::text from parcels where route_id = $1 and customer_id is not null`, []any{in.TargetID}
	case "customer":
		q, args = `select id::text from profiles where id = $1`, []any{in.TargetID}
	default:
		return errf(http.StatusBadRequest, "Хүлээн авагч буруу")
	}
	rows, _ := a.db.Query(r.Context(), q, args...)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	ac := actorOf(r)
	var n Notification
	err = a.db.QueryRow(r.Context(), `insert into notifications (title, body, target, target_id, sent_count, sent_by)
		values ($1,$2,$3,$4,$5,$6) returning id::text, title, body, target, target_id::text, sent_count, created_at`,
		in.Title, in.Body, in.Target, in.TargetID, len(ids), ac.ID).
		Scan(&n.ID, &n.Title, &n.Body, &n.Target, &n.TargetID, &n.SentCount, &n.CreatedAt)
	if err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, "notification.send", "notification", n.ID, map[string]any{"title": n.Title, "count": len(ids)})
	a.sendPushTo(ids, in.Title, in.Body, map[string]any{"type": "notice"})
	return ok(w, n)
}

// ---------- Хянах самбар ----------

func (a *App) dashboard(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	scope := branchScope(actorOf(r))
	pf := "true" // ачааны шүүлт
	args := []any{}
	if scope != nil {
		pf = "p.branch_id = $1"
		args = append(args, *scope)
	}
	type routeStat struct {
		RouteID string  `json:"route_id"`
		Count   int     `json:"count"`
		Kg      float64 `json:"kg"`
	}
	type statusStat struct {
		RouteID  string `json:"route_id"`
		StatusID string `json:"status_id"`
		Count    int    `json:"count"`
	}
	type dayStat struct {
		Date    string  `json:"date"`
		Parcels int     `json:"parcels"`
		Revenue float64 `json:"revenue"`
	}
	out := struct {
		ParcelsTotal  int          `json:"parcels_total"`
		WaitingPickup int          `json:"waiting_pickup"`
		Unowned       int          `json:"unowned"`
		UnpaidAmount  float64      `json:"unpaid_amount"`
		RevenueToday  float64      `json:"revenue_today"`
		RevenueMonth  float64      `json:"revenue_month"`
		OrdersOpen    int          `json:"orders_open"`
		ByRoute       []routeStat  `json:"by_route"`
		ByStatus      []statusStat `json:"by_status"`
		Daily         []dayStat    `json:"daily"`
	}{}
	// Монголын цагаар (UTC+8) өдөр тоолно.
	const tz = `'Asia/Ulaanbaatar'`
	err := a.db.QueryRow(ctx, `select count(*),
		count(*) filter (where s.is_arrived),
		count(*) filter (where p.customer_id is null),
		coalesce(sum(p.price) filter (where not p.paid and not s.is_final), 0)::float8
		from parcels p join route_statuses s on s.id = p.status_id where `+pf, args...).
		Scan(&out.ParcelsTotal, &out.WaitingPickup, &out.Unowned, &out.UnpaidAmount)
	if err != nil {
		return err
	}
	if err := a.db.QueryRow(ctx, `select
		coalesce(sum(amount) filter (where (paid_at at time zone `+tz+`)::date = (now() at time zone `+tz+`)::date), 0)::float8,
		coalesce(sum(amount) filter (where date_trunc('month', paid_at at time zone `+tz+`) = date_trunc('month', now() at time zone `+tz+`)), 0)::float8
		from payments where status = 'paid'`).Scan(&out.RevenueToday, &out.RevenueMonth); err != nil {
		return err
	}
	_ = a.db.QueryRow(ctx, `select count(*) from orders where status in ('requested','quoted','paid','purchased')`).Scan(&out.OrdersOpen)

	rows, _ := a.db.Query(ctx, `select r.id::text, count(p.id)::int, coalesce(sum(p.chargeable_kg),0)::float8
		from routes r left join parcels p on p.route_id = r.id and `+pf+` group by r.id, r.sort order by r.sort`, args...)
	if out.ByRoute, err = pgx.CollectRows(rows, pgx.RowToStructByPos[routeStat]); err != nil {
		return err
	}
	rows, _ = a.db.Query(ctx, `select p.route_id::text, p.status_id::text, count(*)::int from parcels p where `+pf+` group by 1, 2`, args...)
	if out.ByStatus, err = pgx.CollectRows(rows, pgx.RowToStructByPos[statusStat]); err != nil {
		return err
	}
	rows, _ = a.db.Query(ctx, `with d as (select generate_series((now() at time zone `+tz+`)::date - 13, (now() at time zone `+tz+`)::date, '1 day')::date as day)
		select to_char(d.day, 'FMMM/FMDD'),
			(select count(*)::int from parcels p where (p.created_at at time zone `+tz+`)::date = d.day and `+pf+`),
			(select coalesce(sum(amount),0)::float8 from payments where status = 'paid' and (paid_at at time zone `+tz+`)::date = d.day)
		from d order by d.day`, args...)
	if out.Daily, err = pgx.CollectRows(rows, pgx.RowToStructByPos[dayStat]); err != nil {
		return err
	}
	return ok(w, out)
}

// ---------- Аудит ----------

func (a *App) listAudit(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select id, actor_id::text, action, entity, entity_id, data, created_at
		from audit_logs order by id desc limit 1000`)
	ls, err := pgx.CollectRows(rows, pgx.RowToStructByPos[AuditLog])
	if err != nil {
		return err
	}
	return ok(w, ls)
}
