"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { siteApi, siteToken } from "@/lib/site-api";
import type { Profile } from "@/lib/types";
import { normPhone } from "@/lib/format";
import { Button, Dialog, Field, Input } from "@/components/ui";

interface Session {
  me: Profile | null;
  ready: boolean;
  /** Нэвтэрсэн бол шууд, үгүй бол нэвтрэх цонх нээж амжилттай болсны дараа fn-ийг дуудна */
  requireLogin: (fn?: () => void) => void;
  logout: () => void;
  setMe: (p: Profile) => void;
}
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const after = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    // ?ref=NZ1001 урилгын холбоос: бүртгүүлэх хүртэл хадгална
    const ref = new URLSearchParams(location.search).get("ref");
    if (ref && /^NZ\d{3,}$/i.test(ref)) try { localStorage.setItem("nz_ref", ref.toUpperCase()); } catch {}
    if (!siteToken.get()) { setReady(true); return; }
    siteApi.me().then(setMe).catch(() => siteToken.clear()).finally(() => setReady(true));
  }, []);

  const requireLogin = useCallback((fn?: () => void) => {
    if (me) fn?.();
    else { after.current = fn; setOpen(true); }
  }, [me]);
  const logout = useCallback(() => { siteToken.clear(); setMe(null); }, []);

  return (
    <Ctx.Provider value={{ me, ready, requireLogin, logout, setMe }}>
      {children}
      <LoginDialog open={open} onClose={() => setOpen(false)} onDone={(p) => { setMe(p); setOpen(false); setTimeout(() => after.current?.(), 0); }} />
    </Ctx.Provider>
  );
}

function LoginDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (p: Profile) => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async () => {
    setErr("");
    if (normPhone(phone).length !== 8) return setErr("Утасны дугаараа 8 оронтойгоор оруулна уу");
    setBusy(true);
    try { await siteApi.requestOtp(phone); setStep("code"); setWait(60); setCode(""); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    setErr(""); setBusy(true);
    try {
      let ref: string | undefined;
      try { ref = localStorage.getItem("nz_ref") ?? undefined; } catch {}
      const r = await siteApi.verifyOtp(phone, code, ref);
      try { localStorage.removeItem("nz_ref"); } catch {}
      siteToken.set(r.token);
      setStep("phone");
      onDone(r.profile);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Нэвтрэх">
      <form onSubmit={(e) => { e.preventDefault(); if (step === "phone") send(); else verify(); }} className="grid gap-4">
        <p className="text-sm text-mut">Утасны дугаараараа нэвтэрнэ. Анх удаа бол автоматаар бүртгэгдэж, танд <b className="text-ink">NZ</b> код олгогдоно.</p>
        {step === "phone" ? (
          <Field label="Утасны дугаар"><Input id="login-phone" autoFocus inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9911 2233" className="h-12 text-lg" /></Field>
        ) : (
          <Field label={`${normPhone(phone)} дугаарт SMS-ээр ирсэн 6 оронтой код`}>
            <Input id="login-code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-12 text-center font-mono text-2xl tracking-[0.4em]" />
          </Field>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <Button className="h-12 text-base" variant="accent" disabled={busy || (step === "code" && code.length !== 6)}>{step === "phone" ? "Код авах" : "Нэвтрэх"}</Button>
        {step === "code" && (
          <div className="flex justify-between text-sm">
            <button type="button" className="text-mut underline" onClick={() => setStep("phone")}>Дугаар солих</button>
            <button type="button" className="text-mut underline disabled:no-underline disabled:opacity-60" disabled={wait > 0} onClick={send}>{wait ? `Дахин илгээх (${wait})` : "Дахин илгээх"}</button>
          </div>
        )}
      </form>
    </Dialog>
  );
}
