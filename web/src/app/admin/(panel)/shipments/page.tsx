"use client";
import { useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { ops } from "@/lib/ops-api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { PartnerBill, Shipment } from "@/lib/types";
import { day, dt, kg, money } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Stat, Table, Textarea } from "@/components/ui";
import { useAuthRole } from "@/components/Shell";

const blank = (route_id: string): Partial<Shipment> => ({ code: "", route_id, vehicle: "", note: "", eta: null, departed_at: null, status_id: null });

export default function Shipments() {
  const lk = useLookup();
  const { data, reload } = useLoad(() => ops.shipments());
  const [edit, setEdit] = useState<Partial<Shipment> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [route, setRoute] = useState("");
  const list = (data ?? []).filter((s) => !route || s.route_id === route);

  if (open) return <Detail id={open} onBack={() => { setOpen(null); reload(); }} />;

  return (
    <>
      <PageHeader title="Ачилт" desc="Олон ачааг нэг машин / ачилт болгож бүлэглэнэ. Ачилтын төлөвийг солиход доторх бүх ачааны төлөв солигдож, харилцагчид мэдэгдэл очно."
        actions={<Button onClick={() => setEdit(blank(lk.routes[0]?.id ?? ""))}><Plus size={16} />Шинэ ачилт</Button>} />
      <Card className="mb-4 p-3">
        <Select value={route} onChange={(e) => setRoute(e.target.value)} className="sm:w-64">
          <option value="">Бүх чиглэл</option>
          {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      </Card>
      <Card className="p-0">
        <Table head={["Код", "Чиглэл", "Төлөв", "Машин", "Гарсан", "Хүрэх", "Ачаа", "Жин", "Орлого"]} empty={data && !list.length && <Empty>Ачилт алга. «Шинэ ачилт» эсвэл Excel импортод «Ачилт» багана нэмнэ үү.</Empty>}>
          {list.map((s) => (
            <tr key={s.id} className="cursor-pointer hover:bg-muted/60" onClick={() => setOpen(s.id)}>
              <td className="font-mono font-bold">{s.code}</td>
              <td>{lk.route(s.route_id)?.name}</td>
              <td>{s.status_id ? <Badge tone="blue">{lk.status(s.status_id)?.name}</Badge> : <span className="text-mut">—</span>}</td>
              <td>{s.vehicle || "—"}</td>
              <td className="text-xs text-mut">{s.departed_at ? day(s.departed_at) : "—"}</td>
              <td className="text-xs">{s.eta ?? "—"}</td>
              <td className="font-semibold">{s.count}</td>
              <td>{kg(s.total_kg)}</td>
              <td>{money(s.revenue)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <ShipmentDialog value={edit} onClose={() => setEdit(null)} onSaved={(s) => { reload(); if (!edit?.id) setOpen(s.id); }} />
    </>
  );
}

function ShipmentDialog({ value, onClose, onSaved }: { value: Partial<Shipment> | null; onClose: () => void; onSaved: (s: Shipment) => void }) {
  const lk = useLookup();
  const toast = useToast();
  const [s, setS] = useState<Partial<Shipment> | null>(value);
  const [key, setKey] = useState(value);
  if (value !== key) { setKey(value); setS(value); }
  if (!s) return null;
  const r = lk.route(s.route_id);
  const save = async () => {
    try {
      const out = await ops.saveShipment({ ...s, departed_at: s.departed_at ? new Date(s.departed_at).toISOString() : null, eta: s.eta || null });
      toast(s.id && s.status_id !== value?.status_id ? "Хадгаллаа — ачаануудын төлөв шинэчлэгдлээ" : "Хадгаллаа");
      onSaved(out); onClose();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <Dialog open onClose={onClose} title={s.id ? `Ачилт ${s.code}` : "Шинэ ачилт"}
      footer={<><Button variant="outline" onClick={onClose}>Болих</Button><Button onClick={save}>Хадгалах</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Код" hint={s.id ? undefined : "Хоосон бол автоматаар (жиш. ER-2612-001)"}><Input value={s.code ?? ""} onChange={(e) => setS({ ...s, code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Чиглэл">
          <Select value={s.route_id} disabled={!!s.id} onChange={(e) => setS({ ...s, route_id: e.target.value, status_id: null })}>
            {lk.routes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </Field>
        <Field label="Машин / тээвэр"><Input value={s.vehicle ?? ""} onChange={(e) => setS({ ...s, vehicle: e.target.value })} placeholder="Улсын дугаар, жолооч" /></Field>
        <Field label="Ачилтын төлөв" hint="Сонговол доторх бүх (олгогдоогүй) ачаанд хэрэгжинэ">
          <Select value={s.status_id ?? ""} onChange={(e) => setS({ ...s, status_id: e.target.value || null })}>
            <option value="">—</option>
            {r?.statuses.filter((x) => !x.is_final).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </Field>
        <Field label="Гарсан огноо"><Input type="datetime-local" value={s.departed_at ? s.departed_at.slice(0, 16) : ""} onChange={(e) => setS({ ...s, departed_at: e.target.value || null })} /></Field>
        <Field label="Хүрэх төлөвлөгөөт огноо" hint="Харилцагчид харагдана"><Input type="date" value={s.eta ?? ""} onChange={(e) => setS({ ...s, eta: e.target.value || null })} /></Field>
        <Field label="Тайлбар" className="sm:col-span-2"><Textarea value={s.note ?? ""} onChange={(e) => setS({ ...s, note: e.target.value })} className="min-h-16" /></Field>
      </div>
    </Dialog>
  );
}

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const lk = useLookup();
  const toast = useToast();
  const role = useAuthRole();
  const { data, reload } = useLoad(() => ops.shipment(id), [id]);
  const [codes, setCodes] = useState("");
  const [edit, setEdit] = useState<Partial<Shipment> | null>(null);
  const [bill, setBill] = useState<Omit<PartnerBill, "id" | "created_at">>({ billed_kg: 0, amount: 0, currency: "CNY", fx_rate: 0, note: "" });
  if (!data) return <PageHeader title="Ачилт" />;
  const { shipment: s, parcels, bills } = data;

  const assign = async (remove: boolean, list?: string[]) => {
    const cs = list ?? codes.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean);
    if (!cs.length) return;
    try {
      const r = await ops.shipmentParcels(id, cs, remove);
      toast(`${r.updated} ачаа ${remove ? "хаслаа" : "нэмлээ"}${r.missing.length ? ` · олдоогүй: ${r.missing.join(", ")}` : ""}`, r.missing.length ? "err" : "ok");
      if (!list) setCodes("");
      reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const addBill = async () => {
    try { await ops.addBill(id, bill); setBill({ ...bill, billed_kg: 0, amount: 0, note: "" }); reload(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  const ourKg = parcels.reduce((a, p) => a + p.chargeable_kg, 0);
  const revenue = parcels.reduce((a, p) => a + p.price, 0);
  const billedKg = bills.reduce((a, b) => a + b.billed_kg, 0);
  const cost = bills.reduce((a, b) => a + b.amount * b.fx_rate, 0);

  return (
    <>
      <PageHeader title={`Ачилт ${s.code}`} desc={`${lk.route(s.route_id)?.name ?? ""}${s.vehicle ? " · " + s.vehicle : ""}${s.eta ? " · хүрэх " + s.eta : ""}`}
        actions={<>
          <Button variant="outline" onClick={onBack}><ArrowLeft size={16} />Буцах</Button>
          <Button onClick={() => setEdit(s)}>Засах / төлөв солих</Button>
        </>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ачаа" value={parcels.length} tone="brand" />
        <Stat label="Манай тооцсон жин" value={kg(ourKg)} />
        <Stat label="Орлого" value={money(revenue)} />
        <Stat label="Төлөв" value={s.status_id ? lk.status(s.status_id)?.name ?? "—" : "—"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title="Ачаанууд" action={<span className="text-xs text-mut">Сканнераар дараалуулж уншуулаад «Нэмэх»</span>}>
          <div className="mb-3 flex gap-2">
            <Textarea value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="Трак кодууд (мөр бүрт нэг)" className="min-h-20 font-mono" />
            <div className="grid gap-2">
              <Button onClick={() => assign(false)}>Нэмэх</Button>
              <Button variant="outline" onClick={() => assign(true)}>Хасах</Button>
            </div>
          </div>
          <Table head={["Трак", "Харилцагч", "Жин", "Үнэ", "Төлөв", ""]} empty={!parcels.length && <Empty>Ачаа нэмээгүй байна.</Empty>}>
            {parcels.map((p) => {
              const c = lk.customer(p.customer_id);
              return (
                <tr key={p.id}>
                  <td className="font-mono text-sm">{p.track_code}</td>
                  <td className="text-sm">{c ? `${c.customer_code} · ${c.phone}` : <span className="text-red-600">Эзэнгүй</span>}</td>
                  <td>{kg(p.chargeable_kg)}</td>
                  <td>{money(p.price)}</td>
                  <td><Badge tone={lk.status(p.status_id)?.is_arrived ? "orange" : "blue"}>{lk.status(p.status_id)?.name}</Badge></td>
                  <td><Button size="sm" variant="ghost" aria-label="Ачилтаас хасах" onClick={() => assign(true, [p.track_code])}><Trash2 size={14} /></Button></td>
                </tr>
              );
            })}
          </Table>
        </Card>

        {role === "admin" && (
          <Card title="Түншийн нэхэмжлэл (тооцоо нийлэх)">
            <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-muted p-2">Түнш нэхэмжилсэн: <b>{kg(billedKg)}</b></div>
              <div className={`rounded-lg p-2 ${Math.abs(billedKg - ourKg) > 0.5 ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-muted"}`}>Зөрүү: <b>{(billedKg - ourKg).toFixed(2)} кг</b></div>
              <div className="rounded-lg bg-muted p-2">Зардал: <b>{money(cost)}</b></div>
              <div className="rounded-lg bg-muted p-2">Ашиг: <b className={revenue - cost < 0 ? "text-red-600" : "text-emerald-600"}>{money(revenue - cost)}</b></div>
            </div>
            <ul className="mb-3 grid gap-1 text-sm">
              {bills.map((b) => (
                <li key={b.id} className="flex items-center gap-2 border-b border-line/60 py-1">
                  <span className="flex-1">{dt(b.created_at).slice(0, 10)} · {kg(b.billed_kg)} · {b.amount} {b.currency} × {b.fx_rate}{b.note && ` · ${b.note}`}</span>
                  <b>{money(b.amount * b.fx_rate)}</b>
                  <Button size="sm" variant="ghost" aria-label="Устгах" onClick={() => ops.deleteBill(id, b.id).then(reload)}><Trash2 size={14} /></Button>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Нэхэмжилсэн кг"><Input type="number" step="0.01" value={bill.billed_kg || ""} onChange={(e) => setBill({ ...bill, billed_kg: +e.target.value })} /></Field>
              <Field label="Дүн"><Input type="number" step="0.01" value={bill.amount || ""} onChange={(e) => setBill({ ...bill, amount: +e.target.value })} /></Field>
              <Field label="Валют"><Input value={bill.currency} onChange={(e) => setBill({ ...bill, currency: e.target.value.toUpperCase().slice(0, 3) })} /></Field>
              <Field label="Ханш (₮)"><Input type="number" step="0.01" value={bill.fx_rate || ""} onChange={(e) => setBill({ ...bill, fx_rate: +e.target.value })} /></Field>
              <Field label="Тайлбар" className="col-span-2"><Input value={bill.note} onChange={(e) => setBill({ ...bill, note: e.target.value })} /></Field>
              <Button className="col-span-2" variant="outline" onClick={addBill}><Plus size={14} />Нэхэмжлэл нэмэх</Button>
            </div>
          </Card>
        )}
      </div>
      <ShipmentDialog value={edit} onClose={() => setEdit(null)} onSaved={() => reload()} />
    </>
  );
}
