package app

// Чиглэл, салбар, хэрэглэгч, тохиргоо

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

// ---------- Чиглэл ----------

func (a *App) loadRoutes(ctx context.Context, q querier, where string, args ...any) ([]Route, error) {
	rows, _ := q.Query(ctx, `select `+routeCols+` from routes `+where+` order by sort, created_at`, args...)
	routes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Route])
	if err != nil {
		return nil, err
	}
	for i := range routes {
		rows, _ := q.Query(ctx, `select `+statusCols+` from route_statuses where route_id = $1 order by sort`, routes[i].ID)
		if routes[i].Statuses, err = pgx.CollectRows(rows, pgx.RowToStructByPos[RouteStatus]); err != nil {
			return nil, err
		}
	}
	return routes, nil
}

func (a *App) getRoute(ctx context.Context, q querier, id string) (*Route, error) {
	rs, err := a.loadRoutes(ctx, q, `where id = $1`, id)
	if err != nil {
		return nil, err
	}
	if len(rs) == 0 {
		return nil, errf(http.StatusBadRequest, "Чиглэл олдсонгүй")
	}
	return &rs[0], nil
}

func (a *App) listRoutes(w http.ResponseWriter, r *http.Request) error {
	rs, err := a.loadRoutes(r.Context(), a.db, "")
	if err != nil {
		return err
	}
	return ok(w, rs)
}

