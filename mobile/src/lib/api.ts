// Go API-ийн харилцагчийн route-ууд (/auth, /public, /my). Вэбийн site-api + myOps-тэй ижил.
import * as SecureStore from "expo-secure-store";
import { apiBase } from "./config";
import { ApiError } from "./errors";
import type {
  Branch, Claim, ClaimType, Consolidation, Delivery, InboxItem, Legal, OpsSettings, Parcel, ParcelEvent, Payment,
  Photo, Profile, Route, Settings, Wallet,
} from "./types";

const TOKEN_KEY = "nz_ctoken";
let tokenCache: string | null = null;

export const session = {
  async load() { tokenCache = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null); return tokenCache; },
  get: () => tokenCache,
  async set(t: string) { tokenCache = t; await SecureStore.setItemAsync(TOKEN_KEY, t); },
  async clear() { tokenCache = null; await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}); },
};

/** 401 ирэхэд (токен хүчингүй) нэвтрэх рүү буцаах */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = apiBase();
  if (!base) throw new ApiError(0, "Серверийн хаяг тохируулаагүй байна");
  const t = tokenCache;
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(t ? { Authorization: `Bearer ${t}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Сервертэй холбогдож чадсангүй. Интернэтээ шалгана уу.");
  }
  if (!res.ok) {
    let msg = res.statusText || `Алдаа (${res.status})`;
    let data: Record<string, unknown> = {};
    try { data = await res.json(); msg = (data.error as string) || msg; } catch {}
    if (res.status === 401 && t && !path.startsWith("/auth")) { await session.clear(); onUnauthorized?.(); }
    if (res.status === 429) msg = "Хэт олон оролдлого. Түр хүлээгээд дахин оролдоно уу.";
    throw new ApiError(res.status, msg, data);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export type TrackResult =
  | { state: "mine"; parcel: Parcel }
  | { state: "unclaimed"; route_id: string }
  | { state: "not_found" };

export interface PayInvoice {
  payment_id: string;
  invoice_id: string;
  qr_text: string;
  qr_image?: string;
  urls?: { name: string; description?: string; link: string; logo?: string }[] | null;
  amount: number;
}

export const api = {
  // нэвтрэх
  requestOtp: (phone: string) => call<void>("POST", "/auth/otp", { phone }),
  verifyOtp: (phone: string, code: string, ref?: string) =>
    call<{ token: string; profile: Profile }>("POST", "/auth/verify", { phone, code, ref: ref || undefined }),
  me: () => call<Profile>("GET", "/me"),

  // нийтийн
  routes: () => call<Route[]>("GET", "/public/routes"),
  branches: () => call<Branch[]>("GET", "/public/branches"),
  company: () => call<Settings["company"]>("GET", "/public/company"),
  terms: () => call<OpsSettings>("GET", "/public/ops"),
  legal: () => call<Legal | { legal: Legal }>("GET", "/public/legal").then((r) => ("legal" in r ? r.legal : r)),

  // ачаа
  myRoutes: () => call<Route[]>("GET", "/my/routes"),
  myParcels: () => call<Parcel[]>("GET", "/my/parcels"),
  events: (id: string) => call<ParcelEvent[]>("GET", `/my/parcels/${id}/events`),
  photos: (id: string) => call<Photo[]>("GET", `/my/parcels/${id}/photos`),
  track: (code: string) => call<TrackResult>("GET", "/my/track/" + encodeURIComponent(code)),
  register: (p: { track_code: string; route_id: string; note: string }) => call<Parcel>("POST", "/my/parcels", p),
  remove: (id: string) => call<void>("DELETE", "/my/parcels/" + id),
  insurance: (id: string, declared_value: number, insured: boolean) =>
    call<Parcel>("PUT", `/my/parcels/${id}/insurance`, { declared_value, insured }),
  saveProfile: (p: { name: string; branch_id: string | null }) => call<Profile>("PUT", "/my/profile", p),

  // төлбөр
  pay: (parcel_ids: string[], promo_code?: string) => call<PayInvoice>("POST", "/my/pay", { parcel_ids, promo_code: promo_code || undefined }),
  paymentStatus: (id: string) => call<{ status: Payment["status"] }>("GET", "/my/payments/" + id).then((r) => r.status),
  devPay: (id: string) => call<void>("POST", `/dev/qpay/${id}/pay`),
  payments: () => call<Payment[]>("GET", "/my/payments"),
  wallet: () => call<Wallet>("GET", "/my/wallet"),
  payWallet: (parcel_ids: string[], promo_code?: string) => call<Payment>("POST", "/my/pay-wallet", { parcel_ids, promo_code: promo_code || undefined }),
  promoCheck: (code: string, parcel_ids: string[]) =>
    call<{ total: number; discount: number; amount: number }>("POST", "/my/promo-check", { code, parcel_ids }),

  // олгох QR, хүргэлт, гомдол, нэгтгэх
  pickupToken: () => call<{ token: string; expires_at: string }>("GET", "/my/pickup-token"),
  deliveries: () => call<Delivery[]>("GET", "/my/deliveries"),
  requestDelivery: (p: { parcel_ids: string[]; address: string; phone: string; note: string; kind: "ub" | "province"; province: string }) =>
    call<Delivery>("POST", "/my/deliveries", p),
  cancelDelivery: (id: string) => call<Delivery>("POST", `/my/deliveries/${id}/cancel`),
  claims: () => call<Claim[]>("GET", "/my/claims"),
  createClaim: (p: { parcel_id: string | null; type: ClaimType; description: string }) => call<Claim>("POST", "/my/claims", p),
  consolidations: () => call<Consolidation[]>("GET", "/my/consolidations"),
  requestConsolidation: (parcel_ids: string[], note: string) => call<Consolidation>("POST", "/my/consolidations", { parcel_ids, note }),
  cancelConsolidation: (id: string) => call<Consolidation>("POST", `/my/consolidations/${id}/cancel`),

  // мэдэгдэл
  inbox: () => call<{ items: InboxItem[]; unread: number }>("GET", "/my/inbox"),
  inboxRead: (p: { ids?: number[]; all?: boolean }) => call<void>("POST", "/my/inbox/read", p),
  pushToken: (token: string, platform: "expo" | "fcm" = "expo") => call<void>("POST", "/my/push-token", { token, platform }),
  messengerCode: () => call<{ code: string; page: string; enabled: boolean }>("POST", "/my/messenger-code", {}),
  messengerUnlink: () => call<void>("DELETE", "/my/messenger"),
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
