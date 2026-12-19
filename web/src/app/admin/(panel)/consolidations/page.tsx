"use client";
import { useMemo, useState } from "react";
import { CONSOLIDATION_STATUS, MOCK_NOTE, ops } from "@/lib/ops-api";
import { api, isMock } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Consolidation, Parcel } from "@/lib/types";
import { dt, kg, money } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";

export default function Consolidations() {
  const lk = useLookup();
  const { data, reload } = useLoad(() => ops.consolidations());
  const { data: parcels } = useLoad(() => api.listParcels({}));
  const [st, setSt] = useState<string>("requested");
  const [open, setOpen] = useState<Consolidation | null>(null);
  const pm = useMemo(() => new Map((parcels ?? []).map((p) => [p.id, p])), [parcels]);
  const list = (data ?? []).filter((c) => !st || c.status === st);

  return (
    <>
      <PageHeader title="Нэгтгэх хүсэлт" desc="Харилцагч олон жижиг ачаагаа нэг хайрцагт нэгтгүүлэх хүсэлт. Нэгтгэсний дараа шинэ (эх) ачаа үүсч, жижиг ачаанууд түүнд шингэнэ." />
      {isMock && <p className="mb-4 rounded-lg bg-accent/10 p-3 text-sm">{MOCK_NOTE}</p>}
      <Card className="mb-4 p-3">
        <Select value={st} onChange={(e) => setSt(e.target.value)} className="sm:w-64">
          <option value="">Бүгд</option>
          {Object.entries(CONSOLIDATION_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Card>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Ачаа", "Тэмдэглэл", "Төлөв", ""]} empty={data && !list.length && <Empty>Хүсэлт алга.</Empty>}>
          {list.map((c) => {
            const u = lk.customer(c.customer_id);
            return (
              <tr key={c.id}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(c.created_at)}</td>
                <td className="font-medium">{u?.customer_code} · {u?.phone}</td>
                <td className="font-mono text-xs">{c.parcel_ids.map((id) => pm.get(id)?.track_code ?? id.slice(0, 8)).join(", ")}</td>
                <td className="max-w-xs truncate text-sm">{c.note}{c.admin_note && <div className="text-mut">{c.admin_note}</div>}</td>
                <td><Badge tone={c.status === "requested" ? "orange" : c.status === "done" ? "green" : "gray"}>{CONSOLIDATION_STATUS[c.status]}</Badge></td>
                <td className="text-right">{c.status === "requested" && <Button size="sm" onClick={() => setOpen(c)}>Нэгтгэх</Button>}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      {open && <Complete c={open} parcels={open.parcel_ids.map((id) => pm.get(id)).filter((p): p is Parcel => !!p)} onClose={() => setOpen(null)} onSaved={reload} />}
    </>
  );
}

function Complete({ c, parcels, onClose, onSaved }: { c: Consolidation; parcels: Parcel[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const lk = useLookup();
  const [f, setF] = useState({ track_code: "", weight_kg: "", length_cm: "", width_cm: "", height_cm: "", admin_note: "" });
  const n = (v: string) => (v ? Number(v) : null);
  const done = async () => {
    if (!(Number(f.weight_kg) > 0)) { toast("Нэгтгэсэн хайрцгийн жинг оруулна уу", "err"); return; }
    try {
      const m = await ops.completeConsolidation(c.id, {
        track_code: f.track_code.trim() || undefined, weight_kg: Number(f.weight_kg),
        length_cm: n(f.length_cm), width_cm: n(f.width_cm), height_cm: n(f.height_cm), admin_note: f.admin_note,
      });
      toast(`Нэгтгэлээ: ${m.track_code} · ${money(m.price)}`);
      onSaved(); onClose();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const cancel = async () => {
    const why = prompt("Цуцлах шалтгаан (харилцагчид харагдана)");
    if (why === null) return;
    try { await ops.cancelConsolidation(c.id, why); toast("Цуцаллаа"); onSaved(); onClose(); } catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <Dialog open wide onClose={onClose} title="Ачаа нэгтгэх"
      footer={<><Button variant="outline" onClick={cancel}>Хүсэлт цуцлах</Button><Button onClick={done}>Нэгтгэж дуусгах</Button></>}>
      <div className="grid gap-4">
        <div className="rounded-lg border border-line">
          {parcels.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-b border-line px-3 py-2 text-sm last:border-0">
              <span className="font-mono">{p.track_code}</span>
              <span className="text-mut">{lk.status(p.status_id)?.name}</span>
              {p.shelf && <Badge tone="orange">{p.shelf}</Badge>}
              <span className="ml-auto text-mut">{kg(p.weight_kg)}</span>
            </div>
          ))}
        </div>
        {c.note && <p className="rounded-lg bg-muted p-3 text-sm">Харилцагч: {c.note}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Шинэ трак код" hint="Хоосон бол NZC… автоматаар" className="sm:col-span-3">
            <Input value={f.track_code} onChange={(e) => setF({ ...f, track_code: e.target.value.toUpperCase() })} className="font-mono" />
          </Field>
          <Field label="Жин (кг)"><Input type="number" step="0.01" value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} /></Field>
          <Field label="Урт × өргөн × өндөр (см)" className="sm:col-span-2">
            <div className="flex gap-2">
              <Input type="number" value={f.length_cm} onChange={(e) => setF({ ...f, length_cm: e.target.value })} placeholder="У" />
              <Input type="number" value={f.width_cm} onChange={(e) => setF({ ...f, width_cm: e.target.value })} placeholder="Ө" />
              <Input type="number" value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} placeholder="Ө" />
            </div>
          </Field>
        </div>
        <Field label="Тэмдэглэл"><Textarea value={f.admin_note} onChange={(e) => setF({ ...f, admin_note: e.target.value })} className="min-h-16" /></Field>
      </div>
    </Dialog>
  );
}
