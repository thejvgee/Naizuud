/**
 * Туршилтын (mock) API: Go API бэлэн болтол админ вэбийг бүрэн ажиллуулна.
 * Өгөгдөл зөвхөн энэ браузерын localStorage-д хадгалагдана.
 * Бизнес логик (үнэ, төлөв, аудит) нь Go API-д яг ийм байдлаар хэрэгжинэ.
 */
import type { Api, DashboardStats, ImportResult } from "./api";
import type {
  AuditLog, Branch, Notification, Order, Parcel, ParcelEvent, Payment, Profile, Route, RouteStatus, Settings,
} from "./types";
import { chargeableKg, orderTotal, parcelPrice } from "./pricing";
import { normCode, normPhone } from "./format";
import { ApiError } from "./errors";

interface DB {
  branches: Branch[];
  routes: Route[];
  profiles: Profile[];
  parcels: Parcel[];
  events: ParcelEvent[];
  orders: Order[];
  payments: Payment[];
  notifications: Notification[];
  audit: AuditLog[];
  settings: Settings;
  passwords?: Record<string, string>;
  seq: number;
}

const KEY = "nz_mock_db_v1";
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const ago = (days: number, h = 0) => new Date(Date.now() - days * 864e5 - h * 36e5).toISOString();

function st(name: string, description: string, sort: number, extra: Partial<RouteStatus> = {}): RouteStatus {
  return { id: uid(), name, description, sort, is_arrived: false, is_final: false, notify: true, ...extra };
}

