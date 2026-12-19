// Харилцагчийн вэбийн API (Go-ийн /public/*, /my/* route-ууд)
import type { Branch, Parcel, ParcelEvent, Profile, Route, Settings } from "./types";
import { ApiError } from "./errors";
import { mockSite } from "./mock";

export type TrackResult =
  | { state: "mine"; parcel: Parcel }
  | { state: "unclaimed"; route_id: string }
  | { state: "not_found" };

export interface PayInvoice {
  payment_id: string;
  invoice_id: string;
  qr_text: string;
  qr_image?: string;
  urls?: { name: string; link: string; logo?: string }[] | null;
  amount: number;
}

export interface SiteApi {
  requestOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, code: string, ref?: string): Promise<{ token: string; profile: Profile }>;
  me(): Promise<Profile>;
  routes(): Promise<Route[]>;
  branches(): Promise<Branch[]>;
  company(): Promise<Settings["company"]>;
  myRoutes(): Promise<Route[]>;
  myParcels(): Promise<Parcel[]>;
  myEvents(id: string): Promise<ParcelEvent[]>;
  track(code: string): Promise<TrackResult>;
  register(p: { track_code: string; route_id: string; note: string }): Promise<Parcel>;
  remove(id: string): Promise<void>;
  saveProfile(p: { name: string; branch_id: string | null }): Promise<Profile>;
  pay(parcel_ids: string[], promo_code?: string): Promise<PayInvoice>;
  paymentStatus(id: string): Promise<"pending" | "paid" | "failed" | "refunded">;
  devPay(id: string): Promise<void>;
}

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const KEY = "nz_ctoken"; // админы токеноос тусдаа

export const siteToken = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(KEY)),
  set: (t: string) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const t = siteToken.get();
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error || msg; } catch {}
    if (res.status === 401) siteToken.clear();
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const httpSite: SiteApi = {
  requestOtp: (phone) => call("POST", "/auth/otp", { phone }),
  verifyOtp: (phone, code, ref) => call("POST", "/auth/verify", { phone, code, ref }),
  me: () => call("GET", "/me"),
  routes: () => call("GET", "/public/routes"),
  branches: () => call("GET", "/public/branches"),
  company: () => call("GET", "/public/company"),
  myRoutes: () => call("GET", "/my/routes"),
  myParcels: () => call("GET", "/my/parcels"),
  myEvents: (id) => call("GET", `/my/parcels/${id}/events`),
  track: (code) => call("GET", "/my/track/" + encodeURIComponent(code)),
  register: (p) => call("POST", "/my/parcels", p),
  remove: (id) => call("DELETE", "/my/parcels/" + id),
  saveProfile: (p) => call("PUT", "/my/profile", p),
  pay: (parcel_ids, promo_code) => call("POST", "/my/pay", { parcel_ids, promo_code: promo_code || undefined }),
  paymentStatus: (id) => call<{ status: "pending" | "paid" }>("GET", "/my/payments/" + id).then((r) => r.status),
  devPay: (id) => call("POST", `/dev/qpay/${id}/pay`),
};

export const siteApi: SiteApi = process.env.NEXT_PUBLIC_API_MODE === "http" ? httpSite : mockSite;
