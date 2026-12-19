package app

import (
	"encoding/json"
	"time"
)

// JSON талбарууд web/src/lib/types.ts-тэй яг таарна.
// Талбарын дараалал SELECT-ийн баганын дараалалтай таарах ёстой (pgx.RowToStructByPos).

type Branch struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Address string `json:"address"`
	Phone   string `json:"phone"`
	Hours   string `json:"hours"`
	Active  bool   `json:"active"`
}

const branchCols = `id::text, name, address, phone, hours, active`

type RouteStatus struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Sort        int    `json:"sort"`
	IsArrived   bool   `json:"is_arrived"`
	IsFinal     bool   `json:"is_final"`
	Notify      bool   `json:"notify"`
}

const statusCols = `id::text, name, description, sort, is_arrived, is_final, notify`

type Route struct {
	ID                string        `json:"id"`
	Name              string        `json:"name"`
	Country           string        `json:"country"`
	Transport         string        `json:"transport"`
	WarehouseAddress  string        `json:"warehouse_address"`
	PricePerKg        float64       `json:"price_per_kg"`
	MinFee            float64       `json:"min_fee"`
	VolumetricDivisor int           `json:"volumetric_divisor"`
	EtaDaysMin        int           `json:"eta_days_min"`
	EtaDaysMax        int           `json:"eta_days_max"`
	Currency          string        `json:"currency"`
	Active            bool          `json:"active"`
	Sort              int           `json:"sort"`
	Statuses          []RouteStatus `json:"statuses" db:"-"`
}

const routeCols = `id::text, name, country, transport, warehouse_address, price_per_kg::float8, min_fee::float8,
	volumetric_divisor, eta_days_min, eta_days_max, currency, active, sort`

type Profile struct {
	ID           string    `json:"id"`
	Phone        string    `json:"phone"`
	Name         string    `json:"name"`
	Role         string    `json:"role"`
	CustomerCode *string   `json:"customer_code"`
	BranchID     *string   `json:"branch_id"`
	Active       bool      `json:"active"`
	CreatedAt    time.Time `json:"created_at"`
	Balance      float64   `json:"balance"`
	Username     *string   `json:"username"`
	DiscountPct  float64   `json:"discount_pct"`
	TOTPEnabled  bool      `json:"totp_enabled"`
	MustChange   bool      `json:"must_change_password"`
	HasPassword  bool      `json:"has_password"`
	Messenger    bool      `json:"messenger_linked"`
}

const profileCols = `id::text, coalesce(phone, ''), name, role::text, customer_code, branch_id::text, active, created_at, balance::float8,
	username, discount_pct::float8, totp_enabled, must_change_password, password_hash is not null, messenger_psid is not null`