function seed(): DB {
  const br: Branch = { id: uid(), name: "Төв салбар", address: "Улаанбаатар, Сүхбаатар дүүрэг", phone: "7700 0000", hours: "10:00–20:00", active: true };
  const ereen: Route = {
    id: uid(), name: "Эрээн авто", country: "Хятад", transport: "auto",
    warehouse_address: "内蒙古 二连浩特市 ... 收货人: 奈祖德 {code}", price_per_kg: 2500, min_fee: 3000,
    volumetric_divisor: 6000, eta_days_min: 5, eta_days_max: 10, currency: "CNY", active: true, sort: 1,
    statuses: [
      st("Бүртгэгдсэн", "Харилцагч трак кодоо бүртгүүлсэн", 1, { notify: false }),
      st("Эрээн агуулахад ирсэн", "Агуулах хүлээн авч жинлэсэн", 2),
      st("Замд гарсан", "Хилээр гарч УБ руу явж байна", 3),
      st("УБ-д ирсэн", "Салбарт ирсэн, авахад бэлэн", 4, { is_arrived: true }),
      st("Олгосон", "Харилцагчид хүлээлгэн өгсөн", 5, { is_final: true, notify: false }),
    ],
  };
  const japan: Route = {
    id: uid(), name: "Япон агаар", country: "Япон", transport: "air",
    warehouse_address: "Tokyo, ... Naizuud {code}", price_per_kg: 28000, min_fee: 28000,
    volumetric_divisor: 5000, eta_days_min: 7, eta_days_max: 14, currency: "JPY", active: true, sort: 2,
    statuses: [
      st("Бүртгэгдсэн", "Трак код бүртгэгдсэн", 1, { notify: false }),
      st("Токио агуулахад ирсэн", "Агуулах хүлээн авсан", 2),
      st("Нислэгт гарсан", "УБ руу нисэж байна", 3),
      st("Гаальд", "Гаалийн бүрдүүлэлт хийгдэж байна", 4),
      st("УБ-д ирсэн", "Салбарт ирсэн, авахад бэлэн", 5, { is_arrived: true }),
      st("Олгосон", "Хүлээлгэн өгсөн", 6, { is_final: true, notify: false }),
    ],
  };
  const usa: Route = {
    id: uid(), name: "АНУ агаар", country: "АНУ", transport: "air",
    warehouse_address: "Portland, OR ... Naizuud {code}", price_per_kg: 42000, min_fee: 42000,
    volumetric_divisor: 5000, eta_days_min: 10, eta_days_max: 20, currency: "USD", active: true, sort: 3,
    statuses: [
      st("Бүртгэгдсэн", "Трак код бүртгэгдсэн", 1, { notify: false }),
      st("АНУ агуулахад ирсэн", "Агуулах хүлээн авсан", 2),
      st("Нислэгт гарсан", "УБ руу нисэж байна", 3),
      st("Гаальд", "Гаалийн бүрдүүлэлт", 4),
      st("УБ-д ирсэн", "Салбарт ирсэн, авахад бэлэн", 5, { is_arrived: true }),
      st("Олгосон", "Хүлээлгэн өгсөн", 6, { is_final: true, notify: false }),
    ],
  };
  const admin: Profile = { id: uid(), phone: "99000001", name: "Админ", role: "admin", customer_code: null, branch_id: null, active: true, created_at: ago(60), username: "admin" };
  const staff: Profile = { id: uid(), phone: "99000002", name: "Салбарын ажилтан", role: "branch_staff", customer_code: null, branch_id: br.id, active: true, created_at: ago(50), username: "salbar" };
  const names = ["Болд", "Сараа", "Тэмүүлэн", "Номин", "Ганбаатар", "Оюунаа", "Энхжин", "Бат-Эрдэнэ"];
  const customers: Profile[] = names.map((name, i) => ({
    id: uid(), phone: `9911${String(2233 + i * 1111).slice(-4)}`, name, role: "customer",
    customer_code: `NZ${1001 + i}`, branch_id: br.id, active: true, created_at: ago(40 - i * 3),
  }));

  const parcels: Parcel[] = [];
  const events: ParcelEvent[] = [];
  let evId = 1;
  const prefixes: Record<string, string[]> = { [ereen.id]: ["YT", "JT", "ZTO", "SF", "YD"], [japan.id]: ["JP"], [usa.id]: ["1Z", "TBA"] };
  const routes = [ereen, ereen, ereen, ereen, japan, usa];
  for (let i = 0; i < 38; i++) {
    const r = routes[i % routes.length];
    const s = Math.min(r.statuses.length - 1, Math.floor((i * 7) % r.statuses.length));
    const status = r.statuses[s];
    const owner = i % 9 === 4 ? null : customers[i % customers.length];
    const weighed = s >= 1;
    const p: Parcel = {
      id: uid(),
      track_code: prefixes[r.id][i % prefixes[r.id].length] + String(7412589630 + i * 9137),
      customer_id: owner?.id ?? null, route_id: r.id, branch_id: br.id, status_id: status.id, order_id: null,
      weight_kg: weighed ? +(0.4 + ((i * 1.37) % 6)).toFixed(2) : 0,
      length_cm: weighed && i % 3 === 0 ? 40 : null, width_cm: weighed && i % 3 === 0 ? 30 : null, height_cm: weighed && i % 3 === 0 ? 25 : null,
      chargeable_kg: 0, price: 0, paid: status.is_final || (s >= 2 && i % 4 === 0), note: i % 5 === 0 ? "Хувцас" : "",
      created_at: ago(30 - (i % 28), i % 12), updated_at: ago(Math.max(0, 10 - (i % 10))),
    };
    p.chargeable_kg = chargeableKg(p, r);
    p.price = parcelPrice(p.chargeable_kg, r);
    parcels.push(p);
    r.statuses.slice(0, s + 1).forEach((x, k) =>
      events.push({ id: evId++, parcel_id: p.id, status_id: x.id, actor_id: staff.id, note: "", created_at: ago(30 - (i % 28) - k, 0) }));
  }

  const orders: Order[] = [
    { id: uid(), customer_id: customers[0].id, route_id: ereen.id, items: [{ url: "https://item.taobao.com/item.htm?id=123", qty: 2, options: "Хар, 42" }], status: "requested", item_total: null, currency: "CNY", fx_rate: null, service_fee_pct: 10, local_shipping: 0, total_mnt: null, admin_note: "", created_at: ago(0, 3), updated_at: ago(0, 3) },
    { id: uid(), customer_id: customers[3].id, route_id: japan.id, items: [{ url: "https://www.rakuten.co.jp/shop/item1", qty: 1, options: "M" }], status: "quoted", item_total: 8900, currency: "JPY", fx_rate: 23, service_fee_pct: 10, local_shipping: 600, total_mnt: 240350, admin_note: "", created_at: ago(1), updated_at: ago(0, 20) },
    { id: uid(), customer_id: customers[5].id, route_id: usa.id, items: [{ url: "https://www.amazon.com/dp/B000", qty: 1, options: "" }], status: "paid", item_total: 59.99, currency: "USD", fx_rate: 3450, service_fee_pct: 10, local_shipping: 0, total_mnt: 227662, admin_note: "", created_at: ago(3), updated_at: ago(2) },
  ];

  const payments: Payment[] = parcels.filter((p) => p.paid && p.customer_id).map((p, i) => ({
    id: uid(), customer_id: p.customer_id!, amount: p.price, method: i % 3 === 0 ? "cash" : "qpay", status: "paid",
    qpay_invoice_id: i % 3 === 0 ? null : "INV" + (5000 + i), parcel_ids: [p.id], order_id: null, created_at: p.updated_at, paid_at: p.updated_at,
  }));

  return {
    branches: [br], routes: [ereen, japan, usa], profiles: [admin, staff, ...customers], parcels, events, orders, payments,
    notifications: [{ id: uid(), title: "Шинэ жилийн цагийн хуваарь", body: "12/31-нд салбар 10:00–16:00 цагт ажиллана.", target: "all", target_id: null, sent_count: customers.length, created_at: ago(2) }],
    audit: [], settings: { fx_rates: { CNY: 480, JPY: 23, USD: 3450 }, order_service_fee_pct: 10, company: { name: "Найзууд Карго", phone: "7700 0000", facebook: "" } },
    seq: 1001 + customers.length,
  };
}

