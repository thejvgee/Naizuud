export type Role = "customer" | "branch_staff" | "admin";

export interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
  hours: string;
  active: boolean;
}

export interface RouteStatus {
  id: string;
  name: string;
  description: string;
  sort: number;
  is_arrived: boolean; // салбарт ирсэн, олгоход бэлэн
  is_final: boolean; // олгосон
  notify: boolean;
}

export type Transport = "auto" | "air" | "sea" | "rail";

export interface Route {
  id: string;
  name: string;
  country: string;
  transport: Transport;
  warehouse_address: string;
  price_per_kg: number;
  min_fee: number;
  volumetric_divisor: number;
  eta_days_min: number;
  eta_days_max: number;
  currency: string;
  active: boolean;
  sort: number;
  statuses: RouteStatus[];
}

export interface Profile {
  id: string;
  phone: string;
  name: string;
  role: Role;
  customer_code: string | null;
  branch_id: string | null;
  active: boolean;
  created_at: string;
  balance?: number;
  username?: string | null;
  discount_pct?: number;
  totp_enabled?: boolean;
  must_change_password?: boolean;
  has_password?: boolean;
  messenger_linked?: boolean;
  /** Зөвхөн хадгалах үед: нууц үг, анх нэвтрэхэд солиулах эсэх, 2FA цэвэрлэх */
  password?: string;
  must_change?: boolean;
  reset_totp?: boolean;
}

export interface Parcel {
  id: string;
  track_code: string;
  customer_id: string | null;
  route_id: string;
  branch_id: string | null;
  status_id: string;
  order_id: string | null;
  weight_kg: number;
  length_cm: number | null;
  width_cm: number | null;
  height_cm: number | null;
  chargeable_kg: number;
  price: number;
  paid: boolean;
  note: string;
  created_at: string;
  updated_at: string;
  shipment_id?: string | null;
  shelf?: string;
  arrived_at?: string | null;
  storage_paid?: number;
  storage_fee?: number; // одоо төлөх хадгалалтын төлбөр
  shipment_code?: string | null;
  shipment_eta?: string | null;
  base_price?: number; // тээврийн үнэ (VIP хөнгөлөлтөөс өмнө)
  declared_value?: number;
  insured?: boolean;
  insurance_fee?: number;
  merged_into?: string | null;
  extra_fee?: number; // нэгтгэх гэх мэт нэмэлт төлбөр
}

export interface ParcelEvent {
  id: number;
  parcel_id: string;
  status_id: string;
  actor_id: string | null;
  note: string;
  created_at: string;
}

export type OrderStatus = "requested" | "quoted" | "paid" | "purchased" | "shipped" | "cancelled";

export interface OrderItem {
  url: string;
  qty: number;
  options: string;
  note?: string;
}