func (a *App) saveRoute(w http.ResponseWriter, r *http.Request) error {
	var in Route
	if err := readJSON(r, &in); err != nil {
		return err
	}
	in.ID = r.PathValue("id")
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" {
		return errf(http.StatusBadRequest, "Нэр оруулна уу")
	}
	if len(in.Statuses) < 2 {
		return errf(http.StatusBadRequest, "Хамгийн багадаа 2 төлөв байна")
	}
	var arrived, final int
	for _, s := range in.Statuses {
		if strings.TrimSpace(s.Name) == "" {
			return errf(http.StatusBadRequest, "Төлөвийн нэр хоосон байна")
		}
		if s.IsArrived {
			arrived++
		}
		if s.IsFinal {
			final++
		}
	}
	if arrived != 1 || final != 1 {
		return errf(http.StatusBadRequest, "Яг нэг «салбарт ирсэн», нэг «олгосон» төлөв байна")
	}
	if in.VolumetricDivisor <= 0 {
		in.VolumetricDivisor = 6000
	}
	ac := actorOf(r)
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		if in.ID == "" {
			if err := tx.QueryRow(r.Context(), `insert into routes (name, country, transport, warehouse_address, price_per_kg, min_fee,
				volumetric_divisor, eta_days_min, eta_days_max, currency, active, sort)
				values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id::text`,
				in.Name, in.Country, in.Transport, in.WarehouseAddress, in.PricePerKg, in.MinFee, in.VolumetricDivisor,
				in.EtaDaysMin, in.EtaDaysMax, in.Currency, in.Active, in.Sort).Scan(&in.ID); err != nil {
				return err
			}
		} else {
			tag, err := tx.Exec(r.Context(), `update routes set name=$2, country=$3, transport=$4, warehouse_address=$5, price_per_kg=$6,
				min_fee=$7, volumetric_divisor=$8, eta_days_min=$9, eta_days_max=$10, currency=$11, active=$12, sort=$13 where id=$1`,
				in.ID, in.Name, in.Country, in.Transport, in.WarehouseAddress, in.PricePerKg, in.MinFee, in.VolumetricDivisor,
				in.EtaDaysMin, in.EtaDaysMax, in.Currency, in.Active, in.Sort)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return errNotFound
			}
		}
		// Төлөвүүд: sort-ийн unique зөрчихгүйн тулд эхлээд түр сөрөг болгоно.
		if _, err := tx.Exec(r.Context(), `update route_statuses set sort = -sort - 1000 where route_id = $1`, in.ID); err != nil {
			return err
		}
		keep := []string{}
		for i, s := range in.Statuses {
			if s.ID != "" {
				tag, err := tx.Exec(r.Context(), `update route_statuses set name=$3, description=$4, sort=$5, is_arrived=$6, is_final=$7, notify=$8
					where id=$1 and route_id=$2`, s.ID, in.ID, s.Name, s.Description, i+1, s.IsArrived, s.IsFinal, s.Notify)
				if err != nil {
					return err
				}
				if tag.RowsAffected() == 1 {
					keep = append(keep, s.ID)
					continue
				}
			}
			var id string
			if err := tx.QueryRow(r.Context(), `insert into route_statuses (route_id, name, description, sort, is_arrived, is_final, notify)
				values ($1,$2,$3,$4,$5,$6,$7) returning id::text`, in.ID, s.Name, s.Description, i+1, s.IsArrived, s.IsFinal, s.Notify).Scan(&id); err != nil {
				return err
			}
			keep = append(keep, id)
		}
		// Хасагдсан төлөвт ачаа байвал устгахгүй.
		var used int
		if err := tx.QueryRow(r.Context(), `select count(*) from parcels where route_id = $1 and not (status_id::text = any($2))`, in.ID, keep).Scan(&used); err != nil {
			return err
		}
		if used > 0 {
			return errf(http.StatusConflict, "Устгах гэж буй төлөвт ачаа байна. Эхлээд ачааг өөр төлөвт шилжүүлнэ үү.")
		}
		if _, err := tx.Exec(r.Context(), `delete from parcel_events e using route_statuses s where e.status_id = s.id and s.route_id = $1 and not (s.id::text = any($2))`, in.ID, keep); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `delete from route_statuses where route_id = $1 and not (id::text = any($2))`, in.ID, keep); err != nil {
			return err
		}
		// Үнэ өөрчлөгдсөн бол төлөгдөөгүй ачааны үнийг дахин бодно.
		route, err := a.getRoute(r.Context(), tx, in.ID)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `update parcels set
			chargeable_kg = round(greatest(weight_kg, coalesce(length_cm*width_cm*height_cm/$2, 0))::numeric, 3),
			price = case when greatest(weight_kg, coalesce(length_cm*width_cm*height_cm/$2, 0)) > 0
				then round(greatest($3, round(greatest(weight_kg, coalesce(length_cm*width_cm*height_cm/$2, 0))::numeric, 3) * $4)) else 0 end
			where route_id = $1 and not paid`, in.ID, route.VolumetricDivisor, route.MinFee, route.PricePerKg); err != nil {
			return err
		}
		in = *route
		a.audit(r.Context(), tx, ac, map[bool]string{true: "route.update", false: "route.create"}[r.PathValue("id") != ""], "route", in.Name, nil)
		return nil
	})
	if err != nil {
		return err
	}
	return ok(w, in)
}

func (a *App) deleteRoute(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	var n int
	if err := a.db.QueryRow(r.Context(), `select count(*) from parcels where route_id = $1`, id).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return errf(http.StatusConflict, "Энэ чиглэлд ачаа байгаа тул устгах боломжгүй. Идэвхгүй болгоно уу.")
	}
	if _, err := a.db.Exec(r.Context(), `delete from routes where id = $1`, id); err != nil {
		return errf(http.StatusConflict, "Захиалгад ашиглагдаж байгаа тул устгах боломжгүй. Идэвхгүй болгоно уу.")
	}
	a.audit(r.Context(), a.db, actorOf(r), "route.delete", "route", id, nil)
	return noContent(w)
}

// ---------- Салбар ----------

func (a *App) listBranches(w http.ResponseWriter, r *http.Request) error {
	rows, _ := a.db.Query(r.Context(), `select `+branchCols+` from branches order by created_at`)
	bs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Branch])
	if err != nil {
		return err
	}
	return ok(w, bs)
}

