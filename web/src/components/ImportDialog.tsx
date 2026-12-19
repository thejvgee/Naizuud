"use client";
import { useState } from "react";
import { api, type ImportResult } from "@/lib/api";
import { useLookup, useToast } from "@/lib/hooks";
import type { ParcelInput } from "@/lib/types";
import { COLS, pick, readSheet } from "@/lib/excel";
import { normCode } from "@/lib/format";
import { Button, Dialog, Field, Select, Textarea } from "./ui";

/** Хятад/Япон/АНУ-ын түншийн Excel эсвэл гараар хуулсан трак кодуудыг оруулах */
export function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const lk = useLookup();
  const toast = useToast();
  const [routeId, setRouteId] = useState("");
  const [statusId, setStatusId] = useState("");
  const [rows, setRows] = useState<ParcelInput[]>([]);
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const route = lk.route(routeId) ?? lk.routes[0];
  const status = statusId || route?.statuses[1]?.id || route?.statuses[0]?.id;

  const fromText = (t: string) => {
    setText(t);
    setRows(t.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [code, w, phone] = l.split(/[,;\t ]+/);
      return { track_code: code, route_id: route!.id, weight_kg: +w || undefined, customer_phone: phone };
    }));
  };
  const fromFile = async (f: File) => {
    try {
      const data = await readSheet(f);
      const parsed = data.map((r) => ({
        track_code: pick(r, COLS.track), route_id: route!.id,
        weight_kg: +pick(r, COLS.weight) || undefined,
        length_cm: +pick(r, COLS.length) || null, width_cm: +pick(r, COLS.width) || null, height_cm: +pick(r, COLS.height) || null,
        customer_phone: pick(r, COLS.phone), note: pick(r, COLS.note),
        customer_code: pick(r, COLS.customer).toUpperCase() || undefined,
        shipment_code: pick(r, COLS.shipment).toUpperCase() || undefined,
        shelf: pick(r, COLS.shelf).toUpperCase() || undefined,
      })).filter((r) => r.track_code);
      if (!parsed.length) return toast("Трак кодын багана олдсонгүй. Толгой мөрөнд «Трак код» гэж бичнэ үү.", "err");
      setRows(parsed);
      setText("");
      toast(`${parsed.length} мөр уншлаа`);
    } catch (e) { toast("Файл уншиж чадсангүй: " + (e as Error).message, "err"); }
  };

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.importParcels(rows.map((x) => ({ ...x, route_id: route!.id, status_id: status })));
      setResult(r);
      onDone();
    } finally { setBusy(false); }
  };
  const close = () => { setRows([]); setText(""); setResult(null); onClose(); };

  return (
    <Dialog open={open} onClose={close} title="Трак код оруулах" wide
      footer={result ? <Button onClick={close}>Хаах</Button> : <>
        <Button variant="outline" onClick={close}>Болих</Button>
        <Button onClick={run} disabled={!rows.length || busy}>{rows.length} мөр оруулах</Button>
      </>}>
      {result ? (
        <div className="grid gap-2 text-sm">
          <p><b>{result.created}</b> шинэ ачаа, <b>{result.updated}</b> ачаа шинэчлэгдлээ.</p>
          {result.errors.length > 0 && <ul className="list-disc pl-5 text-red-600">{result.errors.map((e) => <li key={e.row}>Мөр {e.row}: {e.message}</li>)}</ul>}
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Чиглэл">
              <Select value={route?.id} onChange={(e) => { setRouteId(e.target.value); setStatusId(""); }}>
                {lk.routes.filter((r) => r.active).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <Field label="Оноох төлөв">
              <Select value={status} onChange={(e) => setStatusId(e.target.value)}>
                {route?.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Excel / CSV файл" hint="Баганууд: Трак код, Жин, Урт, Өргөн, Өндөр, Утас, Тайлбар (хятад 运单号/重量 ч танина)">
            <input type="file" accept=".xlsx,.csv" onChange={(e) => e.target.files?.[0] && fromFile(e.target.files[0])}
              className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-4 file:py-2 file:font-semibold file:text-white" />
          </Field>
          <Field label="Эсвэл хуулж буулгах" hint="Мөр бүрт: трак_код, жин, утас (жин, утас заавал биш)">
            <Textarea value={text} onChange={(e) => fromText(e.target.value)} className="font-mono" placeholder={"YT7412589630, 2.4, 99112233\nJT3001234567"} />
          </Field>
          {rows.length > 0 && (
            <div className="max-h-48 overflow-auto rounded-lg border border-line text-xs">
              <table className="w-full">
                <thead className="sticky top-0 bg-muted"><tr><th className="p-2 text-left">Трак код</th><th className="p-2 text-left">Жин</th><th className="p-2 text-left">Утас</th><th className="p-2 text-left">Тайлбар</th></tr></thead>
                <tbody>{rows.slice(0, 200).map((r, i) => (
                  <tr key={i} className={normCode(r.track_code).length < 6 ? "text-red-600" : ""}>
                    <td className="p-2 font-mono">{normCode(r.track_code)}</td><td className="p-2">{r.weight_kg ?? ""}</td><td className="p-2">{r.customer_phone}</td><td className="p-2">{r.note}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-mut">Бүртгэлтэй трак код бол төлөв, жин нь шинэчлэгдэнэ. Утасгүй бол «эзэнгүй» болж, харилцагч өөрөө бүртгүүлэхэд холбогдоно.</p>
        </div>
      )}
    </Dialog>
  );
}
