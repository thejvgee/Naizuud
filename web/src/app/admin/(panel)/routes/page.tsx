"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Route, RouteStatus } from "@/lib/types";
import { money, TRANSPORT_LABEL } from "@/lib/format";
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Switch, Textarea } from "@/components/ui";

const blank = (): Route => ({
  id: "", name: "", country: "", transport: "air", warehouse_address: "", price_per_kg: 0, min_fee: 0, volumetric_divisor: 6000,
  eta_days_min: 7, eta_days_max: 14, currency: "USD", active: true, sort: 99,
  statuses: [
    { id: "", name: "Бүртгэгдсэн", description: "", sort: 1, is_arrived: false, is_final: false, notify: false },
    { id: "", name: "Агуулахад ирсэн", description: "", sort: 2, is_arrived: false, is_final: false, notify: true },
    { id: "", name: "Замд гарсан", description: "", sort: 3, is_arrived: false, is_final: false, notify: true },
    { id: "", name: "УБ-д ирсэн", description: "", sort: 4, is_arrived: true, is_final: false, notify: true },
    { id: "", name: "Олгосон", description: "", sort: 5, is_arrived: false, is_final: true, notify: false },
  ],
});

export default function Routes() {
  const { data, reload } = useLoad(() => api.listRoutes());
  const lk = useLookup();
  const toast = useToast();
  const [edit, setEdit] = useState<Route | null>(null);

  const save = async () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast("Нэр оруулна уу", "err");
    if (edit.statuses.filter((s) => s.is_arrived).length !== 1) return toast("Яг нэг «салбарт ирсэн» төлөв сонгоно уу", "err");
    if (edit.statuses.filter((s) => s.is_final).length !== 1) return toast("Яг нэг «олгосон» төлөв сонгоно уу", "err");
    await api.saveRoute(edit);
    toast("Хадгаллаа"); setEdit(null); reload(); lk.refresh();
  };
  const del = async (r: Route) => {
    try { await api.deleteRoute(r.id); toast("Устгалаа"); setEdit(null); reload(); lk.refresh(); }
    catch (e) { toast((e as Error).message, "err"); }
  };

  const setS = (i: number, patch: Partial<RouteStatus>) => edit && setEdit({ ...edit, statuses: edit.statuses.map((s, k) => {
    if (k === i) return { ...s, ...patch };
    // is_arrived / is_final нь нэг л төлөвт байна
    return { ...s, ...(patch.is_arrived ? { is_arrived: false } : {}), ...(patch.is_final ? { is_final: false } : {}) };
  }) });
  const move = (i: number, d: number) => {
    if (!edit) return;
    const s = [...edit.statuses];
    const j = i + d;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
    setEdit({ ...edit, statuses: s });
  };
  const num = (k: keyof Route) => (e: React.ChangeEvent<HTMLInputElement>) => edit && setEdit({ ...edit, [k]: +e.target.value });

  return (
    <>
      <PageHeader title="Чиглэл" desc="Хятад, Япон, АНУ гэх мэт тээврийн чиглэл, тус бүрийн үнэ, агуулах, төлөвүүд"
        actions={<Button variant="accent" onClick={() => setEdit(blank())}><Plus size={16} />Чиглэл нэмэх</Button>} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((r) => (
          <Card key={r.id} title={<span className="flex items-center gap-2">{r.name}{!r.active && <Badge tone="red">Идэвхгүй</Badge>}</span>}
            action={<Button variant="outline" size="sm" onClick={() => setEdit(structuredClone(r))}>Засах</Button>}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <dt className="text-mut">Улс / тээвэр</dt><dd>{r.country} · {TRANSPORT_LABEL[r.transport]}</dd>
              <dt className="text-mut">1 кг</dt><dd className="font-semibold">{money(r.price_per_kg)}</dd>
              <dt className="text-mut">Доод төлбөр</dt><dd>{money(r.min_fee)}</dd>
              <dt className="text-mut">Хугацаа</dt><dd>{r.eta_days_min}–{r.eta_days_max} хоног</dd>
              <dt className="text-mut">Эзэлхүүн</dt><dd>см³ / {r.volumetric_divisor}</dd>
            </dl>
            <ol className="mt-4 flex flex-wrap gap-1">
              {r.statuses.map((s) => <li key={s.id}><Badge tone={s.is_final ? "green" : s.is_arrived ? "orange" : "blue"}>{s.name}</Badge></li>)}
            </ol>
          </Card>
        ))}
      </div>

      <Dialog open={!!edit} onClose={() => setEdit(null)} wide title={edit?.id ? `${edit.name} засах` : "Шинэ чиглэл"}
        footer={edit && <>
          {edit.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={() => del(edit)}>Устгах</Button>}
          <Button variant="outline" onClick={() => setEdit(null)}>Болих</Button>
          <Button onClick={save}>Хадгалах</Button>
        </>}>
        {edit && (
          <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Нэр"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Япон агаар" /></Field>
              <Field label="Улс"><Input value={edit.country} onChange={(e) => setEdit({ ...edit, country: e.target.value })} /></Field>
              <Field label="Тээвэр">
                <Select value={edit.transport} onChange={(e) => setEdit({ ...edit, transport: e.target.value as Route["transport"] })}>
                  {Object.entries(TRANSPORT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="1 кг үнэ (₮)"><Input type="number" value={edit.price_per_kg} onChange={num("price_per_kg")} /></Field>
              <Field label="Доод төлбөр (₮)"><Input type="number" value={edit.min_fee} onChange={num("min_fee")} /></Field>
              <Field label="Эзэлхүүн хуваагч" hint="Агаар 5000, авто 6000 түгээмэл"><Input type="number" value={edit.volumetric_divisor} onChange={num("volumetric_divisor")} /></Field>
              <Field label="Хугацаа (доод, хоног)"><Input type="number" value={edit.eta_days_min} onChange={num("eta_days_min")} /></Field>
              <Field label="Хугацаа (дээд, хоног)"><Input type="number" value={edit.eta_days_max} onChange={num("eta_days_max")} /></Field>
              <Field label="Захиалгын валют"><Input value={edit.currency} onChange={(e) => setEdit({ ...edit, currency: e.target.value.toUpperCase() })} placeholder="CNY / JPY / USD" /></Field>
            </div>
            <Field label="Агуулахын хаяг" hint="Харилцагчийн апп-д харагдана. {code} нь харилцагчийн NZ кодоор солигдоно.">
              <Textarea value={edit.warehouse_address} onChange={(e) => setEdit({ ...edit, warehouse_address: e.target.value })} />
            </Field>
            <Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Идэвхтэй (харилцагчид харагдана)" />

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-bold">Төлөвүүд (дарааллаар)</h4>
                <Button variant="outline" size="sm" onClick={() => setEdit({ ...edit, statuses: [...edit.statuses.slice(0, -1), { id: "", name: "", description: "", sort: 0, is_arrived: false, is_final: false, notify: true }, ...edit.statuses.slice(-1)] })}>
                  <Plus size={14} />Төлөв нэмэх
                </Button>
              </div>
              <div className="grid gap-2">
                {edit.statuses.map((s, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.3fr)_auto]">
                    <span className="grid h-10 place-items-center font-bold text-mut">{i + 1}</span>
                    <Input value={s.name} onChange={(e) => setS(i, { name: e.target.value })} placeholder="Төлөвийн нэр" />
                    <Input value={s.description} onChange={(e) => setS(i, { description: e.target.value })} placeholder="Харилцагчид харагдах тайлбар" />
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => move(i, -1)} aria-label="Дээш"><ArrowUp size={14} /></Button>
                      <Button variant="ghost" size="sm" onClick={() => move(i, 1)} aria-label="Доош"><ArrowDown size={14} /></Button>
                      <Button variant="ghost" size="sm" disabled={edit.statuses.length <= 2} onClick={() => setEdit({ ...edit, statuses: edit.statuses.filter((_, k) => k !== i) })} aria-label="Устгах"><Trash2 size={14} /></Button>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs sm:col-span-4 sm:pl-9">
                      <label className="flex items-center gap-1.5"><input type="radio" name="arr" checked={s.is_arrived} onChange={() => setS(i, { is_arrived: true })} />Салбарт ирсэн (олгоход бэлэн)</label>
                      <label className="flex items-center gap-1.5"><input type="radio" name="fin" checked={s.is_final} onChange={() => setS(i, { is_final: true })} />Олгосон (эцсийн)</label>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={s.notify} onChange={(e) => setS(i, { notify: e.target.checked })} />Push мэдэгдэл илгээх</label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
