// Үйл ажиллагааны нэмэлт боломжууд: ачилт, зураг, түрийвч, хүргэлт, гомдол, түнш, И-баримт.
// Эдгээр нь зөвхөн Go API-тай (NEXT_PUBLIC_API_MODE=http) ажиллана. Туршилтын горимд
// жагсаалт хоосон буцаж, өөрчлөх үйлдэл ойлгомжтой алдаа өгнө.
import type {
  CashClosing, CashShift, Claim, ClaimStatus, Consolidation, OpsSettings, ClaimType, Delivery, DeliveryStatus, Expense, InboxItem,
  Legal, Parcel, Partner, PartnerBill, Payment, Photo, PnL, Profile, Promo, Shipment, ShipmentReportRow, Wallet,
} from "./types";
import { ApiError, isMock, token } from "./api";
import { siteToken } from "./site-api";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const MOCK_MSG = "Туршилтын горимд энэ боломж ажиллахгүй. Go API-тай (NEXT_PUBLIC_API_MODE=http) ажиллуулна уу.";

async function req<T>(tok: string | null, method: string, path: string, body?: unknown, raw?: Blob): Promise<T> {
  if (isMock) {
    if (method === "GET") return mockGet(path) as T;
    throw new ApiError(400, MOCK_MSG);
  }
  const headers: Record<string, string> = tok ? { Authorization: `Bearer ${tok}` } : {};
  if (raw) headers["Content-Type"] = raw.type;
  else if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

function mockGet(path: string): unknown {
  const zero = { cash: 0, transfer: 0, qpay: 0, wallet: 0, discount: 0, count: 0 };
  if (path.includes("wallet")) return { balance: 0, transactions: [] };
  if (path.startsWith("/admin/cash/current")) return { from: new Date().toISOString(), to: new Date().toISOString(), totals: zero, expected_cash: 0, payments: [] };
  if (path.startsWith("/admin/reports/pnl")) return { from: "", to: "", revenue: {}, revenue_total: 0, delivery_fees: 0, discounts: 0, partner_cost: 0, expenses: {}, expense_total: 0, compensation: 0, referral: 0, profit: 0 };
  if (path.startsWith("/my/inbox")) return { items: [], unread: 0 };
  return [];
}

export const MOCK_NOTE = "Туршилтын горимд энэ хэсэг хоосон харагдана. Бодит өгөгдөл Go API холбогдсоны дараа гарна.";

const A = <T,>(m: string, p: string, b?: unknown, raw?: Blob) => req<T>(token.get(), m, p, b, raw);
const C = <T,>(m: string, p: string, b?: unknown) => req<T>(siteToken.get(), m, p, b);

/** Зургийг 1600px хүртэл багасгаж JPEG болгоно (сервер 2MB хүртэл хүлээн авна). */
export async function shrinkImage(file: Blob, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.85, 0.7, 0.55]) {
    const b: Blob = await new Promise((r) => c.toBlob((x) => r(x!), "image/jpeg", q));
    if (b.size < 1.9 * 1024 * 1024) return b;
  }
  throw new Error("Зураг хэт том байна");
}

