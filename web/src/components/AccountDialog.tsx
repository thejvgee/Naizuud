"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { api, token } from "@/lib/api";
import { useToast } from "@/lib/hooks";
import type { Profile } from "@/lib/types";
import { Badge, Button, Dialog, Field, Input, PasswordInput } from "./ui";

/** Ажилтны өөрийн бүртгэл: нууц үг солих, 2FA (Google Authenticator) */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [me, setMe] = useState<Profile | null>(null);
  const [oldPw, setOldPw] = useState("");
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [offPw, setOffPw] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.me().then(setMe).catch(() => {}); }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  };

  const changePw = () => run(async () => {
    if (pw1 !== pw2) throw new Error("Шинэ нууц үг хоёр удаа ижил бичигдээгүй байна");
    const r = await api.staffPassword({ old_password: oldPw, new_password: pw1 });
    token.set(r.token);
    setOldPw(""); setPw1(""); setPw2("");
    toast("Нууц үг солигдлоо");
  });
  const startTotp = () => run(async () => {
    const s = await api.totpSetup();
    setSetup({ ...s, qr: await QRCode.toDataURL(s.uri, { margin: 1, width: 360 }) });
  });
  const enableTotp = () => run(async () => {
    setMe(await api.totpEnable(code));
    setSetup(null); setCode("");
    toast("2FA асаалаа. Дараагийн нэвтрэлтээс код асууна.");
  });
  const disableTotp = () => run(async () => {
    setMe(await api.totpDisable(offPw));
    setOffPw("");
    toast("2FA унтраалаа");
  });

  return (
    <Dialog open onClose={onClose} title="Миний бүртгэл" wide>
      {me && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="grid content-start gap-3">
            <h3 className="font-bold">Нууц үг солих</h3>
            <p className="text-sm text-mut">Нэвтрэх нэр: <b className="text-ink">{me.username}</b></p>
            <Field label="Одоогийн нууц үг"><PasswordInput autoComplete="current-password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} /></Field>
            <Field label="Шинэ нууц үг" hint="Дор хаяж 4 тэмдэгт">
              <PasswordInput autoComplete="new-password" value={pw1} onChange={(e) => setPw1(e.target.value)} />
            </Field>
            <Field label="Шинэ нууц үг (дахин)"><PasswordInput autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            {pw2 && pw1 !== pw2 && <span className="-mt-1 text-xs text-red-600">Хоёр нууц үг таарахгүй байна</span>}
            <Button onClick={changePw} loading={busy} disabled={!oldPw || !pw1 || pw1 !== pw2}>Солих</Button>
          </section>
          <section className="grid content-start gap-3">
            <h3 className="flex items-center gap-2 font-bold"><ShieldCheck size={18} className="text-brand" />Хоёр шатлалт баталгаажуулалт</h3>
            {me.totp_enabled ? (
              <>
                <Badge tone="green" className="w-fit">Асаалттай</Badge>
                <p className="text-sm text-mut">Нэвтрэх бүрт утасны аппын 6 оронтой код асууна.</p>
                <Field label="Унтраахын тулд нууц үгээ оруулна уу"><PasswordInput autoComplete="current-password" value={offPw} onChange={(e) => setOffPw(e.target.value)} /></Field>
                <Button variant="outline" onClick={disableTotp} disabled={busy || !offPw}>2FA унтраах</Button>
              </>
            ) : setup ? (
              <>
                <p className="text-sm">1. Google Authenticator эсвэл Microsoft Authenticator аппаар доорх QR-ыг уншуулна.</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={setup.qr} alt="2FA QR код" className="h-44 w-44 rounded-lg border border-line" />
                <p className="text-xs text-mut break-all">Гараар оруулах түлхүүр: <code className="font-mono">{setup.secret}</code></p>
                <Field label="2. Аппад гарсан 6 оронтой код">
                  <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-widest" />
                </Field>
                <Button onClick={enableTotp} disabled={busy || code.length !== 6}>Асаах</Button>
              </>
            ) : (
              <>
                <Badge tone="orange" className="w-fit">Унтраалттай</Badge>
                <p className="text-sm text-mut">Нууц үг алдагдсан ч утас тань байхгүй бол хэн ч нэвтэрч чадахгүй. Админ эрхтэй хүн заавал асаахыг зөвлөж байна.</p>
                <Button onClick={startTotp} disabled={busy}>2FA тохируулах</Button>
              </>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
