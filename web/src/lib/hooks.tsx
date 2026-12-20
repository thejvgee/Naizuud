"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import type { Branch, Profile, Route, RouteStatus } from "./types";

/** Энгийн өгөгдөл ачаалах hook */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const ref = useRef(fn);
  ref.current = fn;
  const reload = useCallback(() => {
    setLoading(true);
    return ref.current()
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, deps);
  return { data, error, loading, reload, setData };
}

/** Чиглэл, салбар, харилцагчийн лавлах — бүх хуудсанд хэрэгтэй */
interface Lookup {
  routes: Route[];
  branches: Branch[];
  customers: Profile[];
  route: (id: string | null | undefined) => Route | undefined;
  status: (id: string | null | undefined) => (RouteStatus & { route: Route }) | undefined;
  branch: (id: string | null | undefined) => Branch | undefined;
  customer: (id: string | null | undefined) => Profile | undefined;
  refresh: () => void;
}
const Ctx = createContext<Lookup | null>(null);

export function LookupProvider({ children }: { children: ReactNode }) {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [customers, setCustomers] = useState<Profile[]>([]);
  const refresh = useCallback(() => {
    api.listRoutes().then(setRoutes);
    api.listBranches().then(setBranches);
    api.listProfiles("customer").then(setCustomers);
  }, []);
  useEffect(refresh, [refresh]);
  const value = useMemo<Lookup>(() => {
    const rm = new Map(routes.map((r) => [r.id, r]));
    const sm = new Map(routes.flatMap((r) => r.statuses.map((s) => [s.id, { ...s, route: r }] as const)));
    const bm = new Map(branches.map((b) => [b.id, b]));
    const cm = new Map(customers.map((c) => [c.id, c]));
    return {
      routes, branches, customers, refresh,
      route: (id) => (id ? rm.get(id) : undefined),
      status: (id) => (id ? sm.get(id) : undefined),
      branch: (id) => (id ? bm.get(id) : undefined),
      customer: (id) => (id ? cm.get(id) : undefined),
    };
  }, [routes, branches, customers, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useLookup = () => useContext(Ctx)!;

/** Жижиг мэдэгдэл */
type ToastFn = (msg: string, tone?: "ok" | "err") => void;
const ToastCtx = createContext<ToastFn>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; tone: "ok" | "err"; k: number } | null>(null);
  const show = useCallback<ToastFn>((msg, tone = "ok") => setT({ msg, tone, k: Date.now() }), []);
  useEffect(() => { if (!t) return; const h = setTimeout(() => setT(null), t.tone === "err" ? 5000 : 2800); return () => clearTimeout(h); }, [t]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
          <div key={t.k} role={t.tone === "err" ? "alert" : "status"} onClick={() => setT(null)}
            className={`nz-up pointer-events-auto flex max-w-md cursor-pointer items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-2xl ${t.tone === "err" ? "bg-red-600" : "bg-ink-strong"}`}>
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${t.tone === "err" ? "bg-white/20" : "bg-emerald-500"}`}>{t.tone === "err" ? "!" : "✓"}</span>
            {t.msg}
          </div>
        </div>
      )}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
