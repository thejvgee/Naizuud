package app

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type App struct {
	cfg     Config
	db      *pgxpool.Pool
	sms     SMSSender
	push    PushSender
	qpay    QPayClient
	ebarimt Ebarimt
	limiter *rateLimiter
	fcm     *fcmClient
}

func New(ctx context.Context, cfg Config) (*App, error) {
	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL тохируулаагүй байна")
	}
	if len(cfg.JWTSecret) < 32 {
		return nil, fmt.Errorf("JWT_SECRET хамгийн багадаа 32 тэмдэгт байх ёстой")
	}
	pcfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		return nil, fmt.Errorf("DATABASE_URL буруу: %w", err)
	}
	// Supabase-ийн transaction pooler (6543 порт) prepared statement дэмждэггүй.
	pcfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	db, err := pgxpool.NewWithConfig(ctx, pcfg)
	if err != nil {
		return nil, err
	}
	if err := db.Ping(ctx); err != nil {
		return nil, fmt.Errorf("өгөгдлийн сантай холбогдсонгүй: %w", err)
	}
	if cfg.VAPIDPublic == "" || cfg.VAPIDPrivate == "" {
		if pub, priv, err := loadOrCreateVAPID(ctx, db); err != nil {
			slog.Warn("Web push түлхүүр бэлтгэж чадсангүй — хөтчийн мэдэгдэл унтраастай", "err", err)
		} else {
			cfg.VAPIDPublic, cfg.VAPIDPrivate = pub, priv
		}
	}
	a := &App{cfg: cfg, db: db, sms: newSMS(cfg), push: newPush(cfg), qpay: newQPay(cfg), ebarimt: newEbarimt(cfg), limiter: newRateLimiter()}
	if a.fcm, err = newFCM(cfg.FCMServiceAccount); err != nil {
		slog.Error("FCM тохиргоо", "err", err)
	} else if a.fcm != nil {
		slog.Info("FCM push идэвхтэй", "project", a.fcm.projectID)
	}
	if err := a.bootstrap(ctx); err != nil {
		return nil, err
	}
	return a, nil
}

func (a *App) Close() { a.db.Close() }

