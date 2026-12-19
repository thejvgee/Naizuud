import type {
  AuditLog, Branch, Notification, Order, Parcel, ParcelEvent, ParcelInput, ParcelQuery,
  Payment, PaymentMethod, Profile, Route, Settings,
} from "./types";
import { mockApi } from "./mock";
import { ApiError } from "./errors";

export interface DashboardStats {
  parcels_total: number;
  waiting_pickup: number;
  unowned: number;
  unpaid_amount: number;
  revenue_today: number;
  revenue_month: number;
  orders_open: number;
  by_route: { route_id: string; count: number; kg: number }[];
  by_status: { route_id: string; status_id: string; count: number }[];
  daily: { date: string; parcels: number; revenue: number }[];
}

export type StaffLoginResult =
  | { token: string; profile: Profile; password_change_required?: undefined }
  | { password_change_required: true; change_token: string; username: string };

export interface ImportResult { created: number; updated: number; errors: { row: number; message: string }[] }

/**
 * Админ вэбийн Go API-тай харилцах гэрээ. Go талын route-ууд docs/api.md-д бий.
 * NEXT_PUBLIC_API_MODE=mock үед браузерын localStorage дээр ажиллах туршилтын хувилбар.
 */
export interface Api {
  staffLogin(username: string, password: string, totp?: string): Promise<StaffLoginResult>;
  staffPassword(p: { change_token?: string; old_password?: string; new_password: string }): Promise<{ token: string; profile: Profile }>;
  totpSetup(): Promise<{ secret: string; uri: string }>;
  totpEnable(code: string): Promise<Profile>;
  totpDisable(password: string): Promise<Profile>;
  me(): Promise<Profile>;

  dashboard(): Promise<DashboardStats>;

  listParcels(q: ParcelQuery): Promise<Parcel[]>;
  getParcelByCode(code: string): Promise<Parcel | null>;
  importParcels(rows: ParcelInput[]): Promise<ImportResult>;
  updateParcel(id: string, patch: Partial<Parcel> & { event_note?: string }): Promise<Parcel>;
  bulkStatus(ids: string[], status_id: string): Promise<number>;
  deleteParcel(id: string): Promise<void>;
  parcelEvents(id: string): Promise<ParcelEvent[]>;

  listRoutes(): Promise<Route[]>;
  saveRoute(r: Route): Promise<Route>;
  deleteRoute(id: string): Promise<void>;

  listBranches(): Promise<Branch[]>;
  saveBranch(b: Branch): Promise<Branch>;
  deleteBranch(id: string): Promise<void>;

  listProfiles(role?: Profile["role"] | "staff", q?: string): Promise<Profile[]>;
  saveProfile(p: Profile): Promise<Profile>;

  listOrders(): Promise<Order[]>;
  updateOrder(id: string, patch: Partial<Order>): Promise<Order>;
  orderToParcel(id: string, track_code: string): Promise<Parcel>;

  listPayments(): Promise<Payment[]>;
  createPayment(p: { customer_id: string; amount: number; method: PaymentMethod; parcel_ids: string[]; order_id?: string | null; promo_code?: string }): Promise<Payment>;
  qpayInvoice(p: { customer_id: string; parcel_ids: string[]; promo_code?: string }): Promise<{ invoice_id: string; qr_text: string; amount: number }>;

  listNotifications(): Promise<Notification[]>;
  sendNotification(n: Pick<Notification, "title" | "body" | "target" | "target_id">): Promise<Notification>;

  listAudit(): Promise<AuditLog[]>;

  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<Settings>;
}

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const TOKEN_KEY = "nz_token";

export const token = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export { ApiError };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token.get() ? { Authorization: `Bearer ${token.get()}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = res.statusText;
    let data: Record<string, unknown> = {};
    try { data = await res.json(); msg = (data.error as string) || msg; } catch {}
    if (res.status === 401 && token.get() && !path.startsWith("/auth/")) {
      token.clear();
      if (typeof window !== "undefined" && location.pathname.startsWith("/admin") && !location.pathname.startsWith("/admin/login")) location.replace("/admin/login");
    }
    throw new ApiError(res.status, msg, data);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const qs = (o: object) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v !== undefined && v !== "" && p.set(k, String(v)));
  const s = p.toString();
  return s ? "?" + s : "";
};

const httpApi: Api = {
  staffLogin: (username, password, totp) => call("POST", "/auth/staff/login", { username, password, totp }),
  staffPassword: (p) => call("POST", "/auth/staff/password", p),
  totpSetup: () => call("POST", "/me/totp/setup", {}),
  totpEnable: (code) => call("POST", "/me/totp/enable", { code }),
  totpDisable: (password) => call("POST", "/me/totp/disable", { password }),
  me: () => call("GET", "/me"),

  dashboard: () => call("GET", "/admin/dashboard"),

  listParcels: (q) => call("GET", "/admin/parcels" + qs(q)),
  getParcelByCode: (code) => call<Parcel | null>("GET", "/admin/parcel-by-code/" + encodeURIComponent(code)).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }),
  importParcels: (rows) => call("POST", "/admin/parcels/import", { rows }),
  updateParcel: (id, patch) => call("PATCH", "/admin/parcels/" + id, patch),
  bulkStatus: (ids, status_id) => call<{ updated: number }>("POST", "/admin/parcels/bulk-status", { ids, status_id }).then((r) => r.updated),
  deleteParcel: (id) => call("DELETE", "/admin/parcels/" + id),
  parcelEvents: (id) => call("GET", `/admin/parcels/${id}/events`),

  listRoutes: () => call("GET", "/admin/routes"),
  saveRoute: (r) => (r.id ? call("PUT", "/admin/routes/" + r.id, r) : call("POST", "/admin/routes", r)),
  deleteRoute: (id) => call("DELETE", "/admin/routes/" + id),

  listBranches: () => call("GET", "/admin/branches"),
  saveBranch: (b) => (b.id ? call("PUT", "/admin/branches/" + b.id, b) : call("POST", "/admin/branches", b)),
  deleteBranch: (id) => call("DELETE", "/admin/branches/" + id),

  listProfiles: (role, q) => call("GET", "/admin/profiles" + qs({ role, q })),
  saveProfile: (p) => (p.id ? call("PUT", "/admin/profiles/" + p.id, p) : call("POST", "/admin/profiles", p)),

  listOrders: () => call("GET", "/admin/orders"),
  updateOrder: (id, patch) => call("PATCH", "/admin/orders/" + id, patch),
  orderToParcel: (id, track_code) => call("POST", `/admin/orders/${id}/parcel`, { track_code }),

  listPayments: () => call("GET", "/admin/payments"),
  createPayment: (p) => call("POST", "/admin/payments", p),
  qpayInvoice: (p) => call("POST", "/admin/payments/qpay-invoice", p),

  listNotifications: () => call("GET", "/admin/notifications"),
  sendNotification: (n) => call("POST", "/admin/notifications", n),

  listAudit: () => call("GET", "/admin/audit"),

  getSettings: () => call("GET", "/admin/settings"),
  saveSettings: (s) => call("PUT", "/admin/settings", s),
};

export const api: Api = process.env.NEXT_PUBLIC_API_MODE === "http" ? httpApi : mockApi;
export const isMock = process.env.NEXT_PUBLIC_API_MODE !== "http";