let db: DB | null = null;
function load(): DB {
  if (db) return db;
  try {
    const s = localStorage.getItem(KEY);
    if (s) return (db = JSON.parse(s));
  } catch {}
  db = seed();
  save();
  return db;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} }
export function resetMock() { db = seed(); save(); }

const ME = () => load().profiles.find((p) => p.role === "admin")!;
function audit(action: string, entity: string, entity_id: string | null, data: Record<string, unknown> = {}) {
  const d = load();
  d.audit.unshift({ id: (d.audit[0]?.id ?? 0) + 1, actor_id: ME().id, action, entity, entity_id, data, created_at: now() });
  d.audit = d.audit.slice(0, 2000);
}
const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60));
const routeOf = (id: string) => load().routes.find((r) => r.id === id)!;

function reprice(p: Parcel) {
  const r = routeOf(p.route_id);
  p.chargeable_kg = chargeableKg(p, r);
  p.price = parcelPrice(p.chargeable_kg, r);
}
function setStatus(p: Parcel, status_id: string, note = "") {
  if (p.status_id === status_id) return;
  const d = load();
  p.status_id = status_id;
  d.events.push({ id: d.events.length + 1, parcel_id: p.id, status_id, actor_id: ME().id, note, created_at: now() });
}
function findOrCreateCustomer(phone: string): Profile {
  const d = load();
  const ph = normPhone(phone);
  let c = d.profiles.find((p) => p.phone === ph);
  if (!c) {
    c = { id: uid(), phone: ph, name: "", role: "customer", customer_code: "NZ" + d.seq++, branch_id: d.branches[0]?.id ?? null, active: true, created_at: now() };
    d.profiles.push(c);
  }
  return c;
}

