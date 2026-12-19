"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLookup, useToast } from "@/lib/hooks";
import type { Parcel, ParcelEvent } from "@/lib/types";
import { dt, kg, money, normPhone } from "@/lib/format";
import { chargeableKg, parcelPrice, volumetricKg } from "@/lib/pricing";
import { Badge, Button, Dialog, Field, Input, Select, Textarea } from "./ui";
import { LabelSheet } from "./Labels";
import { PhotoPanel } from "./OpsPanels";

export function ParcelDialog({ parcel, onClose, onSaved }: { parcel: Parcel | null; onClose: () => void; onSaved: () => void }) {
  const lk = useLookup();
  const toast = useToast();
  const [p, setP] = useState<Parcel | null>(parcel);
  const [phone, setPhone] = useState("");
  const [events, setEvents] = useState<ParcelEvent[]>([]);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setP(parcel);
    setConfirmDel(false);
    setPhone(parcel ? lk.customer(parcel.customer_id)?.phone ?? "" : "");
    if (parcel) api.parcelEvents(parcel.id).then(setEvents);
  }, [parcel, lk]);

  if (!p) return null;
  const route = lk.route(p.route_id);
  const set = <K extends keyof Parcel>(k: K, v: Parcel[K]) => setP({ ...p, [k]: v });
  const ck = route ? chargeableKg(p, route) : 0;
  const vol = route ? volumetricKg(p, route.volumetric_divisor) : 0;
  const price = route ? parcelPrice(ck, route) : 0;

  const save = async () => {
    setBusy(true);
    try {
      let customer_id = p.customer_id;
      const ph = normPhone(phone);
      if (!ph) customer_id = null;
      else {
        let c = lk.customers.find((x) => x.phone === ph);
        if (!c) c = await api.saveProfile({ id: "", phone: ph, name: "", role: "customer", customer_code: null, branch_id: p.branch_id, active: true, created_at: "" });
        customer_id = c.id;
      }
      await api.updateParcel(p.id, {
        route_id: p.route_id, status_id: p.status_id, branch_id: p.branch_id, customer_id,
        weight_kg: +p.weight_kg || 0, length_cm: p.length_cm || null, width_cm: p.width_cm || null, height_cm: p.height_cm || null,
        note: p.note, shelf: (p.shelf ?? "").trim().toUpperCase(),
      });
      lk.refresh();
      toast("Хадгаллаа");
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally { setBusy(false); }
  };

  const del = async () => {
    if (!confirmDel) return setConfirmDel(true);
    await api.deleteParcel(p.id);
    toast("Устгалаа");
    onSaved();
    onClose();
  };

  const num = (v: string) => (v === "" ? null : +v);

  return (
    <Dialog open wide onClose={onClose} title={p.track_code}
      footer={<>
        <Button variant={confirmDel ? "danger" : "ghost"} onClick={del} className="mr-auto">{confirmDel ? "Тийм, устгах" : "Устгах"}</Button>
        <Button variant="outline" onClick={() => setTimeout(() => window.print(), 50)}>Шошго хэвлэх</Button>
        <Button variant="outline" onClick={onClose}>Болих</Button>
        <Button onClick={save} disabled={busy}>Хадгалах</Button>
      </>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Чиглэл">
          <Select value={p.route_id} onChange={(e) => { const r = lk.route(e.target.value)!; setP({ ...p, route_id: r.id, status_id: r.statuses[0].id }); }}>
            {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label="Төлөв">
          <Select value={p.status_id} onChange={(e) => set("status_id", e.target.value)}>
            {route?.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Харилцагчийн утас" hint={lk.customers.find((c) => c.phone === normPhone(phone)) ? `${lk.customers.find((c) => c.phone === normPhone(phone))?.customer_code} · ${lk.customers.find((c) => c.phone === normPhone(phone))?.name || "нэргүй"}` : phone ? "Шинэ харилцагч үүснэ" : "Хоосон бол эзэнгүй"}>
          <Input value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} placeholder="99112233" list="cust-phones" />
          <datalist id="cust-phones">{lk.customers.map((c) => <option key={c.id} value={c.phone}>{c.name} {c.customer_code}</option>)}</datalist>
        </Field>
        <Field label="Салбар">
          <Select value={p.branch_id ?? ""} onChange={(e) => set("branch_id", e.target.value || null)}>
            {lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-4 gap-2 md:col-span-2">
          <Field label="Жин (кг)"><Input type="number" step="0.01" min="0" value={p.weight_kg || ""} onChange={(e) => set("weight_kg", +e.target.value)} /></Field>
          <Field label="Урт см"><Input type="number" min="0" value={p.length_cm ?? ""} onChange={(e) => set("length_cm", num(e.target.value))} /></Field>
          <Field label="Өргөн см"><Input type="number" min="0" value={p.width_cm ?? ""} onChange={(e) => set("width_cm", num(e.target.value))} /></Field>
          <Field label="Өндөр см"><Input type="number" min="0" value={p.height_cm ?? ""} onChange={(e) => set("height_cm", num(e.target.value))} /></Field>
        </div>
        <div className="rounded-lg bg-muted p-3 text-sm md:col-span-2">
          Эзэлхүүн жин <b>{kg(vol)}</b> · Тооцох жин <b>{kg(ck)}</b> · {route && <>Үнэ {money(route.price_per_kg)}/кг, доод {money(route.min_fee)} · </>}
          Тээвэр <b className="text-accent">{money(price)}</b>
          {p.id && (p.price !== p.base_price || !!p.insurance_fee || !!p.extra_fee) && (
            <div className="mt-1 text-xs">
              {!!p.insurance_fee && <>Даатгал {money(p.insurance_fee)} (мэдүүлсэн {money(p.declared_value)}) · </>}
              {!!p.extra_fee && <>Нэмэлт {money(p.extra_fee)} · </>}
              Хадгалсан нийт үнэ <b>{money(p.price)}</b> (VIP хөнгөлөлт орсон)
            </div>
          )}
          {p.merged_into && <div className="mt-1 text-xs font-semibold">Энэ ачаа өөр ачаанд нэгтгэгдсэн тул тусдаа төлбөргүй.</div>}
        </div>
        <Field label="Тавиурын байршил" hint="Жишээ: A-12. УБ-д хүлээн авахдаа оноох"><Input value={p.shelf ?? ""} onChange={(e) => set("shelf", e.target.value.toUpperCase())} placeholder="A-12" /></Field>
        <div className="grid content-end gap-1 text-sm text-mut">
          {p.shipment_code && <div>Ачилт: <b className="text-ink">{p.shipment_code}</b>{p.shipment_eta && ` · хүрэх ${p.shipment_eta}`}</div>}
          {p.arrived_at && <div>УБ-д ирсэн: <b className="text-ink">{dt(p.arrived_at)}</b></div>}
          {!!p.storage_fee && <div className="text-accent">Хадгалалтын төлбөр: <b>{money(p.storage_fee)}</b></div>}
        </div>
        <Field label="Тайлбар" className="md:col-span-2"><Textarea value={p.note} onChange={(e) => set("note", e.target.value)} className="min-h-16" /></Field>
        <div><Badge tone={p.paid ? "green" : "orange"}>{p.paid ? "Төлбөр төлөгдсөн" : "Төлбөр төлөгдөөгүй"}</Badge>
          <span className="ml-2 text-xs text-mut">Төлбөрийг «Скан / хүлээн авах» эсвэл QPay-ээр бүртгэнэ</span></div>
      </div>

      <h4 className="mt-6 mb-2 font-bold">Зураг</h4>
      <PhotoPanel parcelId={p.id} />

      <h4 className="mt-6 mb-2 font-bold">Түүх</h4>
      <ol className="grid gap-2 border-l-2 border-line pl-4 text-sm">
        {events.map((e) => (
          <li key={e.id}>
            <Badge tone={lk.status(e.status_id)?.is_arrived ? "orange" : "blue"}>{lk.status(e.status_id)?.name ?? "—"}</Badge>
            <span className="ml-2 text-mut">{dt(e.created_at)}{e.note && ` · ${e.note}`}</span>
          </li>
        ))}
      </ol>
      <div className="hidden print:block"><LabelSheet parcels={[{ ...p, chargeable_kg: ck, price }]} /></div>
    </Dialog>
  );
}
