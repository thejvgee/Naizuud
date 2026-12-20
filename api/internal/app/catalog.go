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
		Phone       string   `json:"phone"`
		Name        string   `json:"name"`
		Role        string   `json:"role"`
		BranchID    *string  `json:"branch_id"`
		Active      bool     `json:"active"`
		Username    *string  `json:"username"`
		Password    string   `json:"password"`     // ажилтны нууц үг
		MustChange  bool     `json:"must_change"`  // анх нэвтрэхэд өөрөөр нь солиулах эсэх (заавал биш)
		DiscountPct *float64 `json:"discount_pct"` // VIP хөнгөлөлт % (зөвхөн админ)
		ResetTOTP   bool     `json:"reset_totp"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	p := Profile{ID: r.PathValue("id"), Phone: in.Phone, Name: strings.TrimSpace(in.Name), Role: in.Role, BranchID: in.BranchID, Active: in.Active}
	if p.BranchID != nil && *p.BranchID == "" {
		p.BranchID = nil
	}
	ac := actorOf(r)
	if p.Role == "" {
		p.Role = "customer"
	}
	if !contains([]string{"customer", "branch_staff", "admin"}, p.Role) {
		return errf(http.StatusBadRequest, "Эрх буруу")
	}
	staff := p.Role != "customer"
	p.Phone = normPhone(p.Phone)
	if (!staff || p.Phone != "") && len(p.Phone) != 8 {
		return errf(http.StatusBadRequest, "Утасны дугаар 8 оронтой байна")
	}
	// Салбарын ажилтан зөвхөн харилцагч нэмж/засна.
	if ac.Role != "admin" {
		if staff {
			return errForbidden
		}
		if p.ID != "" {
			var cur string
			if err := a.db.QueryRow(r.Context(), `select role::text from profiles where id = $1`, p.ID).Scan(&cur); err != nil || cur != "customer" {
				return errForbidden
			}
		}
		in.DiscountPct, in.Username, in.Password, in.ResetTOTP = nil, nil, "", false
	}
	if p.ID == ac.ID && (p.Role != "admin" || !p.Active) && ac.Role == "admin" {
		return errf(http.StatusBadRequest, "Өөрийн админ эрхийг хасах боломжгүй")
	}
	var username *string
	if staff {
		if in.Username == nil || strings.TrimSpace(*in.Username) == "" {
			if p.ID == "" {
				return errf(http.StatusBadRequest, "Ажилтны нэвтрэх нэрийг оруулна уу")
			}
		} else {
			u := strings.ToLower(strings.TrimSpace(*in.Username))
			if !usernameRe.MatchString(u) {
				return errf(http.StatusBadRequest, "Нэвтрэх нэр 3–32 тэмдэгт: латин жижиг үсэг, тоо, . _ -")
			}
			username = &u
		}
		if p.ID == "" && in.Password == "" {
			return errf(http.StatusBadRequest, "Ажилтны түр нууц үгийг оруулна уу")
		}
		if in.Password != "" {
			uname := ""
			if username != nil {
				uname = *username
			}
			if err := checkPasswordPolicy(in.Password, uname); err != nil {
				return err
			}
		}
	}
	if in.DiscountPct != nil && (*in.DiscountPct < 0 || *in.DiscountPct > 100) {
		return errf(http.StatusBadRequest, "Хөнгөлөлт 0–100% байна")
	}
	var exists int
	if p.Phone != "" {
		_ = a.db.QueryRow(r.Context(), `select count(*) from profiles where phone = $1 and id::text <> $2`, p.Phone, p.ID).Scan(&exists)
		if exists > 0 {
			return errf(http.StatusConflict, "Энэ дугаар бүртгэлтэй байна")
		}
	}
	if username != nil {
		_ = a.db.QueryRow(r.Context(), `select count(*) from profiles where lower(username) = $1 and id::text <> $2`, *username, p.ID).Scan(&exists)
		if exists > 0 {
			return errf(http.StatusConflict, "Энэ нэвтрэх нэр бүртгэлтэй байна")
		}
	}
	var hash *string
	if staff && in.Password != "" {
		h, err := hashPassword(in.Password)
		if err != nil {
			return err
		}
		hash = &h
	}
	phone := &p.Phone
	if p.Phone == "" {
		phone = nil
	}
	action := "profile.create"
	var out Profile
	err := a.tx(r.Context(), func(tx pgx.Tx) error {
		var rows pgx.Rows
		if p.ID == "" {
			rows, _ = tx.Query(r.Context(), `insert into profiles (phone, name, role, branch_id, active, customer_code, username, password_hash, must_change_password, discount_pct)
				values ($1, $2, $3::user_role, $4, $5, case when $3 = 'customer' then 'NZ' || nextval('customer_code_seq') end,
					$6::text, $7::text, $7::text is not null and $9::boolean, coalesce($8::numeric, 0))
				returning `+profileCols, phone, p.Name, p.Role, p.BranchID, p.Active, username, hash, in.DiscountPct, in.MustChange)
		} else {
			action = "profile.update"
			rows, _ = tx.Query(r.Context(), `update profiles set phone=$2, name=$3, role=$4::user_role, branch_id=$5, active=$6,
				customer_code = coalesce(customer_code, case when $4 = 'customer' then 'NZ' || nextval('customer_code_seq') end),
				username = coalesce($7::text, username),
				password_hash = coalesce($8::text, password_hash),
				must_change_password = case when $8::text is not null then $11::boolean else must_change_password end,
				failed_logins = case when $8::text is not null then 0 else failed_logins end,
				locked_until = case when $8::text is not null then null else locked_until end,
				discount_pct = coalesce($9::numeric, discount_pct),
				totp_enabled = case when $10::boolean then false else totp_enabled end,
				totp_secret = case when $10::boolean then null else totp_secret end
				where id=$1 returning `+profileCols,
				p.ID, phone, p.Name, p.Role, p.BranchID, p.Active, username, hash, in.DiscountPct, in.ResetTOTP, in.MustChange)
		}
		var err error
		if out, err = pgx.CollectOneRow(rows, pgx.RowToStructByPos[Profile]); err != nil {
			return err
		}
		// VIP хөнгөлөлт өөрчлөгдвөл төлөгдөөгүй ачааны үнийг шинэчилнэ.
		if in.DiscountPct != nil && out.Role == "customer" {
			if _, err := tx.Exec(r.Context(), `update parcels set price = case when merged_into is not null or base_price <= 0 then 0
				else round(base_price * (1 - $2::numeric / 100)) + round(insurance_fee) + round(extra_fee) end, updated_at = now()
				where customer_id = $1 and not paid`, out.ID, *in.DiscountPct); err != nil {
				return err
			}
		}
		data := map[string]any{"role": out.Role, "active": out.Active}
		if hash != nil {
			data["password_reset"] = true
		}
		if in.ResetTOTP {
			data["totp_reset"] = true
		}
		if in.DiscountPct != nil {
			data["discount_pct"] = *in.DiscountPct
		}
		label := out.Phone
		if out.Username != nil {
			label = *out.Username
		}
		a.audit(r.Context(), tx, ac, action, "profile", label, data)
		return nil
	})
	if err != nil {
		return err
	}
	return ok(w, out)
}

// ---------- Тохиргоо ----------

func (a *App) loadSettings(ctx context.Context) (*Settings, error) {
	s := &Settings{FxRates: map[string]float64{}, Ops: OpsSettings{StorageFreeDays: 14, StorageFeePerDay: 500, DeliveryFee: 5000, ReferralBonus: 2000,
		ProvinceFee: 10000, InsurancePct: 2, InsuranceMin: 2000, ConsolidationFee: 3000,
		Prohibited: "Шатамхай, тэсрэх бодис\nЗэвсэг, сум\nМансууруулах бодис\nЛити батарей (тусдаа)\nШингэн (1 литрээс дээш)\nХүнсний түүхий эд\nХуурамч брэнд"}}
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
		case "legal":
			_ = json.Unmarshal(v, &s.Legal)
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
		for k, v := range map[string]any{"fx_rates": s.FxRates, "order_service_fee_pct": s.OrderServiceFeePct, "company": s.Company, "ops": s.Ops, "legal": s.Legal} {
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