func (a *App) saveBranch(w http.ResponseWriter, r *http.Request) error {
	var b Branch
	if err := readJSON(r, &b); err != nil {
		return err
	}
	b.ID = r.PathValue("id")
	if strings.TrimSpace(b.Name) == "" {
		return errf(http.StatusBadRequest, "Нэр оруулна уу")
	}
	action := "branch.update"
	if b.ID == "" {
		action = "branch.create"
		if err := a.db.QueryRow(r.Context(), `insert into branches (name, address, phone, hours, active) values ($1,$2,$3,$4,$5) returning id::text`,
			b.Name, b.Address, b.Phone, b.Hours, b.Active).Scan(&b.ID); err != nil {
			return err
		}
	} else if tag, err := a.db.Exec(r.Context(), `update branches set name=$2, address=$3, phone=$4, hours=$5, active=$6 where id=$1`,
		b.ID, b.Name, b.Address, b.Phone, b.Hours, b.Active); err != nil {
		return err
	} else if tag.RowsAffected() == 0 {
		return errNotFound
	}
	a.audit(r.Context(), a.db, actorOf(r), action, "branch", b.Name, nil)
	return ok(w, b)
}

func (a *App) deleteBranch(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	var n int
	_ = a.db.QueryRow(r.Context(), `select (select count(*) from parcels where branch_id = $1) + (select count(*) from profiles where branch_id = $1)`, id).Scan(&n)
	if n > 0 {
		return errf(http.StatusConflict, "Энэ салбарт ачаа эсвэл хэрэглэгч бүртгэлтэй тул устгах боломжгүй. Хаалттай болгоно уу.")
	}
	if _, err := a.db.Exec(r.Context(), `delete from branches where id = $1`, id); err != nil {
		return err
	}
	a.audit(r.Context(), a.db, actorOf(r), "branch.delete", "branch", id, nil)
	return noContent(w)
}

// ---------- Хэрэглэгч ----------

func (a *App) getProfile(ctx context.Context, id string) (*Profile, error) {
	rows, _ := a.db.Query(ctx, `select `+profileCols+` from profiles where id = $1`, id)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile])
	return &p, err
}

func (a *App) findOrCreateCustomer(ctx context.Context, q querier, phone string) (*Profile, error) {
	rows, _ := q.Query(ctx, `insert into profiles (phone, role, customer_code, branch_id)
		values ($1, 'customer', 'NZ' || nextval('customer_code_seq'), (select id from branches where active order by created_at limit 1))
		on conflict (phone) do update set phone = excluded.phone
		returning `+profileCols, phone)
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile])
	return &p, err
}

func (a *App) listProfiles(w http.ResponseWriter, r *http.Request) error {
	role, q := r.URL.Query().Get("role"), strings.TrimSpace(r.URL.Query().Get("q"))
	where, args := []string{"true"}, []any{}
	switch role {
	case "staff":
		where = append(where, "role <> 'customer'")
	case "customer", "branch_staff", "admin":
		args = append(args, role)
		where = append(where, "role = $1::user_role")
	}
	if q != "" {
		args = append(args, "%"+q+"%")
		where = append(where, "(phone ilike $"+itoa(len(args))+" or name ilike $"+itoa(len(args))+" or customer_code ilike $"+itoa(len(args))+")")
	}
	rows, _ := a.db.Query(r.Context(), `select `+profileCols+` from profiles where `+strings.Join(where, " and ")+` order by created_at desc limit 2000`, args...)
	ps, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Profile])
	if err != nil {
		return err
	}
	return ok(w, ps)
}

