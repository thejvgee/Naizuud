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

export type PaymentMethod = "qpay" | "cash" | "transfer";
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
