// Апп-ын нийтлэг төлөв: серверийн хаяг, нэвтэрсэн хэрэглэгч, чиглэл, нөхцөл, ачаа, уншаагүй мэдэгдэл.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import { api, session, setUnauthorizedHandler } from "./api";
import { resolveApi, type ApiSource } from "./config";
import { registerPush, type PushState } from "./push";
import type { OpsSettings, Parcel, Profile, Route } from "./types";

interface Store {
  ready: boolean;
  api: ApiSource;
  me: Profile | null;
  routes: Route[];
  terms: OpsSettings | null;
  parcels: Parcel[] | null;
  unread: number;
  push: { state: PushState | "unknown"; detail?: string };
  setMe: (p: Profile | null) => void;
  setUnread: (n: number) => void;
  reload: () => Promise<void>;
  reloadUnread: () => void;
  login: (token: string, p: Profile) => Promise<void>;
  logout: () => Promise<void>;
  reconfigure: () => Promise<ApiSource>;
  enablePush: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [apiSrc, setApiSrc] = useState<ApiSource>({ url: "", source: "none" });
  const [me, setMe] = useState<Profile | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [terms, setTerms] = useState<OpsSettings | null>(null);
  const [parcels, setParcels] = useState<Parcel[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [push, setPush] = useState<Store["push"]>({ state: "unknown" });
  const meRef = useRef<Profile | null>(null);
  meRef.current = me;

  const reloadUnread = useCallback(() => {
    if (!meRef.current) return;
    api.inbox().then((r) => setUnread(r.unread)).catch(() => {});
  }, []);

  const reload = useCallback(async () => {
    if (!meRef.current) return;
    const [r, p] = await Promise.allSettled([api.myRoutes(), api.myParcels()]);
    if (r.status === "fulfilled") setRoutes(r.value);
    if (p.status === "fulfilled") setParcels(p.value);
    else throw p.reason;
    api.terms().then(setTerms).catch(() => {});
    reloadUnread();
  }, [reloadUnread]);

  const afterLogin = useCallback(async (p: Profile) => {
    meRef.current = p;
    setMe(p);
    reload().catch(() => {});
    // Зөвшөөрлийг аль хэдийн өгсөн бол чимээгүй бүртгэнэ; анх удаа бол Мэдэгдэл дэлгэцээс асууна
    registerPush(false).then(setPush);
  }, [reload]);

  const boot = useCallback(async () => {
    const src = await resolveApi();
    setApiSrc(src);
    const t = await session.load();
    if (src.url && t) {
      try { await afterLogin(await api.me()); }
      catch (e) {
        // Сүлжээгүй үед гаргахгүй; токен хүчингүй (401) бол api.ts цэвэрлэсэн
        if ((e as { status?: number }).status === 401) await session.clear();
      }
    }
    setReady(true);
  }, [afterLogin]);

  useEffect(() => { boot(); }, [boot]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      meRef.current = null;
      setMe(null);
      setParcels(null);
      router.replace("/login");
    });
  }, []);

  // Апп руу буцаж ороход шинэчлэх
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active" && meRef.current) { reload().catch(() => {}); }
    });
    return () => sub.remove();
  }, [reload]);

  const login = useCallback(async (token: string, p: Profile) => {
    await session.set(token);
    await afterLogin(p);
  }, [afterLogin]);

  const logout = useCallback(async () => {
    await session.clear();
    meRef.current = null;
    setMe(null);
    setParcels(null);
    setUnread(0);
  }, []);

  const reconfigure = useCallback(async () => {
    const src = await resolveApi();
    setApiSrc(src);
    return src;
  }, []);

  const enablePush = useCallback(async () => { setPush(await registerPush(true)); }, []);

  const value = useMemo<Store>(() => ({
    ready, api: apiSrc, me, routes, terms, parcels, unread, push,
    setMe, setUnread, reload, reloadUnread, login, logout, reconfigure, enablePush,
  }), [ready, apiSrc, me, routes, terms, parcels, unread, push, reload, reloadUnread, login, logout, reconfigure, enablePush]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Ачааны чиглэл, одоогийн төлөв */
export function statusOf(routes: Route[], p: Parcel) {
  const r = routes.find((x) => x.id === p.route_id);
  const idx = r?.statuses.findIndex((s) => s.id === p.status_id) ?? -1;
  return { r, idx, s: idx >= 0 ? r?.statuses[idx] : undefined };
}