// bootstrap нь өгөгдлийн сан бэлэн эсэхийг шалгаж, нууц үгтэй админ байхгүй бол анхны нэвтрэлтийн зааврыг логт бичнэ.
func (a *App) bootstrap(ctx context.Context) error {
	var n int
	if err := a.db.QueryRow(ctx, `select count(*) from profiles where role = 'admin' and password_hash is not null and not must_change_password`).Scan(&n); err != nil {
		return fmt.Errorf("profiles хүснэгт эсвэл 0004 migration олдсонгүй — migration ажиллуулсан уу? %w", err)
	}
	if n == 0 {
		slog.Warn("Нууц үгтэй админ алга. /admin/login хуудсаар admin / " + map[bool]string{true: "(BOOTSTRAP_ADMIN_PASSWORD)", false: "admin"}[a.cfg.BootstrapPassword != ""] +
			" гэж нэвтэрч шинэ нууц үг тохируулна уу.")
	}
	return nil
}

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()
	admin := a.auth("admin")
	staff := a.auth("admin", "branch_staff")
	any := a.auth()

	mux.HandleFunc("GET /health", a.wrap(func(w http.ResponseWriter, r *http.Request) error {
		return ok(w, map[string]string{"status": "ok"})
	}))
	mux.HandleFunc("GET /health/db", a.wrap(func(w http.ResponseWriter, r *http.Request) error {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		if err := a.db.Ping(ctx); err != nil {
			a.alert("Өгөгдлийн сантай холбогдож чадахгүй байна: " + err.Error())
			return errf(http.StatusServiceUnavailable, "db down")
		}
		st := a.db.Stat()
		return ok(w, map[string]int32{"conns": st.TotalConns(), "idle": st.IdleConns()})
	}))

	// Нэвтрэлт: харилцагч (утас + OTP), ажилтан (нэвтрэх нэр + нууц үг + 2FA)
	mux.HandleFunc("POST /auth/otp", a.wrap(a.requestOTP))
	mux.HandleFunc("POST /auth/verify", a.wrap(a.verifyOTP))
	mux.HandleFunc("POST /auth/staff/login", a.wrap(a.staffLogin))
	mux.HandleFunc("POST /auth/staff/password", a.wrap(a.staffPassword))
	mux.HandleFunc("GET /me", any(a.me))
	mux.HandleFunc("POST /me/totp/setup", staff(a.totpSetup))
	mux.HandleFunc("POST /me/totp/enable", staff(a.totpEnable))
	mux.HandleFunc("POST /me/totp/disable", staff(a.totpDisable))

	// Админ
	mux.HandleFunc("GET /admin/dashboard", staff(a.dashboard))

	mux.HandleFunc("GET /admin/parcels", staff(a.listParcels))
	mux.HandleFunc("GET /admin/parcel-by-code/{code}", staff(a.parcelByCode))
	mux.HandleFunc("POST /admin/parcels/import", staff(a.importParcels))
	mux.HandleFunc("POST /admin/parcels/bulk-status", staff(a.bulkStatus))
	mux.HandleFunc("PATCH /admin/parcels/{id}", staff(a.updateParcel))
	mux.HandleFunc("DELETE /admin/parcels/{id}", admin(a.deleteParcel))
	mux.HandleFunc("GET /admin/parcels/{id}/events", staff(a.parcelEvents))

	mux.HandleFunc("GET /admin/routes", staff(a.listRoutes))
	mux.HandleFunc("POST /admin/routes", admin(a.saveRoute))
	mux.HandleFunc("PUT /admin/routes/{id}", admin(a.saveRoute))
	mux.HandleFunc("DELETE /admin/routes/{id}", admin(a.deleteRoute))

	mux.HandleFunc("GET /admin/branches", staff(a.listBranches))
	mux.HandleFunc("POST /admin/branches", admin(a.saveBranch))
	mux.HandleFunc("PUT /admin/branches/{id}", admin(a.saveBranch))
	mux.HandleFunc("DELETE /admin/branches/{id}", admin(a.deleteBranch))

	mux.HandleFunc("GET /admin/profiles", staff(a.listProfiles))
	mux.HandleFunc("POST /admin/profiles", staff(a.saveProfile))
	mux.HandleFunc("PUT /admin/profiles/{id}", staff(a.saveProfile))

	mux.HandleFunc("GET /admin/orders", admin(a.listOrders))
	mux.HandleFunc("PATCH /admin/orders/{id}", admin(a.updateOrder))
	mux.HandleFunc("POST /admin/orders/{id}/parcel", admin(a.orderToParcel))

	mux.HandleFunc("GET /admin/payments", staff(a.listPayments))
	mux.HandleFunc("POST /admin/payments", staff(a.createPayment))
	mux.HandleFunc("POST /admin/payments/qpay-invoice", staff(a.adminQPayInvoice))

	mux.HandleFunc("GET /admin/notifications", admin(a.listNotifications))
	mux.HandleFunc("POST /admin/notifications", admin(a.sendNotification))

	mux.HandleFunc("POST /admin/payments/{id}/ebarimt", staff(a.retryEbarimt))
	mux.HandleFunc("POST /admin/payments/wallet", staff(a.adminPayWallet))

	// Ачилт
	mux.HandleFunc("GET /admin/shipments", staff(a.listShipments))
	mux.HandleFunc("POST /admin/shipments", staff(a.saveShipment))
	mux.HandleFunc("GET /admin/shipments/{id}", staff(a.getShipment))
	mux.HandleFunc("PUT /admin/shipments/{id}", staff(a.saveShipment))
	mux.HandleFunc("POST /admin/shipments/{id}/parcels", staff(a.shipmentParcels))
	mux.HandleFunc("POST /admin/shipments/{id}/bills", admin(a.addPartnerBill))
	mux.HandleFunc("DELETE /admin/shipments/{id}/bills/{bill}", admin(a.deletePartnerBill))
	mux.HandleFunc("GET /admin/reports/shipments", admin(a.shipmentReport))

	// Тавиур, зураг, ачаа авах QR
	mux.HandleFunc("GET /admin/shelf-suggest", staff(a.shelfSuggest))
	mux.HandleFunc("GET /admin/parcels/{id}/photos", staff(a.adminPhotos))
	mux.HandleFunc("POST /admin/parcels/{id}/photos", staff(a.adminUploadPhoto))
	mux.HandleFunc("DELETE /admin/parcels/{id}/photos/{photo}", staff(a.adminDeletePhoto))
	mux.HandleFunc("POST /admin/pickup/resolve", staff(a.resolvePickup))

	// Түрийвч, хүргэлт, гомдол, түнш
	mux.HandleFunc("GET /admin/customers/{id}/wallet", staff(a.adminWallet))
	mux.HandleFunc("POST /admin/customers/{id}/wallet", admin(a.adminWalletAdjust))
	mux.HandleFunc("GET /admin/deliveries", staff(a.listDeliveries))
	mux.HandleFunc("PATCH /admin/deliveries/{id}", staff(a.updateDelivery))
	mux.HandleFunc("GET /admin/claims", staff(a.listClaims))
	mux.HandleFunc("PATCH /admin/claims/{id}", admin(a.updateClaim))
	mux.HandleFunc("GET /admin/partners", admin(a.listPartners))
	mux.HandleFunc("POST /admin/partners", admin(a.savePartner))
	mux.HandleFunc("PUT /admin/partners/{id}", admin(a.savePartner))

	// Касс, хөнгөлөлт, зардал, нэгтгэх
	mux.HandleFunc("POST /admin/promo-check", staff(a.adminPromoCheck))
	mux.HandleFunc("GET /admin/cash/current", staff(a.cashCurrent))
	mux.HandleFunc("POST /admin/cash/close", staff(a.cashClose))
	mux.HandleFunc("GET /admin/cash/closings", staff(a.cashClosings))
	mux.HandleFunc("GET /admin/promos", admin(a.listPromos))
	mux.HandleFunc("POST /admin/promos", admin(a.savePromo))
	mux.HandleFunc("PUT /admin/promos/{code}", admin(a.savePromo))
	mux.HandleFunc("GET /admin/expenses", admin(a.listExpenses))
	mux.HandleFunc("POST /admin/expenses", admin(a.createExpense))
	mux.HandleFunc("DELETE /admin/expenses/{id}", admin(a.deleteExpense))
	mux.HandleFunc("GET /admin/reports/pnl", admin(a.pnlReport))
	mux.HandleFunc("GET /admin/consolidations", staff(a.listConsolidations))
	mux.HandleFunc("POST /admin/consolidations/{id}/complete", staff(a.completeConsolidation))
	mux.HandleFunc("POST /admin/consolidations/{id}/cancel", staff(a.cancelConsolidation))

	mux.HandleFunc("GET /admin/audit", admin(a.listAudit))
	mux.HandleFunc("GET /admin/settings", staff(a.getSettings))
	mux.HandleFunc("PUT /admin/settings", admin(a.saveSettings))

	// Нийтийн (нэвтрэлтгүй)
	mux.HandleFunc("GET /public/routes", a.wrap(a.publicRoutes))
	mux.HandleFunc("GET /public/branches", a.wrap(a.publicBranches))
	mux.HandleFunc("GET /public/company", a.wrap(a.publicCompany))
	mux.HandleFunc("GET /public/ops", a.wrap(a.publicOps))
	mux.HandleFunc("GET /public/legal", a.wrap(a.publicLegal))
	mux.HandleFunc("GET /public/webpush-key", a.wrap(a.publicWebPushKey))

	// Харилцагч (нэвтэрсэн)
	mux.HandleFunc("GET /my/routes", any(a.myRoutes))
	mux.HandleFunc("GET /my/parcels", any(a.myParcels))
	mux.HandleFunc("POST /my/parcels", any(a.myRegisterParcel))
	mux.HandleFunc("DELETE /my/parcels/{id}", any(a.myDeleteParcel))
	mux.HandleFunc("GET /my/parcels/{id}/events", any(a.myParcelEvents))
	mux.HandleFunc("GET /my/track/{code}", any(a.myTrack))
	mux.HandleFunc("PUT /my/profile", any(a.myProfile))
	mux.HandleFunc("POST /my/pay", any(a.myPay))
	mux.HandleFunc("GET /my/payments/{id}", any(a.myPaymentStatus))
	mux.HandleFunc("POST /my/push-token", any(a.myPushToken))
	mux.HandleFunc("POST /dev/qpay/{id}/pay", any(a.devQPayPay))
	mux.HandleFunc("GET /my/payments", any(a.myPayments))
	mux.HandleFunc("POST /my/pay-wallet", any(a.myPayWallet))
	mux.HandleFunc("GET /my/wallet", any(a.myWallet))
	mux.HandleFunc("GET /my/parcels/{id}/photos", any(a.myPhotos))
	mux.HandleFunc("GET /my/pickup-token", any(a.myPickupToken))
	mux.HandleFunc("GET /my/deliveries", any(a.myDeliveries))
	mux.HandleFunc("POST /my/deliveries", any(a.myRequestDelivery))
	mux.HandleFunc("POST /my/deliveries/{id}/cancel", any(a.myCancelDelivery))
	mux.HandleFunc("GET /my/claims", any(a.myClaims))
	mux.HandleFunc("POST /my/claims", any(a.myCreateClaim))
	mux.HandleFunc("GET /my/inbox", any(a.myInbox))
	mux.HandleFunc("POST /my/inbox/read", any(a.myInboxRead))
	mux.HandleFunc("POST /my/promo-check", any(a.myPromoCheck))
	mux.HandleFunc("PUT /my/parcels/{id}/insurance", any(a.myInsurance))
	mux.HandleFunc("GET /my/consolidations", any(a.myConsolidations))
	mux.HandleFunc("POST /my/consolidations", any(a.myRequestConsolidation))
	mux.HandleFunc("POST /my/consolidations/{id}/cancel", any(a.myCancelConsolidation))
	mux.HandleFunc("POST /my/messenger-code", any(a.myMessengerCode))
	mux.HandleFunc("DELETE /my/messenger", any(a.myMessengerUnlink))

	// Зураг (гарын үсэгтэй URL)
	mux.HandleFunc("GET /photos/{id}", a.wrap(a.servePhoto))

	// Хятадын түнш (X-Api-Key)
	mux.HandleFunc("POST /partner/v1/parcels", a.partnerAuth(a.partnerImport))
	mux.HandleFunc("GET /partner/v1/parcels", a.partnerAuth(a.partnerParcels))
	mux.HandleFunc("POST /partner/v1/parcels/{code}/photo", a.partnerAuth(a.partnerPhoto))

	// Facebook Messenger
	mux.HandleFunc("GET /webhooks/messenger", a.wrap(a.messengerVerify))
	mux.HandleFunc("POST /webhooks/messenger", a.wrap(a.messengerWebhook))

	// QPay webhook
	mux.HandleFunc("GET /qpay/callback", a.wrap(a.qpayCallback))
	mux.HandleFunc("POST /qpay/callback", a.wrap(a.qpayCallback))

	return a.middleware(mux)
}

// audit нь бичих үйлдлийг тэмдэглэнэ. Алдаа гарвал хүсэлтийг зогсоохгүй, лог руу бичнэ.
func (a *App) audit(ctx context.Context, q querier, ac actor, action, entity, entityID string, data any) {
	b, _ := json.Marshal(data)
	if data == nil {
		b = []byte("{}")
	}
	var actorID *string
	if ac.ID != "" {
		actorID = &ac.ID
	}
	if _, err := q.Exec(ctx, `insert into audit_logs (actor_id, action, entity, entity_id, data) values ($1, $2, $3, nullif($4, ''), $5)`,
		actorID, action, entity, entityID, string(b)); err != nil {
		slog.Error("audit", "err", err)
	}
}

// querier нь pool эсвэл transaction.
type querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconnCommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func (a *App) tx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, a.db, fn)
}
