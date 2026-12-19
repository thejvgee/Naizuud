// Серверийн (Go API) хаягийг тодорхойлох.
// Дараалал: 1) апп дотор гараар оруулсан хаяг, 2) вэб сайтын /app-config.json (админ API хаягаа
// солиход апп дахин build хийх шаардлагагүй), 3) build хийхэд тавьсан EXPO_PUBLIC_API_URL.
import * as SecureStore from "expo-secure-store";

const OVERRIDE_KEY = "nz_api_override";
const CACHE_KEY = "nz_api_cached";

export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? "").replace(/\/+$/, "");
const BAKED_API = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

let current = "";
export const apiBase = () => current;

export function cleanUrl(raw: string): string | null {
  const s = raw.trim().replace(/\/+$/, "");
  if (!s) return null;
  try {
    const u = new URL(s.includes("://") ? s : "https://" + s);
    // Нууц мэдээлэл дамждаг тул зөвхөн HTTPS
    if (u.protocol !== "https:") return null;
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error("timeout")), ms); })]);
  } finally {
    if (t) clearTimeout(t);
  }
}

async function remoteConfig(): Promise<string | null> {
  if (!WEB_URL) return null;
  try {
    const r = await withTimeout(fetch(WEB_URL + "/app-config.json", { headers: { "Cache-Control": "no-cache" } }), 5000);
    if (!r.ok) return null;
    const j = (await r.json()) as { api_url?: string };
    return j.api_url ? cleanUrl(j.api_url) : null;
  } catch {
    return null;
  }
}

export interface ApiSource { url: string; source: "manual" | "remote" | "cached" | "build" | "none" }

/** Апп эхлэхэд нэг удаа дуудна */
export async function resolveApi(): Promise<ApiSource> {
  const manual = await SecureStore.getItemAsync(OVERRIDE_KEY).catch(() => null);
  if (manual) { current = manual; return { url: manual, source: "manual" }; }
  const remote = await remoteConfig();
  if (remote) {
    current = remote;
    SecureStore.setItemAsync(CACHE_KEY, remote).catch(() => {});
    return { url: remote, source: "remote" };
  }
  const cached = await SecureStore.getItemAsync(CACHE_KEY).catch(() => null);
  if (cached) { current = cached; return { url: cached, source: "cached" }; }
  if (BAKED_API) { current = BAKED_API; return { url: BAKED_API, source: "build" }; }
  current = "";
  return { url: "", source: "none" };
}

export async function setManualApi(url: string | null) {
  if (url) {
    await SecureStore.setItemAsync(OVERRIDE_KEY, url);
    current = url;
  } else {
    await SecureStore.deleteItemAsync(OVERRIDE_KEY);
    await resolveApi();
  }
}

/** Сервер ажиллаж байгаа эсэхийг шалгах */
export async function ping(url: string): Promise<boolean> {
  try {
    const r = await withTimeout(fetch(url + "/health"), 15000);
    return r.ok;
  } catch {
    return false;
  }
}