func (a *App) saveProfile(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Phone    string  `json:"phone"`
		Name     string  `json:"name"`
		Role     string  `json:"role"`
		BranchID *string `json:"branch_id"`
		Active   bool    `json:"active"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	p := Profile{ID: r.PathValue("id"), Phone: in.Phone, Name: strings.TrimSpace(in.Name), Role: in.Role, BranchID: in.BranchID, Active: in.Active}
	if p.BranchID != nil && *p.BranchID == "" {
		p.BranchID = nil
	}
	p.Phone = normPhone(p.Phone)
	if len(p.Phone) != 8 {
		return errf(http.StatusBadRequest, "Утасны дугаар 8 оронтой байна")
	}
	ac := actorOf(r)
	if p.Role == "" {
		p.Role = "customer"
	}
	// Салбарын ажилтан зөвхөн харилцагч нэмж/засна.
	if ac.Role != "admin" {
		if p.Role != "customer" {
			return errForbidden
		}
		if p.ID != "" {
			var cur string
			if err := a.db.QueryRow(r.Context(), `select role::text from profiles where id = $1`, p.ID).Scan(&cur); err != nil || cur != "customer" {
				return errForbidden
			}
		}
	}
	if p.ID == ac.ID && (p.Role != "admin" || !p.Active) && ac.Role == "admin" {
		return errf(http.StatusBadRequest, "Өөрийн админ эрхийг хасах боломжгүй")
	}
	var exists int
	_ = a.db.QueryRow(r.Context(), `select count(*) from profiles where phone = $1 and id::text <> $2`, p.Phone, p.ID).Scan(&exists)
	if exists > 0 {
		return errf(http.StatusConflict, "Энэ дугаар бүртгэлтэй байна")
	}
	action := "profile.update"
	var rows pgx.Rows
	if p.ID == "" {
		action = "profile.create"
		rows, _ = a.db.Query(r.Context(), `insert into profiles (phone, name, role, branch_id, active, customer_code)
			values ($1, $2, $3::user_role, $4, $5, case when $3 = 'customer' then 'NZ' || nextval('customer_code_seq') end)
			returning `+profileCols, p.Phone, p.Name, p.Role, p.BranchID, p.Active)
	} else {
		rows, _ = a.db.Query(r.Context(), `update profiles set phone=$2, name=$3, role=$4::user_role, branch_id=$5, active=$6,
			customer_code = coalesce(customer_code, case when $4 = 'customer' then 'NZ' || nextval('customer_code_seq') end)
			where id=$1 returning `+profileCols, p.ID, p.Phone, p.Name, p.Role, p.BranchID, p.Active)
	}
	out, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile])
	if err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, action, "profile", out.Phone, map[string]any{"role": out.Role, "active": out.Active})
	return ok(w, out)
}

// ---------- Тохиргоо ----------

func (a *App) loadSettings(ctx context.Context) (*Settings, error) {
	s := &Settings{FxRates: map[string]float64{}, Ops: OpsSettings{StorageFreeDays: 14, StorageFeePerDay: 500, DeliveryFee: 5000, ReferralBonus: 2000}}
	rows, err := a.db.Query(ctx, `select key, value from settings`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var v []byte
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		switch k {
		case "fx_rates":
			_ = json.Unmarshal(v, &s.FxRates)
		case "order_service_fee_pct":
			_ = json.Unmarshal(v, &s.OrderServiceFeePct)
		case "company":
			_ = json.Unmarshal(v, &s.Company)
		case "ops":
			_ = json.Unmarshal(v, &s.Ops)
		}
	}
	return s, rows.Err()
}

func (a *App) getSettings(w http.ResponseWriter, r *http.Request) error {
	s, err := a.loadSettings(r.Context())
	if err != nil {
		return err
	}
	return ok(w, s)
}

func (a *App) saveSettings(w http.ResponseWriter, r *http.Request) error {
	var s Settings
	if err := readJSON(r, &s); err != nil {
		return err
	}
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		for k, v := range map[string]any{"fx_rates": s.FxRates, "order_service_fee_pct": s.OrderServiceFeePct, "company": s.Company, "ops": s.Ops} {
			b, _ := json.Marshal(v)
			if _, err := tx.Exec(r.Context(), `insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, k, string(b)); err != nil {
				return err
			}
		}
		a.audit(r.Context(), tx, actorOf(r), "settings.update", "settings", "", nil)
		return nil
	})
	if err != nil {
		return err
	}
	return ok(w, s)
}
