"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useToast } from "@/lib/hooks";
import type { Settings } from "@/lib/types";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui";

export default function SettingsPage() {
  const toast = useToast();
  const [s, setS] = useState<Settings | null>(null);
  const [cur, setCur] = useState("");
  useEffect(() => { api.getSettings().then(setS); }, []);
  if (!s) return <PageHeader title="Ерөнхий тохиргоо" />;
  const o = s.ops ?? { storage_free_days: 14, storage_fee_per_day: 500, delivery_fee: 5000, referral_bonus: 2000 };
  const setO = (k: keyof typeof o, v: number) => setS({ ...s, ops: { ...o, [k]: v } });

  const save = async () => { await api.saveSettings(s); toast("Хадгаллаа"); };

  return (
    <>
      <PageHeader title="Ерөнхий тохиргоо" actions={<Button onClick={save}>Хадгалах</Button>} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Компани">
          <div className="grid gap-3">
            <Field label="Нэр"><Input value={s.company.name} onChange={(e) => setS({ ...s, company: { ...s.company, name: e.target.value } })} /></Field>
            <Field label="Утас"><Input value={s.company.phone} onChange={(e) => setS({ ...s, company: { ...s.company, phone: e.target.value } })} /></Field>
            <Field label="Facebook хуудас"><Input value={s.company.facebook} onChange={(e) => setS({ ...s, company: { ...s.company, facebook: e.target.value } })} placeholder="https://facebook.com/..." /></Field>
          </div>
        </Card>
        <Card title="Захиалга хийж өгөх">
          <div className="grid gap-3">
            <Field label="Анхдагч шимтгэл (%)" hint="Захиалга бүр дээр өөрчилж болно"><Input type="number" value={s.order_service_fee_pct} onChange={(e) => setS({ ...s, order_service_fee_pct: +e.target.value })} /></Field>
            <div>
              <div className="mb-1.5 text-sm font-medium">Валютын ханш (1 нэгж = ₮)</div>
              <div className="grid gap-2">
                {Object.entries(s.fx_rates).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="w-14 font-mono font-bold">{k}</span>
                    <Input type="number" step="0.01" value={v} onChange={(e) => setS({ ...s, fx_rates: { ...s.fx_rates, [k]: +e.target.value } })} />
                    <Button variant="ghost" size="sm" aria-label="Устгах" onClick={() => { const f = { ...s.fx_rates }; delete f[k]; setS({ ...s, fx_rates: f }); }}><Trash2 size={14} /></Button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Input value={cur} onChange={(e) => setCur(e.target.value.toUpperCase().slice(0, 3))} placeholder="KRW" className="w-24" />
                  <Button variant="outline" onClick={() => { if (cur.length === 3) { setS({ ...s, fx_rates: { ...s.fx_rates, [cur]: 0 } }); setCur(""); } }}><Plus size={14} />Валют нэмэх</Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
        <Card title="Агуулах, хүргэлт, урамшуулал">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Үнэгүй хадгалах хоног" hint="УБ-д ирснээс хойш"><Input type="number" min={0} value={o.storage_free_days} onChange={(e) => setO("storage_free_days", +e.target.value)} /></Field>
            <Field label="Хадгалалтын төлбөр / хоног (₮)" hint="0 бол авахгүй"><Input type="number" min={0} value={o.storage_fee_per_day} onChange={(e) => setO("storage_fee_per_day", +e.target.value)} /></Field>
            <Field label="УБ дотор хүргэлтийн төлбөр (₮)"><Input type="number" min={0} value={o.delivery_fee} onChange={(e) => setO("delivery_fee", +e.target.value)} /></Field>
            <Field label="Найзаа урьсны урамшуулал (₮)" hint="Урьсан найз анх төлбөр төлөхөд түрийвчинд орно"><Input type="number" min={0} value={o.referral_bonus} onChange={(e) => setO("referral_bonus", +e.target.value)} /></Field>
          </div>
        </Card>
      </div>
    </>
  );
}