type Parcel struct {
	ID           string     `json:"id"`
	TrackCode    string     `json:"track_code"`
	CustomerID   *string    `json:"customer_id"`
	RouteID      string     `json:"route_id"`
	BranchID     *string    `json:"branch_id"`
	StatusID     string     `json:"status_id"`
	OrderID      *string    `json:"order_id"`
	WeightKg     float64    `json:"weight_kg"`
	LengthCm     *float64   `json:"length_cm"`
	WidthCm      *float64   `json:"width_cm"`
	HeightCm     *float64   `json:"height_cm"`
	ChargeableKg float64    `json:"chargeable_kg"`
	Price        float64    `json:"price"`
	Paid         bool       `json:"paid"`
	Note         string     `json:"note"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	ShipmentID   *string    `json:"shipment_id"`
	Shelf        string     `json:"shelf"`
	ArrivedAt    *time.Time `json:"arrived_at"`
	StoragePaid  float64    `json:"storage_paid"`
	BasePrice    float64    `json:"base_price"`
	Declared     float64    `json:"declared_value"`
	Insured      bool       `json:"insured"`
	InsuranceFee float64    `json:"insurance_fee"`
	MergedInto   *string    `json:"merged_into"`
	ExtraFee     float64    `json:"extra_fee"`
	// Тооцоолсон (өгөгдлийн санд хадгалагдахгүй)
	StorageFee   float64 `json:"storage_fee" db:"-"`
	ShipmentCode *string `json:"shipment_code" db:"-"`
	ShipmentETA  *string `json:"shipment_eta" db:"-"`
}

const parcelCols = `id::text, track_code, customer_id::text, route_id::text, branch_id::text, status_id::text, order_id::text,
	weight_kg::float8, length_cm::float8, width_cm::float8, height_cm::float8, chargeable_kg::float8, price::float8,
	paid, note, created_at, updated_at, shipment_id::text, shelf, arrived_at, storage_paid::float8,
	base_price::float8, declared_value::float8, insured, insurance_fee::float8, merged_into::text, extra_fee::float8`

type ParcelEvent struct {
	ID        int64     `json:"id"`
	ParcelID  string    `json:"parcel_id"`
	StatusID  string    `json:"status_id"`
	ActorID   *string   `json:"actor_id"`
	Note      string    `json:"note"`
	CreatedAt time.Time `json:"created_at"`
}

type OrderItem struct {
	URL     string `json:"url"`
	Qty     int    `json:"qty"`
	Options string `json:"options"`
	Note    string `json:"note,omitempty"`
}

type Order struct {
	ID            string      `json:"id"`
	CustomerID    string      `json:"customer_id"`
	RouteID       string      `json:"route_id"`
	Items         []OrderItem `json:"items"`
	Status        string      `json:"status"`
	ItemTotal     *float64    `json:"item_total"`
	Currency      string      `json:"currency"`
	FxRate        *float64    `json:"fx_rate"`
	ServiceFeePct float64     `json:"service_fee_pct"`
	LocalShipping float64     `json:"local_shipping"`
	TotalMNT      *float64    `json:"total_mnt"`
	AdminNote     string      `json:"admin_note"`
	CreatedAt     time.Time   `json:"created_at"`
	UpdatedAt     time.Time   `json:"updated_at"`
}

const orderCols = `id::text, customer_id::text, route_id::text, items, status::text, item_total::float8, currency, fx_rate::float8,
	service_fee_pct::float8, local_shipping::float8, total_mnt::float8, admin_note, created_at, updated_at`

type Payment struct {
	ID            string     `json:"id"`
	CustomerID    string     `json:"customer_id"`
	Amount        float64    `json:"amount"`
	Method        string     `json:"method"`
	Status        string     `json:"status"`
	QPayInvoiceID *string    `json:"qpay_invoice_id"`
	ParcelIDs     []string   `json:"parcel_ids"`
	OrderID       *string    `json:"order_id"`
	CreatedAt     time.Time  `json:"created_at"`
	PaidAt        *time.Time `json:"paid_at"`
	EbarimtStatus string     `json:"ebarimt_status"`
	EbarimtID     *string    `json:"ebarimt_id"`
	EbarimtLotto  *string    `json:"ebarimt_lottery"`
	EbarimtQR     *string    `json:"ebarimt_qr"`
	EbarimtError  *string    `json:"ebarimt_error"`
	Discount      float64    `json:"discount"`
	PromoCode     *string    `json:"promo_code"`
	CreatedBy     *string    `json:"created_by"`
}

const paymentCols = `id::text, customer_id::text, amount::float8, method::text, status::text, qpay_invoice_id,
	parcel_ids::text[], order_id::text, created_at, paid_at, ebarimt_status, ebarimt_id, ebarimt_lottery, ebarimt_qr, ebarimt_error,
	discount::float8, promo_code, created_by::text`

type Notification struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	Target    string    `json:"target"`
	TargetID  *string   `json:"target_id"`
	SentCount int       `json:"sent_count"`
	CreatedAt time.Time `json:"created_at"`
}

type AuditLog struct {
	ID        int64           `json:"id"`
	ActorID   *string         `json:"actor_id"`
	Action    string          `json:"action"`
	Entity    string          `json:"entity"`
	EntityID  *string         `json:"entity_id"`
	Data      json.RawMessage `json:"data"`
	CreatedAt time.Time       `json:"created_at"`
}

type Settings struct {
	FxRates            map[string]float64 `json:"fx_rates"`
	OrderServiceFeePct float64            `json:"order_service_fee_pct"`
	Company            struct {
		Name     string `json:"name"`
		Phone    string `json:"phone"`
		Facebook string `json:"facebook"`
	} `json:"company"`
	Ops   OpsSettings `json:"ops"`
	Legal Legal       `json:"legal"`
}

// Legal нь үйлчилгээний нөхцөл, нууцлалын бодлогын текст (хоосон бол вэб анхдагч текстийг харуулна).
type Legal struct {
	Terms   string `json:"terms"`
	Privacy string `json:"privacy"`
}

type OpsSettings struct {
	StorageFreeDays  int     `json:"storage_free_days"`
	StorageFeePerDay float64 `json:"storage_fee_per_day"`
	DeliveryFee      float64 `json:"delivery_fee"`
	ReferralBonus    float64 `json:"referral_bonus"`
	ProvinceFee      float64 `json:"province_fee"`      // орон нутгийн хүргэлтийн анхдагч төлбөр
	InsurancePct     float64 `json:"insurance_pct"`     // мэдүүлсэн үнийн %
	InsuranceMin     float64 `json:"insurance_min"`     // даатгалын доод төлбөр
	ConsolidationFee float64 `json:"consolidation_fee"` // нэгтгэх үйлчилгээний төлбөр
	Prohibited       string  `json:"prohibited_items"`  // хориотой бараа (мөр бүрт нэг)
}

type ParcelInput struct {
	TrackCode     string   `json:"track_code"`
	RouteID       string   `json:"route_id"`
	StatusID      string   `json:"status_id"`
	WeightKg      float64  `json:"weight_kg"`
	LengthCm      *float64 `json:"length_cm"`
	WidthCm       *float64 `json:"width_cm"`
	HeightCm      *float64 `json:"height_cm"`
	CustomerPhone string   `json:"customer_phone"`
	CustomerCode  string   `json:"customer_code"`
	ShipmentCode  string   `json:"shipment_code"`
	Shelf         string   `json:"shelf"`
	Note          string   `json:"note"`
}
