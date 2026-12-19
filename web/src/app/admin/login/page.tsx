"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, isMock, token } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";

export default function Login() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (step === "phone") { await api.requestOtp(phone); setStep("code"); }
      else {
        const r = await api.verifyOtp(phone, code);
        if (r.profile.role === "customer") throw new Error("Энэ дугаар ажилтны эрхгүй байна");
        token.set(r.token);
        router.replace("/admin");
      }
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-brand-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-panel p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-xl font-extrabold text-white">Н</span>
          <div><b className="block text-lg">Найзууд Карго</b><span className="text-sm text-mut">Ажилтны нэвтрэлт</span></div>
        </div>
        {step === "phone" ? (
          <Field label="Утасны дугаар"><Input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="99112233" /></Field>
        ) : (
          <Field label={`${phone} дугаарт ирсэн код`}><Input autoFocus inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="text-center font-mono text-xl tracking-[0.5em]" /></Field>
        )}
        {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
        <Button className="mt-5 h-11 w-full" disabled={busy}>{step === "phone" ? "Код авах" : "Нэвтрэх"}</Button>
        {step === "code" && <button type="button" className="mt-3 w-full text-sm text-mut underline" onClick={() => setStep("phone")}>Дугаар солих</button>}
        {isMock && <p className="mt-4 text-xs text-mut">Туршилтын горим: 99000001 (админ), дурын код.</p>}
      </form>
    </div>
  );
}
