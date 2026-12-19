"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, isMock, token } from "@/lib/api";
import { Button, Field, Input } from "@/components/ui";

type Step = "login" | "totp" | "change";

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [step, setStep] = useState<Step>("login");
  const [changeToken, setChangeToken] = useState("");
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const done = (t: string) => { token.set(t); router.replace("/admin"); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (step === "change") {
        if (pw1 !== pw2) throw new Error("Шинэ нууц үг хоёр удаа ижил бичигдээгүй байна");
        const r = await api.staffPassword({ change_token: changeToken, new_password: pw1 });
        done(r.token);
        return;
      }
      const r = await api.staffLogin(username, password, step === "totp" ? totp : undefined);
      if (r.password_change_required) { setChangeToken(r.change_token); setStep("change"); return; }
      done(r.token);
    } catch (e) {
      if (e instanceof ApiError && e.data.totp_required) {
        if (step === "totp") setErr(e.message);
        setStep("totp"); setTotp("");
      } else setErr((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-brand-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-panel p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-xl font-extrabold text-white">Н</span>
          <div><b className="block text-lg">Найзууд Карго</b><span className="text-sm text-mut">Ажилтны нэвтрэлт</span></div>
        </div>

        {step === "login" && (
          <div className="grid gap-3">
            <Field label="Нэвтрэх нэр"><Input autoFocus autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
            <Field label="Нууц үг"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </div>
        )}
        {step === "totp" && (
          <Field label="Баталгаажуулах аппын 6 оронтой код" hint="Google Authenticator, Microsoft Authenticator гэх мэт">
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))} className="text-center font-mono text-xl tracking-[0.5em]" />
          </Field>
        )}
        {step === "change" && (
          <div className="grid gap-3">
            <p className="rounded-lg bg-accent/10 p-3 text-sm">Анхны нэвтрэлт. Цааш үргэлжлүүлэхийн тулд өөрийн шинэ нууц үгийг тавина уу. Дараа нь хуучин нууц үг ажиллахаа больно.</p>
            <Field label="Шинэ нууц үг" hint="Дор хаяж 10 тэмдэгт, үсэг ба тоо орсон. «admin», нэвтрэх нэрээ оруулж болохгүй.">
              <Input autoFocus type="password" autoComplete="new-password" value={pw1} onChange={(e) => setPw1(e.target.value)} />
            </Field>
            <Field label="Шинэ нууц үг (дахин)"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          </div>
        )}

        {err && <p className="mt-3 text-sm text-red-600" role="alert">{err}</p>}
        <Button className="mt-5 h-11 w-full" disabled={busy}>{step === "change" ? "Хадгалаад нэвтрэх" : "Нэвтрэх"}</Button>
        {step !== "login" && (
          <button type="button" className="mt-3 w-full text-sm text-mut underline" onClick={() => { setStep("login"); setErr(""); setPassword(""); }}>Буцах</button>
        )}
        {step === "login" && (
          <p className="mt-4 text-xs text-mut">
            Анх удаа: нэвтрэх нэр <b>admin</b>, нууц үг <b>admin</b>. Нэвтэрмэгц шинэ нууц үг тавиулна.
            {isMock && " Туршилтын горим: өгөгдөл зөвхөн энэ хөтөчид хадгалагдана."}
          </p>
        )}
      </form>
    </div>
  );
}
