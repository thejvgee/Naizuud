"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLookup, useToast } from "@/lib/hooks";
import type { Profile } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/format";
import { Button, Dialog, Field, Input, PasswordInput, Select, Switch } from "./ui";
import { WalletPanel } from "./OpsPanels";
import { useAuthRole } from "./Shell";

export function ProfileDialog({ value, onChange, onClose, onSaved, staff }: {
  value: Profile | null; onChange: (p: Profile) => void; onClose: () => void; onSaved: () => void; staff?: boolean;
}) {
  const lk = useLookup();
  const toast = useToast();
  const role = useAuthRole();
  const [busy, setBusy] = useState(false);
  if (!value) return null;
  const p = value;
  const save = async () => {
    setBusy(true);
    try { await api.saveProfile(p); toast("Хадгаллаа"); lk.refresh(); onSaved(); onClose(); }
    catch (e) { toast((e as Error).message, "err"); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={p.id ? p.name || p.phone : staff ? "Шинэ ажилтан" : "Шинэ харилцагч"}
      footer={<><Button variant="outline" onClick={onClose}>Болих</Button><Button onClick={save} loading={busy}>Хадгалах</Button></>}>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={staff ? "Утас (заавал биш)" : "Утас"}><Input value={p.phone} inputMode="tel" onChange={(e) => onChange({ ...p, phone: e.target.value })} /></Field>
          <Field label="Нэр"><Input value={p.name} onChange={(e) => onChange({ ...p, name: e.target.value })} /></Field>
        </div>
        {staff && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Нэвтрэх нэр" hint="Латин жижиг үсэг, тоо, . _ -">
              <Input value={p.username ?? ""} autoCapitalize="none" onChange={(e) => onChange({ ...p, username: e.target.value.toLowerCase() })} />
            </Field>
            <Field label={p.id ? "Шинэ нууц үг (заавал биш)" : "Нууц үг"} hint={p.id ? "Хоосон орхивол хуучнаараа үлдэнэ." : "Дор хаяж 4 тэмдэгт. ✨ — санамсаргүй үүсгэх."}>
              <PasswordInput generate autoComplete="new-password" value={p.password ?? ""}
                onValue={(v) => onChange({ ...p, password: v })} onChange={(e) => onChange({ ...p, password: e.target.value || undefined })} />
            </Field>
          </div>
        )}
        {staff && p.password && (
          <Switch checked={!!p.must_change} onChange={(v) => onChange({ ...p, must_change: v })} label="Анх нэвтрэхэд өөрөөр нь солиулах" />
        )}
        {staff && p.id && p.totp_enabled && role === "admin" && (
          <Switch checked={!!p.reset_totp} onChange={(v) => onChange({ ...p, reset_totp: v })} label="2FA-г цэвэрлэх (утсаа гээсэн бол)" />
        )}
        {staff && (
          <Field label="Эрх" hint="Салбарын ажилтан зөвхөн өөрийн салбарын ачааг хүлээн авч, олгоно.">
            <Select value={p.role} onChange={(e) => onChange({ ...p, role: e.target.value as Profile["role"] })}>
              <option value="branch_staff">{ROLE_LABEL.branch_staff}</option>
              <option value="admin">{ROLE_LABEL.admin}</option>
            </Select>
          </Field>
        )}
        <Field label={staff ? "Салбар" : "Ачаа авах салбар"}>
          <Select value={p.branch_id ?? ""} onChange={(e) => onChange({ ...p, branch_id: e.target.value || null })}>
            <option value="">—</option>
            {lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        {p.customer_code && <p className="text-sm text-mut">Харилцагчийн код: <b className="text-ink">{p.customer_code}</b>{p.messenger_linked && " · Messenger холбосон"}</p>}
        {!staff && role === "admin" && (
          <Field label="VIP хөнгөлөлт (%)" hint="Тээврийн үнээс байнга хасагдана. Төлөөгүй ачааны үнэ шууд шинэчлэгдэнэ.">
            <Input type="number" min={0} max={100} step={0.5} value={p.discount_pct ?? 0}
              onChange={(e) => onChange({ ...p, discount_pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
          </Field>
        )}
        {p.id && p.role === "customer" && <WalletPanel customerId={p.id} canAdjust={role === "admin"} />}
        <Switch checked={p.active} onChange={(v) => onChange({ ...p, active: v })} label={p.active ? "Идэвхтэй" : "Хаагдсан"} />
      </div>
    </Dialog>
  );
}
