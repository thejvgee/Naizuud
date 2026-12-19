"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Order, OrderStatus, Settings } from "@/lib/types";
import { ORDER_STATUS_LABEL, dt, money } from "@/lib/format";
import { orderTotal } from "@/lib/pricing";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Table, Textarea, cn } from "@/components/ui";

const TONE: Record<OrderStatus, "gray" | "blue" | "orange" | "green" | "red"> = {
  requested: "orange", quoted: "blue", paid: "green", purchased: "blue", shipped: "gray", cancelled: "red",
};
const FLOW: OrderStatus[] = ["requested", "quoted", "paid", "purchased", "shipped"];

export default function Orders() {
  const { data, reload } = useLoad(() => api.listOrders());
  const lk = useLookup();
  const toast = useToast();
  const [tab, setTab] = useState<OrderStatus | "">("");
  const [o, setO] = useState<Order | null>(null);
  const [track, setTrack] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => { api.getSettings().then(setSettings); }, []);

  const list = (data ?? []).filter((x) => !tab || x.status === tab);
  const count = (s: OrderStatus) => (data ?? []).filter((x) => x.status === s).length;

  const open = (x: Order) => {
    setTrack("");
    setO({ ...x, fx_rate: x.fx_rate ?? settings?.fx_rates[x.currency] ?? null, service_fee_pct: x.service_fee_pct || settings?.order_service_fee_pct || 0 });
  };
  const save = async (status?: OrderStatus) => {
    if (!o) return;
    await api.updateOrder(o.id, { item_total: o.item_total, fx_rate: o.fx_rate, service_fee_pct: o.service_fee_pct, local_shipping: o.local_shipping, admin_note: o.admin_note, ...(status ? { status } : {}) });
    toast(status === "quoted" ? "Үнийн санал харилцагч руу илгээгдлээ" : "Хадгаллаа");
    setO(null); reload();
  };
  const toParcel = async () => {
    if (!o || !track.trim()) return;
    try { await api.orderToParcel(o.id, track); toast("Ачаа үүслээ"); setO(null); reload(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  const total = o ? orderTotal(o) : null;

  return (
    <>
      <PageHeader title="Захиалга хийж өгөх" desc="Харилцагч линк илгээнэ → үнэ тооцож илгээнэ → QPay-ээр төлнө → худалдаж аваад трак код оруулна" />
      <div className="mb-4 flex flex-wrap gap-2">
        <TabBtn on={!tab} onClick={() => setTab("")}>Бүгд <b>{data?.length ?? 0}</b></TabBtn>
        {[...FLOW, "cancelled" as const].map((s) => <TabBtn key={s} on={tab === s} onClick={() => setTab(s)}>{ORDER_STATUS_LABEL[s]} <b>{count(s)}</b></TabBtn>)}
      </div>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Чиглэл", "Бараа", "Дүн", "Төлөв", ""]} empty={data && !list.length && <Empty>Захиалга алга.</Empty>}>
          {list.map((x) => {
            const c = lk.customer(x.customer_id);
            return (
              <tr key={x.id}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(x.created_at)}</td>
                <td><div className="font-medium">{c?.phone}</div><div className="text-xs text-mut">{c?.customer_code} {c?.name}</div></td>
                <td>{lk.route(x.route_id)?.name}</td>
                <td className="max-w-64">{x.items.map((it, i) => <div key={i} className="truncate text-xs"><a href={it.url} target="_blank" rel="noreferrer" className="text-brand underline dark:text-blue-300">{new URL(it.url).hostname}</a> × {it.qty} {it.options}</div>)}</td>
                <td className="font-semibold whitespace-nowrap">{money(x.total_mnt)}</td>
                <td><Badge tone={TONE[x.status]}>{ORDER_STATUS_LABEL[x.status]}</Badge></td>
                <td className="text-right"><Button size="sm" variant={x.status === "requested" ? "accent" : "outline"} onClick={() => open(x)}>{x.status === "requested" ? "Үнэ тооцох" : "Нээх"}</Button></td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <Dialog open={!!o} onClose={() => setO(null)} wide title="Захиалга"
        footer={o && <>
          {!["shipped", "cancelled"].includes(o.status) && <Button variant="ghost" className="mr-auto text-red-600" onClick={() => save("cancelled")}>Цуцлах</Button>}
          <Button variant="outline" onClick={() => save()}>Хадгалах</Button>
          {o.status === "requested" && <Button variant="accent" disabled={!total} onClick={() => save("quoted")}>Үнийн санал илгээх</Button>}
          {o.status === "paid" && <Button onClick={() => save("purchased")}>Худалдаж авсан</Button>}
        </>}>
        {o && (
          <div className="grid gap-4">
            <div className="grid gap-2">
              {o.items.map((it, i) => (
                <div key={i} className="rounded-lg border border-line p-3 text-sm">
                  <a href={it.url} target="_blank" rel="noreferrer" className="break-all text-brand underline dark:text-blue-300">{it.url}</a>
                  <div className="mt-1 text-mut">Тоо: <b className="text-ink">{it.qty}</b>{it.options && <> · {it.options}</>}{it.note && <> · {it.note}</>}</div>
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label={`Барааны үнэ (${o.currency})`}><Input type="number" step="0.01" value={o.item_total ?? ""} onChange={(e) => setO({ ...o, item_total: e.target.value === "" ? null : +e.target.value })} /></Field>
              <Field label={`Дотоод хүргэлт (${o.currency})`}><Input type="number" step="0.01" value={o.local_shipping} onChange={(e) => setO({ ...o, local_shipping: +e.target.value })} /></Field>
              <Field label="Ханш (₮)"><Input type="number" step="0.01" value={o.fx_rate ?? ""} onChange={(e) => setO({ ...o, fx_rate: +e.target.value || null })} /></Field>
              <Field label="Шимтгэл %"><Input type="number" value={o.service_fee_pct} onChange={(e) => setO({ ...o, service_fee_pct: +e.target.value })} /></Field>
            </div>
            <div className="flex items-baseline justify-between rounded-lg bg-muted p-4">
              <span className="text-sm text-mut">Нийт (тээврийн төлбөр ачаа ирэхэд тусад нь)</span>
              <b className="text-2xl text-accent">{money(total)}</b>
            </div>
            <Field label="Тэмдэглэл"><Textarea value={o.admin_note} onChange={(e) => setO({ ...o, admin_note: e.target.value })} className="min-h-16" /></Field>
            {o.status === "purchased" && (
              <div className="rounded-lg border border-accent/40 bg-accent/5 p-4">
                <Field label="Худалдагчийн трак код" hint="Оруулахад ачаа болж, захиалга «Ачаа болсон» төлөвт шилжинэ">
                  <div className="flex gap-2"><Input value={track} onChange={(e) => setTrack(e.target.value)} className="font-mono" /><Button variant="accent" onClick={toParcel}>Ачаа үүсгэх</Button></div>
                </Field>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}

function TabBtn({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className={cn("flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm", on ? "border-brand bg-brand text-white" : "border-line bg-panel")}>{children}</button>;
}