export interface Order {
  id: string;
  customer_id: string;
  route_id: string;
  items: OrderItem[];
  status: OrderStatus;
  item_total: number | null;
  currency: string;
  fx_rate: number | null;
  service_fee_pct: number;
  local_shipping: number;
  total_mnt: number | null;
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export type PaymentMethod = "qpay" | "cash" | "transfer" | "wallet";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface Payment {
  id: string;
  customer_id: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  qpay_invoice_id: string | null;
  parcel_ids: string[];
  order_id: string | null;
  created_at: string;
  paid_at: string | null;
  ebarimt_status?: "" | "skipped" | "pending" | "issued" | "failed";
  ebarimt_id?: string | null;
  ebarimt_lottery?: string | null;
  ebarimt_qr?: string | null;
  ebarimt_error?: string | null;
  discount?: number;
  promo_code?: string | null;
  created_by?: string | null;
}

export interface Notification {
  id: string;
  title: string;
  body: string;
  target: "all" | "customer" | "branch" | "route";
  target_id: string | null;
  sent_count: number;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  data: Record<string, unknown>;
  created_at: string;
}

export interface Settings {
  fx_rates: Record<string, number>;
  order_service_fee_pct: number;
  company: { name: string; phone: string; facebook: string };
  ops?: OpsSettings;
  legal?: Legal;
}

export interface Legal { terms: string; privacy: string }

export interface OpsSettings {
  storage_free_days: number;
  storage_fee_per_day: number;
  delivery_fee: number;
  referral_bonus: number;
  province_fee?: number;
  insurance_pct?: number;
  insurance_min?: number;
  consolidation_fee?: number;
  prohibited_items?: string;
}

export interface ParcelInput {
  track_code: string;
  route_id: string;
  status_id?: string;
  weight_kg?: number;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
  customer_phone?: string;
  customer_code?: string;
  shipment_code?: string;
  shelf?: string;
  note?: string;
}

export interface ParcelQuery {
  q?: string;
  route_id?: string;
  status_id?: string;
  branch_id?: string;
  paid?: "yes" | "no";
  owner?: "none";
}

export interface Shipment {
  id: string;
  code: string;
  route_id: string;
  status_id: string | null;
  vehicle: string;
  note: string;
  departed_at: string | null;
  eta: string | null;
  created_at: string;
  updated_at: string;
  count: number;
  total_kg: number;
  revenue: number;
}

export interface PartnerBill {
  id: string;
  billed_kg: number;
  amount: number;
  currency: string;
  fx_rate: number;
  note: string;
  created_at: string;
}

export interface ShipmentReportRow {
  id: string;
  code: string;
  route_id: string;
  created_at: string;
  count: number;
  our_kg: number;
  revenue: number;
  collected: number;
  billed_kg: number;
  cost_mnt: number;
}

export interface Photo { id: string; url: string }

export type WalletReason = "refund" | "adjust" | "compensation" | "topup" | "payment" | "referral";
export interface WalletTx {
  id: number;
  amount: number;
  reason: WalletReason | string;
  note: string;
  ref_id: string | null;
  created_at: string;
}
export interface Wallet { balance: number; transactions: WalletTx[] }

export type DeliveryStatus = "requested" | "assigned" | "out" | "delivered" | "cancelled";
export interface Delivery {
  id: string;
  customer_id: string;
  parcel_ids: string[];
  address: string;
  phone: string;
  note: string;
  fee: number;
  status: DeliveryStatus;
  driver: string;
  fee_paid: boolean;
  created_at: string;
  updated_at: string;
  kind?: "ub" | "province";
  province?: string;
  carrier?: string;
  waybill?: string;
}

export type ClaimType = "damaged" | "missing" | "wrong" | "late" | "other";
export type ClaimStatus = "open" | "reviewing" | "resolved" | "rejected";
export interface Claim {
  id: string;
  customer_id: string;
  parcel_id: string | null;
  type: ClaimType;
  description: string;
  status: ClaimStatus;
  resolution: string;
  compensation: number;
  compensated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Partner {
  id: string;
  name: string;
  route_id: string;
  key_hint: string;
  active: boolean;
  created_at: string;
}

export interface CashTotals { cash: number; transfer: number; qpay: number; wallet: number; discount: number; count: number }
export interface CashShift { from: string; to: string; totals: CashTotals; expected_cash: number; payments: Payment[] }
export interface CashClosing {
  id: string;
  staff_id: string;
  staff_name: string;
  branch_id: string | null;
  from_at: string;
  to_at: string;
  totals: CashTotals;
  expected_cash: number;
  counted_cash: number;
  diff: number;
  note: string;
  created_at: string;
}

export interface Promo {
  code: string;
  kind: "percent" | "amount";
  value: number;
  min_amount: number;
  max_uses: number | null;
  per_customer: number;
  valid_until: string | null;
  active: boolean;
  note: string;
  created_at?: string;
  used?: number;
  discounted?: number;
}

export interface Expense {
  id: string;
  spent_on: string;
  category: string;
  amount: number;
  note: string;
  branch_id: string | null;
  shipment_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PnL {
  from: string;
  to: string;
  revenue: Record<string, number>;
  revenue_total: number;
  delivery_fees: number;
  discounts: number;
  partner_cost: number;
  expenses: Record<string, number>;
  expense_total: number;
  compensation: number;
  referral: number;
  profit: number;
}

export type ConsolidationStatus = "requested" | "done" | "cancelled";
export interface Consolidation {
  id: string;
  customer_id: string;
  parcel_ids: string[];
  status: ConsolidationStatus;
  note: string;
  admin_note: string;
  result_parcel_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface InboxItem {
  id: number;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export const PROVINCES = ["Архангай", "Баян-Өлгий", "Баянхонгор", "Булган", "Говь-Алтай", "Говьсүмбэр", "Дархан-Уул", "Дорноговь",
  "Дорнод", "Дундговь", "Завхан", "Орхон", "Өвөрхангай", "Өмнөговь", "Сүхбаатар", "Сэлэнгэ", "Төв", "Увс", "Ховд", "Хөвсгөл", "Хэнтий"];