export const ops = {
  // ачилт
  shipments: () => A<Shipment[]>("GET", "/admin/shipments"),
  shipment: (id: string) => A<{ shipment: Shipment; parcels: Parcel[]; bills: PartnerBill[] }>("GET", "/admin/shipments/" + id),
  saveShipment: (s: Partial<Shipment>) =>
    s.id ? A<Shipment>("PUT", "/admin/shipments/" + s.id, s) : A<Shipment>("POST", "/admin/shipments", s),
  shipmentParcels: (id: string, codes: string[], remove = false) =>
    A<{ updated: number; missing: string[] }>("POST", `/admin/shipments/${id}/parcels`, { codes, remove }),
  addBill: (id: string, b: Omit<PartnerBill, "id" | "created_at">) => A<PartnerBill>("POST", `/admin/shipments/${id}/bills`, b),
  deleteBill: (id: string, bill: string) => A<void>("DELETE", `/admin/shipments/${id}/bills/${bill}`),
  shipmentReport: () => A<ShipmentReportRow[]>("GET", "/admin/reports/shipments"),

  // агуулах
  shelfSuggest: (customerId: string, branchId: string) => A<{ shelf: string }>("GET", `/admin/shelf-suggest?customer_id=${encodeURIComponent(customerId)}&branch_id=${encodeURIComponent(branchId)}`),
  photos: (parcelId: string) => A<Photo[]>("GET", `/admin/parcels/${parcelId}/photos`),
  uploadPhoto: async (parcelId: string, file: Blob) => A<Photo[]>("POST", `/admin/parcels/${parcelId}/photos`, undefined, await shrinkImage(file)),
  deletePhoto: (parcelId: string, photoId: string) => A<Photo[]>("DELETE", `/admin/parcels/${parcelId}/photos/${photoId}`),
  resolvePickup: (tok: string) => A<Profile>("POST", "/admin/pickup/resolve", { token: tok }),

  // түрийвч, төлбөр
  wallet: (customerId: string) => A<Wallet>("GET", `/admin/customers/${customerId}/wallet`),
  walletAdjust: (customerId: string, amount: number, reason: string, note: string) =>
    A<Wallet>("POST", `/admin/customers/${customerId}/wallet`, { amount, reason, note }),
  payWallet: (customer_id: string, parcel_ids: string[], promo_code?: string) =>
    A<Payment>("POST", "/admin/payments/wallet", { customer_id, parcel_ids, promo_code: promo_code || undefined }),
  promoCheck: (customer_id: string, parcel_ids: string[], code: string) =>
    A<{ total: number; discount: number; amount: number }>("POST", "/admin/promo-check", { customer_id, parcel_ids, code }),
  retryEbarimt: (paymentId: string) => A<Payment>("POST", `/admin/payments/${paymentId}/ebarimt`),

  // хүргэлт, гомдол, түнш
  deliveries: () => A<Delivery[]>("GET", "/admin/deliveries"),
  updateDelivery: (id: string, p: { status: DeliveryStatus; driver: string; fee_paid: boolean; carrier?: string; waybill?: string; fee?: number }) =>
    A<Delivery>("PATCH", "/admin/deliveries/" + id, p),
  claims: () => A<Claim[]>("GET", "/admin/claims"),
  updateClaim: (id: string, p: { status: ClaimStatus; resolution: string; compensation: number }) => A<Claim>("PATCH", "/admin/claims/" + id, p),
  partners: () => A<Partner[]>("GET", "/admin/partners"),
  savePartner: (p: { id?: string; name: string; route_id: string; active?: boolean; rotate?: boolean }) =>
    p.id
      ? A<{ partner: Partner; api_key: string }>("PUT", "/admin/partners/" + p.id, p)
      : A<{ partner: Partner; api_key: string }>("POST", "/admin/partners", p),

  // касс
  cashCurrent: () => A<CashShift>("GET", "/admin/cash/current"),
  cashClose: (counted_cash: number, note: string) => A<CashClosing>("POST", "/admin/cash/close", { counted_cash, note }),
  cashClosings: () => A<CashClosing[]>("GET", "/admin/cash/closings"),

  // хөнгөлөлт
  promos: () => A<Promo[]>("GET", "/admin/promos"),
  savePromo: (p: Promo, isNew: boolean) => isNew ? A<Promo>("POST", "/admin/promos", p) : A<Promo>("PUT", "/admin/promos/" + encodeURIComponent(p.code), p),

  // зардал, ашиг
  expenses: (month: string) => A<Expense[]>("GET", "/admin/expenses?month=" + month),
  createExpense: (e: { spent_on: string; category: string; amount: number; note: string; branch_id?: string | null; shipment_id?: string | null }) =>
    A<Expense>("POST", "/admin/expenses", e),
  deleteExpense: (id: string) => A<void>("DELETE", "/admin/expenses/" + id),
  pnl: (month: string) => A<PnL>("GET", "/admin/reports/pnl?month=" + month),

  // нэгтгэх
  consolidations: () => A<Consolidation[]>("GET", "/admin/consolidations"),
  completeConsolidation: (id: string, p: { track_code?: string; weight_kg: number; length_cm?: number | null; width_cm?: number | null; height_cm?: number | null; admin_note?: string }) =>
    A<Parcel>("POST", `/admin/consolidations/${id}/complete`, p),
  cancelConsolidation: (id: string, admin_note: string) => A<Consolidation>("POST", `/admin/consolidations/${id}/cancel`, { admin_note }),
};

