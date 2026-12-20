"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Boxes, ScanBarcode, ShieldCheck, Truck } from "lucide-react";
import { api, ApiError, isMock, token } from "@/lib/api";
import { Button, Field, Input, PasswordInput } from "@/components/ui";

type Step = "login" | "totp" | "change";
const REMEMBER = "nz_login_user";

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [totp, setTotp] = useState("");
  const [step, setStep] = useState<Step>("login");
  const [changeToken, setChangeToken] = useState("");
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (token.get()) { router.replace("/admin"); return; }
    try { const u = localStorage.getItem(REMEMBER); if (u) setUsername(u); } catch {}
  }, [router]);

  const done = (t: string) => {
    try { if (remember) localStorage.setItem(REMEMBER, username.trim()); else localStorage.removeItem(REMEMBER); } catch {}
    token.set(t); router.replace("/admin");
  };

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
      const r = await api.staffLogin(username.trim(), password, step === "totp" ? totp : undefined);
      if (r.password_change_required) { setChangeToken(r.change_token); setStep("change"); return; }
      done(r.token);
    } catch (e) {
      if (e instanceof ApiError && e.data.totp_required) {
        if (step === "totp") setErr(e.message);
        setStep("totp"); setTotp("");
      } else setErr((e as Error).message === "Failed to fetch" ? "Сервертэй холбогдсонгүй. Интернэтээ шалгаад дахин оролдоно уу." : (e as Error).message);
    } finally { setBusy(false); }
  };

  const back = () => { setStep("login"); setErr(""); setPassword(""); };
  const canSubmit = step === "login" ? !!username.trim() && !!password : step === "totp" ? totp.length === 6 : !!pw1 && !!pw2;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <title>Нэвтрэх · Найзууд Карго</title>
      {/* Брэнд тал */}
      <aside className="relative hidden overflow-hidden bg-brand-900 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-accent/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-[28rem] w-[28rem] rounded-full bg-blue-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-xl font-extrabold shadow-lg shadow-accent/30">Н</span>
          <div><b className="block text-lg">Найзууд Карго</b><span className="text-sm text-blue-200">Удирдлагын систем</span></div>
        </div>
        <div className="relative my-auto max-w-md">
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight">Ачаа бүрийг<br />нэг дороос хянана.</h1>
          <p className="mt-4 text-blue-100/80">Хүлээн авах, ачилт, олголт, төлбөр, тайлан — бүгд нэг системд.</p>
          <ul className="mt-8 grid gap-4">
            {[
              { i: ScanBarcode, t: "Сканнераар хүлээн авах, шошго хэвлэх" },
              { i: Truck, t: "Ачилт, хүргэлт, олголтыг бодит цагт" },
              { i: Boxes, t: "Олон чиглэл, олон салбар" },
              { i: ShieldCheck, t: "2FA, үйлдлийн лог, эрхийн хяналт" },
            ].map(({ i: I, t }) => (
              <li key={t} className="flex items-center gap-3 text-sm text-blue-50">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10"><I size={18} className="text-accent" /></span>{t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-200/60">© {new Date().getFullYear()} Найзууд Карго</p>
      </aside>

      {/* Маягт */}
      <main className="grid place-items-center bg-bg p-5">
        <form onSubmit={submit} className="nz-fade w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-xl font-extrabold text-white">Н</span>
            <div><b className="block text-lg">Найзууд Карго</b><span className="text-sm text-mut">Удирдлагын систем</span></div>
          </div>

          <h2 className="text-2xl font-extrabold tracking-tight">
            {step === "login" ? "Тавтай морил 👋" : step === "totp" ? "Баталгаажуулах код" : "Шинэ нууц үг тавих"}
          </h2>
          <p className="mt-1 mb-6 text-sm text-mut">
            {step === "login" ? "Ажилтны нэвтрэх нэр, нууц үгээ оруулна уу."
              : step === "totp" ? "Утасныхаа баталгаажуулах аппад гарсан 6 оронтой кодыг оруулна уу."
              : "Анхны нэвтрэлт. Өөрийн нууц үгийг тавина уу."}
          </p>

          {step === "login" && (
            <div className="grid gap-4">
              <Field label="Нэвтрэх нэр">
                <Input autoFocus={!username} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="жишээ: admin"
                  value={username} onChange={(e) => setUsername(e.target.value)} />
              </Field>
              <Field label="Нууц үг">
                <PasswordInput autoFocus={!!username} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-mut select-none">
                <input type="checkbox" className="h-4 w-4 accent-brand" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Нэвтрэх нэрийг сана
              </label>
            </div>
          )}
          {step === "totp" && (
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} placeholder="000000" aria-label="6 оронтой код"
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))} className="h-14 text-center font-mono text-2xl tracking-[0.5em]" />
          )}
          {step === "change" && (
            <div className="grid gap-4">
              <Field label="Шинэ нууц үг" hint="Дор хаяж 4 тэмдэгт.">
                <PasswordInput autoFocus autoComplete="new-password" value={pw1} onChange={(e) => setPw1(e.target.value)} />
              </Field>
              <Field label="Шинэ нууц үг (дахин)">
                <PasswordInput autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </Field>
              {pw2 && pw1 !== pw2 && <span className="-mt-2 text-xs text-red-600">Хоёр нууц үг таарахгүй байна</span>}
            </div>
          )}

          {err && (
            <div className="nz-up mt-4 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300" role="alert">
              <AlertCircle size={18} className="mt-px shrink-0" />{err}
            </div>
          )}
          <Button size="lg" className="mt-6 w-full" loading={busy} disabled={!canSubmit}>
            {step === "change" ? "Хадгалаад нэвтрэх" : step === "totp" ? "Баталгаажуулах" : "Нэвтрэх"}
          </Button>
          {step !== "login" && (
            <button type="button" className="mx-auto mt-4 flex items-center gap-1.5 text-sm font-medium text-mut hover:text-ink" onClick={back}>
              <ArrowLeft size={16} />Буцах
            </button>
          )}
          {step === "login" && (
            <p className="mt-6 rounded-xl bg-muted/70 p-3 text-xs leading-relaxed text-mut">
              Анх удаа: нэвтрэх нэр <b className="text-ink">admin</b>, нууц үг <b className="text-ink">admin</b>. Нэвтэрмэгц өөрийн нууц үгийг тавиулна.
              {isMock && " Туршилтын горим: өгөгдөл зөвхөн энэ хөтөчид хадгалагдана."}
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
