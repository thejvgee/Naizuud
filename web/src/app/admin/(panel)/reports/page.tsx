"use client";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import { PAYMENT_METHOD_LABEL, day, money } from "@/lib/format";
import { downloadXlsx } from "@/lib/excel";
import { ops } from "@/lib/ops-api";
import { kg } from "@/lib/format";
import { Button, Card, Field, Input, PageHeader, Stat, Table } from "@/components/ui";

const ymd = (d: Date) => d.toLocaleDateString("sv");

export default function Reports() {
  const lk = useLookup();
  const today = new Date();
  const [from, setFrom] = useState(ymd(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(ymd(today));
  const { data: parcels } = useLoad(() => api.listParcels({}));
  const { data: payments } = useLoad(() => api.listPayments());

  const r = useMemo(() => {
    // огнооны мөрийг орон нутгийн цагаар тайлбарлана
    const a = new Date(from + "T00:00:00"), b = new Date(to + "T23:59:59");
    const inR = (s: string | null) => !!s && new Date(s) >= a && new Date(s) <= b;
    const ps = (parcels ?? []).filter((p) => inR(p.created_at));
    const pays = (payments ?? []).filter((p) => p.status === "paid" && inR(p.paid_at));
    const byRoute = lk.routes.map((rt) => {
      const x = ps.filter((p) => p.route_id === rt.id);
      return { name: rt.name, n: x.length, kg: x.reduce((s, p) => s + p.chargeable_kg, 0), amount: x.reduce((s, p) => s + p.price, 0) };
    });
    const byDay = new Map<string, { n: number; rev: number }>();
    ps.forEach((p) => { const k = day(p.created_at); const v = byDay.get(k) ?? { n: 0, rev: 0 }; v.n++; byDay.set(k, v); });
    pays.forEach((p) => { const k = day(p.paid_at!); const v = byDay.get(k) ?? { n: 0, rev: 0 }; v.rev += p.amount; byDay.set(k, v); });
    return {
      ps, pays, byRoute,
      byDay: [...byDay.entries()].sort((x, y) => y[0].localeCompare(x[0])),
      revenue: pays.reduce((s, p) => s + p.amount, 0),
      byMethod: Object.keys(PAYMENT_METHOD_LABEL).map((m) => ({ m, v: pays.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0) })),
    };
  }, [parcels, payments, from, to, lk.routes]);

  const maxRoute = Math.max(1, ...r.byRoute.map((x) => x.amount));

  const exportAll = () => downloadXlsx(`tailan-${from}-${to}.xlsx`, [
    { name: "Чиглэлээр", rows: r.byRoute.map((x) => ({ "Чиглэл": x.name, "Ачаа": x.n, "Тооцох кг": +x.kg.toFixed(2), "Дүн ₮": x.amount })) },
    { name: "Өдрөөр", rows: r.byDay.map(([d, v]) => ({ "Огноо": d, "Шинэ ачаа": v.n, "Орлого ₮": v.rev })) },
    { name: "Төлбөр", rows: r.pays.map((p) => ({ "Огноо": day(p.paid_at!), "Утас": lk.customer(p.customer_id)?.phone ?? "", "Дүн ₮": p.amount, "Төрөл": PAYMENT_METHOD_LABEL[p.method], "Нэхэмжлэл": p.qpay_invoice_id ?? "" })) },
    { name: "Ачаа", rows: r.ps.map((p) => ({ "Трак код": p.track_code, "Чиглэл": lk.route(p.route_id)?.name ?? "", "Төлөв": lk.status(p.status_id)?.name ?? "", "Утас": lk.customer(p.customer_id)?.phone ?? "", "Кг": p.chargeable_kg, "Дүн ₮": p.price, "Төлсөн": p.paid ? "Тийм" : "Үгүй", "Огноо": day(p.created_at) })) },
  ]);

  return (
    <>
      <PageHeader title="Тайлан" desc="Сонгосон хугацааны ачаа, орлого"
        actions={<Button variant="accent" onClick={exportAll}><Download size={16} />Excel татах</Button>} />
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Эхлэх"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Дуусах"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Орлого" value={money(r.revenue)} tone="brand" />
        <Stat label="Шинэ ачаа" value={r.ps.length} />
        {r.byMethod.map((x) => <Stat key={x.m} label={PAYMENT_METHOD_LABEL[x.m]} value={money(x.v)} />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Чиглэлээр (тооцоолсон дүн)">
          <div className="grid gap-3">
            {r.byRoute.map((x) => (
              <div key={x.name} className="grid grid-cols-[110px_minmax(0,1fr)_110px] items-center gap-3 text-sm">
                <span className="truncate font-medium">{x.name}</span>
                <div className="h-3 rounded-full bg-muted"><div className="h-3 rounded-full bg-brand dark:bg-blue-400" style={{ width: `${(x.amount / maxRoute) * 100}%` }} /></div>
                <span className="text-right"><b>{money(x.amount)}</b><span className="block text-xs text-mut">{x.n} ачаа · {Math.round(x.kg)} кг</span></span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Өдрөөр" className="p-0 pt-5 [&>div:first-child]:px-5">
          <div className="max-h-96 overflow-auto">
            <Table head={["Огноо", "Шинэ ачаа", "Орлого"]}>
              {r.byDay.map(([d, v]) => <tr key={d}><td>{d}</td><td>{v.n}</td><td className="font-semibold">{money(v.rev)}</td></tr>)}
            </Table>
          </div>
        </Card>
      </div>
      <ShipmentProfit />
    </>
  );
}

/** Ачилт бүрийн ашиг: манай орлого ба түншийн нэхэмжлэлийн зөрүү */
function ShipmentProfit() {
  const lk = useLookup();
  const { data } = useLoad(() => ops.shipmentReport());
  const rows = data ?? [];
  const exp = () => downloadXlsx("achilt-ashig.xlsx", [{ name: "Ачилт", rows: rows.map((r) => ({
    "Код": r.code, "Чиглэл": lk.route(r.route_id)?.name ?? "", "Ачаа": r.count, "Манай кг": +r.our_kg.toFixed(2), "Түнш кг": +r.billed_kg.toFixed(2),
    "Орлого": r.revenue, "Цуглуулсан": r.collected, "Зардал ₮": Math.round(r.cost_mnt), "Ашиг": Math.round(r.revenue - r.cost_mnt),
  })) }]);
  return (
    <Card className="mt-4 p-0 pt-5 [&>div:first-child]:px-5" title="Ачилтын ашиг, түнштэй тооцоо нийлэх" action={<Button size="sm" variant="outline" onClick={exp} disabled={!rows.length}><Download size={14} />Excel</Button>}>
      <Table head={["Ачилт", "Чиглэл", "Ачаа", "Манай кг", "Түнш кг", "Зөрүү", "Орлого", "Цуглуулсан", "Зардал", "Ашиг"]}>
        {rows.map((r) => {
          const diff = r.billed_kg - r.our_kg;
          return (
            <tr key={r.id}>
              <td className="font-mono font-bold">{r.code}</td>
              <td>{lk.route(r.route_id)?.name}</td>
              <td>{r.count}</td>
              <td>{kg(r.our_kg)}</td>
              <td>{r.billed_kg ? kg(r.billed_kg) : "—"}</td>
              <td className={r.billed_kg && Math.abs(diff) > 0.5 ? "font-semibold text-red-600" : "text-mut"}>{r.billed_kg ? diff.toFixed(2) : "—"}</td>
              <td>{money(r.revenue)}</td>
              <td>{money(r.collected)}</td>
              <td>{money(r.cost_mnt)}</td>
              <td className={r.revenue - r.cost_mnt < 0 ? "font-bold text-red-600" : "font-bold text-emerald-600"}>{money(r.revenue - r.cost_mnt)}</td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