/** Харилцагчийн талын нэмэлт API (/my/*) */
export const myOps = {
  terms: (): Promise<OpsSettings> => isMock
    ? Promise.resolve({
      storage_free_days: 14, storage_fee_per_day: 500, delivery_fee: 5000, referral_bonus: 2000, province_fee: 10000,
      insurance_pct: 2, insurance_min: 2000, consolidation_fee: 3000, prohibited_items: DEFAULT_PROHIBITED,
    })
    : fetch(BASE + "/public/ops").then((r) => r.json()),
  legal: (): Promise<Legal> => isMock
    ? Promise.resolve({ terms: "", privacy: "" })
    : fetch(BASE + "/public/legal").then((r) => r.json()).then((r) => r.legal ?? r),
  webPushKey: (): Promise<string> => isMock
    ? Promise.resolve("")
    : fetch(BASE + "/public/webpush-key").then((r) => r.json()).then((r) => r.key ?? ""),
  payments: () => C<Payment[]>("GET", "/my/payments"),
  wallet: () => C<Wallet>("GET", "/my/wallet"),
  payWallet: (parcel_ids: string[], promo_code?: string) => C<Payment>("POST", "/my/pay-wallet", { parcel_ids, promo_code: promo_code || undefined }),
  promoCheck: (code: string, parcel_ids: string[]) => C<{ total: number; discount: number; amount: number }>("POST", "/my/promo-check", { code, parcel_ids }),
  photos: (parcelId: string) => C<Photo[]>("GET", `/my/parcels/${parcelId}/photos`),
  pickupToken: () => C<{ token: string; expires_at: string }>("GET", "/my/pickup-token"),
  deliveries: () => C<Delivery[]>("GET", "/my/deliveries"),
  requestDelivery: (p: { parcel_ids: string[]; address: string; phone: string; note: string; kind: "ub" | "province"; province: string }) =>
    C<Delivery>("POST", "/my/deliveries", p),
  cancelDelivery: (id: string) => C<Delivery>("POST", `/my/deliveries/${id}/cancel`),
  claims: () => C<Claim[]>("GET", "/my/claims"),
  createClaim: (p: { parcel_id: string | null; type: ClaimType; description: string }) => C<Claim>("POST", "/my/claims", p),
  inbox: () => C<{ items: InboxItem[]; unread: number }>("GET", "/my/inbox"),
  inboxRead: (p: { ids?: number[]; all?: boolean }) => C<void>("POST", "/my/inbox/read", p),
  insurance: (parcelId: string, declared_value: number, insured: boolean) =>
    C<Parcel>("PUT", `/my/parcels/${parcelId}/insurance`, { declared_value, insured }),
  consolidations: () => C<Consolidation[]>("GET", "/my/consolidations"),
  requestConsolidation: (parcel_ids: string[], note: string) => C<Consolidation>("POST", "/my/consolidations", { parcel_ids, note }),
  cancelConsolidation: (id: string) => C<Consolidation>("POST", `/my/consolidations/${id}/cancel`),
  messengerCode: () => C<{ code: string; page: string; enabled: boolean }>("POST", "/my/messenger-code", {}),
  messengerUnlink: () => C<void>("DELETE", "/my/messenger"),
  pushToken: (tokenValue: string, platform: "web" | "expo") => C<void>("POST", "/my/push-token", { token: tokenValue, platform }),
};

export const DEFAULT_PROHIBITED = [
  "Зэвсэг, сум, тэсрэх бодис", "Хар тамхи, мансууруулах бодис", "Шатамхай шингэн, хий (бензин, сав дахь хий)",
  "Литийн задгай батарей, пауэр банк (тусгай зөвшөөрөлгүй)", "Мөнгөн тэмдэгт, үнэт цаас", "Амьд амьтан, ургамал",
  "Хуурамч (брэндийн дуураймал) бараа", "Эм, тариа (зөвшөөрөлгүй)",
].join("\n");
export const CONSOLIDATION_STATUS: Record<string, string> = { requested: "Хүлээгдэж буй", done: "Нэгтгэсэн", cancelled: "Цуцалсан" };

export const DELIVERY_STATUS: Record<DeliveryStatus, string> = {
  requested: "Хүсэлт ирсэн",
  assigned: "Жолооч оноосон",
  out: "Хүргэлтэд гарсан",
  delivered: "Хүргэсэн",
  cancelled: "Цуцалсан",
};
export const CLAIM_TYPE: Record<ClaimType, string> = {
  damaged: "Эвдэрсэн",
  missing: "Дутуу / алга болсон",
  wrong: "Буруу бараа",
  late: "Удаашрал",
  other: "Бусад",
};
export const CLAIM_STATUS: Record<ClaimStatus, string> = {
  open: "Шинэ",
  reviewing: "Шалгаж байна",
  resolved: "Шийдвэрлэсэн",
  rejected: "Татгалзсан",
};
export const WALLET_REASON: Record<string, string> = {
  refund: "Буцаалт",
  adjust: "Залруулга",
  compensation: "Нөхөн төлбөр",
  topup: "Цэнэглэлт",
  payment: "Төлбөр",
  referral: "Урилгын урамшуулал",
};
export const EBARIMT_STATUS: Record<string, string> = {
  "": "—",
  skipped: "Тохируулаагүй",
  pending: "Илгээж байна",
  issued: "Гарсан",
  failed: "Алдаа",
};