const MOCK_2FA = "Туршилтын горимд 2FA ажиллахгүй. Go API-тай ажиллуулна уу.";
function mockPolicy(pw: string, username: string) {
  if (pw.length < 10) throw new Error("Нууц үг дор хаяж 10 тэмдэгт байна");
  if (!/[A-Za-zА-Яа-яӨөҮүЁё]/.test(pw) || !/[0-9]/.test(pw)) throw new Error("Нууц үгэнд үсэг, тоо хоёулаа орно");
  const l = pw.toLowerCase();
  if (l.includes("admin") || l.includes("naizuud") || (username && l.includes(username.toLowerCase()))) throw new Error("Нууц үгэнд нэвтрэх нэр, «admin», «naizuud» орж болохгүй");
}
export const mockApi: Api = {
  async staffLogin(username, password) {
    const d = load();
    const u = username.trim().toLowerCase();
    const p = d.profiles.find((x) => x.role !== "customer" && (x.username ?? (x.role === "admin" ? "admin" : "")) === u);
    const stored = p ? d.passwords?.[p.id] : undefined;
    if (!p || !p.active) throw new ApiError(401, "Нэвтрэх нэр эсвэл нууц үг буруу");
    if (!stored) {
      if (password !== "admin") throw new ApiError(401, "Нэвтрэх нэр эсвэл нууц үг буруу");
      return delay({ password_change_required: true as const, change_token: "mockchange-" + p.id, username: u });
    }
    if (stored !== password) throw new ApiError(401, "Нэвтрэх нэр эсвэл нууц үг буруу");
    return delay({ token: "mock-" + p.id, profile: p });
  },
  async staffPassword({ change_token, old_password, new_password }) {
    const d = load();
    const id = change_token?.startsWith("mockchange-") ? change_token.slice(11) : ME().id;
    const p = d.profiles.find((x) => x.id === id);
    if (!p) throw new ApiError(401, "Дахин нэвтэрнэ үү");
    if (!change_token && d.passwords?.[id] && d.passwords[id] !== old_password) throw new ApiError(400, "Хуучин нууц үг буруу");
    mockPolicy(new_password, p.username ?? "");
    d.passwords = { ...(d.passwords ?? {}), [id]: new_password };
    audit("password.change", "profile", id);
    save();
    return delay({ token: "mock-" + id, profile: p });
  },
  async totpSetup() { throw new ApiError(400, MOCK_2FA); },
  async totpEnable() { throw new ApiError(400, MOCK_2FA); },
  async totpDisable() { throw new ApiError(400, MOCK_2FA); },
  async me() { return delay(ME()); },

  async dashboard() {
    const d = load();
    const statusOf = new Map(d.routes.flatMap((r) => r.statuses.map((s) => [s.id, s] as const)));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const month = new Date(today.getFullYear(), today.getMonth(), 1);
    const paid = d.payments.filter((p) => p.status === "paid" && p.paid_at);
    const daily: DashboardStats["daily"] = [];
    for (let i = 13; i >= 0; i--) {
      const a = new Date(today.getTime() - i * 864e5), b = new Date(a.getTime() + 864e5);
      const inDay = (s: string) => { const t = new Date(s); return t >= a && t < b; };
      daily.push({
        date: `${a.getMonth() + 1}/${a.getDate()}`,
        parcels: d.parcels.filter((p) => inDay(p.created_at)).length,
        revenue: paid.filter((p) => inDay(p.paid_at!)).reduce((s, p) => s + p.amount, 0),
      });
    }
    const by_status = new Map<string, DashboardStats["by_status"][number]>();
    d.parcels.forEach((p) => {
      const k = p.status_id;
      by_status.set(k, { route_id: p.route_id, status_id: k, count: (by_status.get(k)?.count ?? 0) + 1 });
    });
    return delay<DashboardStats>({
      parcels_total: d.parcels.length,
      waiting_pickup: d.parcels.filter((p) => statusOf.get(p.status_id)?.is_arrived).length,
      unowned: d.parcels.filter((p) => !p.customer_id).length,
      unpaid_amount: d.parcels.filter((p) => !p.paid).reduce((s, p) => s + p.price, 0),
      revenue_today: paid.filter((p) => new Date(p.paid_at!) >= today).reduce((s, p) => s + p.amount, 0),
      revenue_month: paid.filter((p) => new Date(p.paid_at!) >= month).reduce((s, p) => s + p.amount, 0),
      orders_open: d.orders.filter((o) => ["requested", "quoted", "paid", "purchased"].includes(o.status)).length,
      by_route: d.routes.map((r) => {
        const ps = d.parcels.filter((p) => p.route_id === r.id);
        return { route_id: r.id, count: ps.length, kg: ps.reduce((s, p) => s + p.chargeable_kg, 0) };
      }),
      by_status: [...by_status.values()],
      daily,
    });
  },

  async listParcels(q) {
    const d = load();
    const term = q.q?.trim().toLowerCase();
    const custById = new Map(d.profiles.map((p) => [p.id, p]));
    const list = d.parcels.filter((p) => {
      if (q.route_id && p.route_id !== q.route_id) return false;
      if (q.status_id && p.status_id !== q.status_id) return false;
      if (q.branch_id && p.branch_id !== q.branch_id) return false;
      if (q.paid === "yes" && !p.paid) return false;
      if (q.paid === "no" && p.paid) return false;
      if (q.owner === "none" && p.customer_id) return false;
      if (term) {
        const c = p.customer_id ? custById.get(p.customer_id) : null;
        const hay = [p.track_code, p.note, c?.phone, c?.name, c?.customer_code].join(" ").toLowerCase();
        if (!hay.includes(term) && !p.track_code.toLowerCase().includes(normCode(term).toLowerCase())) return false;
      }
      return true;
    });
    return delay(list.sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  },
  async getParcelByCode(code) {
    return delay(load().parcels.find((p) => p.track_code === normCode(code)) ?? null);
  },
  async importParcels(rows) {
    const d = load();
    const res: ImportResult = { created: 0, updated: 0, errors: [] };
    rows.forEach((row, i) => {
      const code = normCode(row.track_code || "");
      if (code.length < 6) return res.errors.push({ row: i + 1, message: "Трак код буруу" });
      const route = d.routes.find((r) => r.id === row.route_id);
      if (!route) return res.errors.push({ row: i + 1, message: "Чиглэл олдсонгүй" });
      let p = d.parcels.find((x) => x.track_code === code);
      const isNew = !p;
      if (!p) {
        p = {
          id: uid(), track_code: code, customer_id: null, route_id: route.id, branch_id: d.branches[0]?.id ?? null,
          status_id: route.statuses[0].id, order_id: null, weight_kg: 0, length_cm: null, width_cm: null, height_cm: null,
          chargeable_kg: 0, price: 0, paid: false, note: "", created_at: now(), updated_at: now(),
        };
        d.parcels.push(p);
        d.events.push({ id: d.events.length + 1, parcel_id: p.id, status_id: p.status_id, actor_id: ME().id, note: "Импорт", created_at: now() });
      }
      if (row.customer_phone && normPhone(row.customer_phone).length === 8) p.customer_id = findOrCreateCustomer(row.customer_phone).id;
      if (row.weight_kg) p.weight_kg = +row.weight_kg;
      if (row.length_cm) { p.length_cm = row.length_cm; p.width_cm = row.width_cm ?? null; p.height_cm = row.height_cm ?? null; }
      if (row.note) p.note = row.note;
      if (row.status_id) setStatus(p, row.status_id, "Импорт");
      p.updated_at = now();
      reprice(p);
      if (isNew) res.created++; else res.updated++;
    });
    audit("parcel.import", "parcel", null, { created: res.created, updated: res.updated, errors: res.errors.length });
    save();
    return delay(res);
  },
  async updateParcel(id, patch) {
    const d = load();
    const p = d.parcels.find((x) => x.id === id);
    if (!p) throw new Error("Ачаа олдсонгүй");
    const { event_note, status_id, ...rest } = patch;
    const before = { ...p };
    Object.assign(p, rest);
    if (rest.route_id && rest.route_id !== before.route_id) p.status_id = routeOf(rest.route_id).statuses[0].id;
    if (status_id) setStatus(p, status_id, event_note);
    p.updated_at = now();
    reprice(p);
    const changed = Object.fromEntries(Object.keys(patch).filter((k) => k !== "event_note").map((k) => [k, [before[k as keyof Parcel], p[k as keyof Parcel]]]));
    audit("parcel.update", "parcel", p.track_code, changed);
    save();
    return delay(p);
  },
  async bulkStatus(ids, status_id) {
    const d = load();
    let n = 0;
    d.parcels.filter((p) => ids.includes(p.id)).forEach((p) => {
      if (!routeOf(p.route_id).statuses.some((s) => s.id === status_id)) return;
      setStatus(p, status_id); p.updated_at = now(); n++;
    });
    audit("parcel.bulk_status", "parcel", null, { count: n, status_id });
    save();
    return delay(n);
  },
  async deleteParcel(id) {
    const d = load();
    const p = d.parcels.find((x) => x.id === id);
    d.parcels = d.parcels.filter((x) => x.id !== id);
    audit("parcel.delete", "parcel", p?.track_code ?? id);
    save();
    await delay(null);
  },
  async parcelEvents(id) {
    return delay(load().events.filter((e) => e.parcel_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)));
  },

  async listRoutes() { return delay([...load().routes].sort((a, b) => a.sort - b.sort)); },
  async saveRoute(r) {
    const d = load();
    const route = { ...r, id: r.id || uid(), statuses: r.statuses.map((s, i) => ({ ...s, id: s.id || uid(), sort: i + 1 })) };
    const i = d.routes.findIndex((x) => x.id === route.id);
    if (i >= 0) d.routes[i] = route; else d.routes.push(route);
    d.parcels.filter((p) => p.route_id === route.id).forEach(reprice);
    audit(i >= 0 ? "route.update" : "route.create", "route", route.name);
    save();
    return delay(route);
  },
  async deleteRoute(id) {
    const d = load();
    if (d.parcels.some((p) => p.route_id === id)) throw new Error("Энэ чиглэлд ачаа байгаа тул устгах боломжгүй. Идэвхгүй болгоно уу.");
    d.routes = d.routes.filter((r) => r.id !== id);
    audit("route.delete", "route", id);
    save();
    await delay(null);
  },

  async listBranches() { return delay(load().branches); },
  async saveBranch(b) {
    const d = load();
    const br = { ...b, id: b.id || uid() };
    const i = d.branches.findIndex((x) => x.id === br.id);
    if (i >= 0) d.branches[i] = br; else d.branches.push(br);
    audit(i >= 0 ? "branch.update" : "branch.create", "branch", br.name);
    save();
    return delay(br);
  },
  async deleteBranch(id) {
    const d = load();
    if (d.parcels.some((p) => p.branch_id === id)) throw new Error("Энэ салбарт ачаа байгаа тул устгах боломжгүй. Идэвхгүй болгоно уу.");
    d.branches = d.branches.filter((b) => b.id !== id);
    audit("branch.delete", "branch", id);
    save();
    await delay(null);
  },

  async listProfiles(role, q) {
    const t = q?.trim().toLowerCase();
    return delay(load().profiles.filter((p) =>
      (!role || (role === "staff" ? p.role !== "customer" : p.role === role)) &&
      (!t || [p.phone, p.name, p.customer_code].join(" ").toLowerCase().includes(t))));
  },
  async saveProfile(p) {
    const d = load();
    const phone = normPhone(p.phone ?? "");
    const isStaff = p.role !== "customer";
    if (phone.length !== 8 && !(isStaff && phone === "")) throw new Error("Утасны дугаар 8 оронтой байна");
    if (phone && d.profiles.some((x) => x.phone === phone && x.id !== p.id)) throw new Error("Энэ дугаар бүртгэлтэй байна");
    const username = p.username?.trim().toLowerCase() || null;
    if (isStaff && !username) throw new Error("Ажилтны нэвтрэх нэр оруулна уу");
    if (username && d.profiles.some((x) => x.username === username && x.id !== p.id)) throw new Error("Энэ нэвтрэх нэр бүртгэлтэй байна");
    if (isStaff && !p.id && !p.password) throw new Error("Түр нууц үг оруулна уу");
    if (p.password) mockPolicy(p.password, username ?? "");
    const { password, reset_totp: _r, ...rest } = p;
    void _r;
    const prof: Profile = { ...rest, phone, username, id: p.id || uid(), created_at: p.created_at || now() };
    if (password) d.passwords = { ...(d.passwords ?? {}), [prof.id]: password };
    if (prof.role === "customer" && !prof.customer_code) prof.customer_code = "NZ" + d.seq++;
    const i = d.profiles.findIndex((x) => x.id === prof.id);
    if (i >= 0) d.profiles[i] = prof; else d.profiles.push(prof);
    audit(i >= 0 ? "profile.update" : "profile.create", "profile", phone, { role: prof.role });
    save();
    return delay(prof);
  },

  async listOrders() { return delay([...load().orders].sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async updateOrder(id, patch) {
    const d = load();
    const o = d.orders.find((x) => x.id === id);
    if (!o) throw new Error("Захиалга олдсонгүй");
    Object.assign(o, patch, { updated_at: now() });
    o.total_mnt = orderTotal(o);
    audit("order.update", "order", id, patch as Record<string, unknown>);
    save();
    return delay(o);
  },
  async orderToParcel(id, track_code) {
    const d = load();
    const o = d.orders.find((x) => x.id === id);
    if (!o) throw new Error("Захиалга олдсонгүй");
    const code = normCode(track_code);
    if (d.parcels.some((p) => p.track_code === code)) throw new Error("Энэ трак код бүртгэлтэй байна");
    const r = routeOf(o.route_id);
    const p: Parcel = {
      id: uid(), track_code: code, customer_id: o.customer_id, route_id: r.id, branch_id: d.branches[0]?.id ?? null,
      status_id: r.statuses[0].id, order_id: o.id, weight_kg: 0, length_cm: null, width_cm: null, height_cm: null,
      chargeable_kg: 0, price: 0, paid: false, note: "Захиалга", created_at: now(), updated_at: now(),
    };
    d.parcels.push(p);
    d.events.push({ id: d.events.length + 1, parcel_id: p.id, status_id: p.status_id, actor_id: ME().id, note: "Захиалгаас", created_at: now() });
    o.status = "shipped"; o.updated_at = now();
    audit("order.to_parcel", "order", id, { track_code: code });
    save();
    return delay(p);
  },

  async listPayments() { return delay([...load().payments].sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async createPayment(p) {
    const d = load();
    const pay: Payment = { id: uid(), ...p, order_id: p.order_id ?? null, status: "paid", qpay_invoice_id: null, created_at: now(), paid_at: now() };
    d.payments.push(pay);
    d.parcels.filter((x) => p.parcel_ids.includes(x.id)).forEach((x) => { x.paid = true; x.updated_at = now(); });
    if (p.order_id) { const o = d.orders.find((x) => x.id === p.order_id); if (o) o.status = "paid"; }
    audit("payment.create", "payment", pay.id, { amount: p.amount, method: p.method });
    save();
    return delay(pay);
  },
  async qpayInvoice(p) {
    const amount = load().parcels.filter((x) => p.parcel_ids.includes(x.id)).reduce((s, x) => s + x.price, 0);
    return delay({ invoice_id: "MOCK-" + Date.now(), qr_text: "MOCK QPAY " + amount, amount });
  },

  async listNotifications() { return delay([...load().notifications].sort((a, b) => b.created_at.localeCompare(a.created_at))); },
  async sendNotification(n) {
    const d = load();
    const customers = d.profiles.filter((p) => p.role === "customer");
    const count = n.target === "all" ? customers.length
      : n.target === "customer" ? 1
      : n.target === "branch" ? customers.filter((c) => c.branch_id === n.target_id).length
      : new Set(d.parcels.filter((p) => p.route_id === n.target_id && p.customer_id).map((p) => p.customer_id)).size;
    const notif: Notification = { ...n, id: uid(), sent_count: count, created_at: now() };
    d.notifications.push(notif);
    audit("notification.send", "notification", notif.id, { title: n.title, count });
    save();
    return delay(notif);
  },

  async listAudit() { return delay(load().audit); },

  async getSettings() { return delay(load().settings); },
  async saveSettings(s) {
    const d = load();
    d.settings = s;
    audit("settings.update", "settings", null);
    save();
    return delay(s);
  },
};

// ---------- Харилцагчийн вэб (туршилтын горим) ----------
import type { SiteApi, TrackResult } from "./site-api";

const meC = () => {
  const t = typeof window === "undefined" ? null : localStorage.getItem("nz_ctoken");
  const p = t?.startsWith("mock-c-") ? load().profiles.find((x) => x.id === t.slice(7)) : undefined;
  if (!p) throw Object.assign(new Error("Нэвтрэх шаардлагатай"), { status: 401 });
  return p;
};

export const mockSite: SiteApi = {
  async requestOtp() { await delay(null); },
  async verifyOtp(phone) {
    const p = findOrCreateCustomer(phone);
    save();
    return delay({ token: "mock-c-" + p.id, profile: p });
  },
  async me() { return delay(meC()); },
  async routes() { return delay(load().routes.filter((r) => r.active).map((r) => ({ ...r, warehouse_address: "" }))); },
  async branches() { return delay(load().branches.filter((b) => b.active)); },
  async company() { return delay(load().settings.company); },
  async myRoutes() {
    const me = meC();
    return delay(load().routes.filter((r) => r.active).map((r) => ({ ...r, warehouse_address: r.warehouse_address.replaceAll("{code}", me.customer_code ?? "").replaceAll("{phone}", me.phone) })));
  },
  async myParcels() {
    const me = meC();
    return delay(load().parcels.filter((p) => p.customer_id === me.id).sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
  },
  async myEvents(id) {
    const me = meC();
    const p = load().parcels.find((x) => x.id === id && x.customer_id === me.id);
    return delay(p ? load().events.filter((e) => e.parcel_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)) : []);
  },
  async track(code) {
    const me = meC();
    const p = load().parcels.find((x) => x.track_code === normCode(code));
    const r: TrackResult = !p ? { state: "not_found" } : p.customer_id === me.id ? { state: "mine", parcel: p } : !p.customer_id ? { state: "unclaimed", route_id: p.route_id } : { state: "not_found" };
    return delay(r);
  },
  async register({ track_code, route_id, note }) {
    const me = meC();
    const d = load();
    const code = normCode(track_code);
    if (code.length < 6) throw new Error("Трак код буруу байна");
    let p = d.parcels.find((x) => x.track_code === code);
    if (p && p.customer_id && p.customer_id !== me.id) throw new Error("Энэ трак код өөр хэрэглэгч дээр бүртгэлтэй байна");
    if (!p) {
      const r = routeOf(route_id);
      if (!r) throw new Error("Чиглэлээ сонгоно уу");
      p = { id: uid(), track_code: code, customer_id: me.id, route_id: r.id, branch_id: me.branch_id, status_id: r.statuses[0].id, order_id: null, weight_kg: 0, length_cm: null, width_cm: null, height_cm: null, chargeable_kg: 0, price: 0, paid: false, note, created_at: now(), updated_at: now() };
      d.parcels.push(p);
      d.events.push({ id: d.events.length + 1, parcel_id: p.id, status_id: p.status_id, actor_id: me.id, note: "Харилцагч бүртгэсэн", created_at: now() });
    } else {
      p.customer_id = me.id;
      if (note) p.note = note;
    }
    save();
    return delay(p);
  },
  async remove(id) {
    const me = meC();
    const d = load();
    const p = d.parcels.find((x) => x.id === id && x.customer_id === me.id);
    if (!p || routeOf(p.route_id).statuses[0].id !== p.status_id || p.weight_kg) throw new Error("Агуулахад ирсэн ачааг устгах боломжгүй");
    d.parcels = d.parcels.filter((x) => x.id !== id);
    save();
    await delay(null);
  },
  async saveProfile({ name, branch_id }) {
    const me = meC();
    me.name = name;
    if (branch_id) me.branch_id = branch_id;
    save();
    return delay(me);
  },
  async pay(ids) {
    const me = meC();
    const d = load();
    const ps = d.parcels.filter((p) => ids.includes(p.id) && p.customer_id === me.id && !p.paid);
    const amount = ps.reduce((s, p) => s + p.price, 0);
    if (!amount) throw new Error("Төлөх дүн алга");
    const pay: Payment = { id: uid(), customer_id: me.id, amount, method: "qpay", status: "pending", qpay_invoice_id: "MOCK-" + Date.now(), parcel_ids: ps.map((p) => p.id), order_id: null, created_at: now(), paid_at: null };
    d.payments.push(pay);
    save();
    return delay({ payment_id: pay.id, invoice_id: pay.qpay_invoice_id!, qr_text: "MOCK QPAY " + amount, amount, urls: [] });
  },
  async paymentStatus(id) { return delay(load().payments.find((p) => p.id === id)?.status ?? "failed"); },
  async devPay(id) {
    const d = load();
    const pay = d.payments.find((p) => p.id === id);
    if (pay && pay.status === "pending") {
      pay.status = "paid"; pay.paid_at = now();
      d.parcels.filter((p) => pay.parcel_ids.includes(p.id)).forEach((p) => { p.paid = true; p.updated_at = now(); });
      save();
    }
    await delay(null);
  },
};
