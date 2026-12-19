// Үйл ажиллагааны нэмэлт боломжууд: ачилт, зураг, түрийвч, хүргэлт, гомдол, түнш, И-баримт.
// Эдгээр нь зөвхөн Go API-тай (NEXT_PUBLIC_API_MODE=http) ажиллана. Туршилтын горимд
// жагсаалт хоосон буцаж, өөрчлөх үйлдэл ойлгомжтой алдаа өгнө.
import type {
  Claim, ClaimStatus, OpsSettings, ClaimType, Delivery, DeliveryStatus, Parcel, Partner, PartnerBill, Payment,
  Photo, Profile, Shipment, ShipmentReportRow, Wallet,
} from "./types";
import { ApiError, isMock, token } from "./api";
import { siteToken } from "./site-api";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const MOCK_MSG = "Туршилтын горимд энэ боломж ажиллахгүй. Go API-тай (NEXT_PUBLIC_API_MODE=http) ажиллуулна уу.";

async function req<T>(tok: string | null, method: string, path: string, body?: unknown, raw?: Blob): Promise<T> {
  if (isMock) {
    if (method === "GET") return (path.includes("wallet") ? { balance: 0, transactions: [] } : []) as T;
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
  payWallet: (customer_id: string, parcel_ids: string[]) => A<Payment>("POST", "/admin/payments/wallet", { customer_id, parcel_ids }),
  retryEbarimt: (paymentId: string) => A<Payment>("POST", `/admin/payments/${paymentId}/ebarimt`),

  // хүргэлт, гомдол, түнш
  deliveries: () => A<Delivery[]>("GET", "/admin/deliveries"),
  updateDelivery: (id: string, p: { status: DeliveryStatus; driver: string; fee_paid: boolean }) => A<Delivery>("PATCH", "/admin/deliveries/" + id, p),
  claims: () => A<Claim[]>("GET", "/admin/claims"),
  updateClaim: (id: string, p: { status: ClaimStatus; resolution: string; compensation: number }) => A<Claim>("PATCH", "/admin/claims/" + id, p),
  partners: () => A<Partner[]>("GET", "/admin/partners"),
  savePartner: (p: { id?: string; name: string; route_id: string; active?: boolean; rotate?: boolean }) =>
    p.id
      ? A<{ partner: Partner; api_key: string }>("PUT", "/admin/partners/" + p.id, p)
      : A<{ partner: Partner; api_key: string }>("POST", "/admin/partners", p),
};

/** Харилцагчийн талын нэмэлт API (/my/*) */
export const myOps = {
  terms: (): Promise<OpsSettings> => isMock
    ? Promise.resolve({ storage_free_days: 14, storage_fee_per_day: 500, delivery_fee: 5000, referral_bonus: 2000 })
    : fetch(BASE + "/public/ops").then((r) => r.json()),
  payments: () => C<Payment[]>("GET", "/my/payments"),
  wallet: () => C<Wallet>("GET", "/my/wallet"),
  payWallet: (parcel_ids: string[]) => C<Payment>("POST", "/my/pay-wallet", { parcel_ids }),
  photos: (parcelId: string) => C<Photo[]>("GET", `/my/parcels/${parcelId}/photos`),
  pickupToken: () => C<{ token: string; expires_at: string }>("GET", "/my/pickup-token"),
  deliveries: () => C<Delivery[]>("GET", "/my/deliveries"),
  requestDelivery: (p: { parcel_ids: string[]; address: string; phone: string; note: string }) => C<Delivery>("POST", "/my/deliveries", p),
  cancelDelivery: (id: string) => C<Delivery>("POST", `/my/deliveries/${id}/cancel`),
  claims: () => C<Claim[]>("GET", "/my/claims"),
  createClaim: (p: { parcel_id: string | null; type: ClaimType; description: string }) => C<Claim>("POST", "/my/claims", p),
};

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
