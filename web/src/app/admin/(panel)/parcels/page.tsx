"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Printer, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Parcel, ParcelQuery } from "@/lib/types";
import { day, kg, money } from "@/lib/format";
import { downloadXlsx } from "@/lib/excel";
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Table } from "@/components/ui";
import { ParcelDialog } from "@/components/ParcelDialog";
import { ImportDialog } from "@/components/ImportDialog";
import { LabelSheet } from "@/components/Labels";

function Parcels() {
  const sp = useSearchParams();
  const router = useRouter();
  const lk = useLookup();
  const toast = useToast();
  const [q, setQ] = useState<ParcelQuery>({
    route_id: sp.get("route") ?? "", status_id: sp.get("status") ?? "", owner: sp.get("owner") === "none" ? "none" : undefined, q: sp.get("q") ?? "",
  });
  const { data, reload } = useLoad(() => api.listParcels(q), [JSON.stringify(q)]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Parcel | null>(null);
  const [imp, setImp] = useState(false);
  const [bulk, setBulk] = useState("");
  const [printing, setPrinting] = useState<Parcel[] | null>(null);

  useEffect(() => {
    const p = new URLSearchParams();
    if (q.route_id) p.set("route", q.route_id);
    if (q.status_id) p.set("status", q.status_id);
    if (q.owner) p.set("owner", q.owner);
    router.replace("/admin/parcels" + (p.size ? "?" + p : ""), { scroll: false });
  }, [q.route_id, q.status_id, q.owner, router]);

  useEffect(() => {
    if (!printing) return;
    const h = setTimeout(() => { window.print(); setPrinting(null); }, 200);
    return () => clearTimeout(h);
  }, [printing]);

  const rows = useMemo(() => data ?? [], [data]);
  const route = lk.route(q.route_id);
  const selected = rows.filter((p) => sel.has(p.id));
  const commonRoute = selected.length && selected.every((p) => p.route_id === selected[0].route_id) ? lk.route(selected[0].route_id) : null;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const applyBulk = async () => {
    if (!bulk) return;
    const n = await api.bulkStatus([...sel], bulk);
    toast(`${n} ачааны төлөв солигдлоо`);
    setSel(new Set()); setBulk(""); reload();
  };

  const exportXlsx = () => downloadXlsx(`achaa-${new Date().toLocaleDateString("sv")}.xlsx`, [{
    name: "Ачаа",
    rows: rows.map((p) => {
      const c = lk.customer(p.customer_id);
      return {
        "Трак код": p.track_code, "Чиглэл": lk.route(p.route_id)?.name ?? "", "Төлөв": lk.status(p.status_id)?.name ?? "",
        "Харилцагч код": c?.customer_code ?? "", "Утас": c?.phone ?? "", "Нэр": c?.name ?? "",
        "Жин кг": p.weight_kg, "Тооцох кг": p.chargeable_kg, "Дүн ₮": p.price, "Төлсөн": p.paid ? "Тийм" : "Үгүй",
        "Салбар": lk.branch(p.branch_id)?.name ?? "", "Тайлбар": p.note, "Огноо": day(p.created_at),
      };
    }),
  }]);

  return (
    <>
      <PageHeader title="Ачаа" desc={`${rows.length} ачаа${route ? ` · ${route.name}` : ""}`}
        actions={<>
          <Button variant="outline" onClick={exportXlsx}><Download size={16} />Excel татах</Button>
          <Button variant="accent" onClick={() => setImp(true)}><Upload size={16} />Трак код оруулах</Button>
        </>} />

      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
          <Input placeholder="Трак код, утас, нэр, NZ код…" value={q.q} onChange={(e) => setQ({ ...q, q: e.target.value })} />
          <Select value={q.route_id} onChange={(e) => setQ({ ...q, route_id: e.target.value, status_id: "" })}>
            <option value="">Бүх чиглэл</option>
            {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <Select value={q.status_id} onChange={(e) => setQ({ ...q, status_id: e.target.value })} disabled={!route}>
            <option value="">{route ? "Бүх төлөв" : "Эхлээд чиглэл"}</option>
            {route?.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select value={q.paid ?? ""} onChange={(e) => setQ({ ...q, paid: (e.target.value || undefined) as ParcelQuery["paid"] })}>
            <option value="">Төлбөр: бүгд</option><option value="no">Төлөөгүй</option><option value="yes">Төлсөн</option>
          </Select>
          <Select value={q.owner ?? ""} onChange={(e) => setQ({ ...q, owner: (e.target.value || undefined) as "none" })}>
            <option value="">Эзэн: бүгд</option><option value="none">Эзэнгүй</option>
          </Select>
        </div>
      </Card>

      {sel.size > 0 && (
        <div className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-brand p-3 text-white shadow-lg lg:top-2">
          <b className="mr-2">{sel.size} сонгосон</b>
          {commonRoute ? (
            <>
              <Select value={bulk} onChange={(e) => setBulk(e.target.value)} className="h-9 w-auto min-w-48 text-ink">
                <option value="">Төлөв сонгох…</option>
                {commonRoute.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <Button variant="accent" size="sm" onClick={applyBulk} disabled={!bulk}>Төлөв солих</Button>
            </>
          ) : <span className="text-sm text-blue-100">Төлөв солихын тулд нэг чиглэлийн ачаа сонгоно уу</span>}
          <Button variant="outline" size="sm" className="ml-auto text-ink" onClick={() => setPrinting(selected)}><Printer size={14} />Шошго</Button>
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10" onClick={() => setSel(new Set())}>Цуцлах</Button>
        </div>
      )}

      <Card className="p-0">
        <Table head={[
          <input key="a" type="checkbox" aria-label="Бүгдийг сонгох" checked={rows.length > 0 && sel.size === rows.length} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />,
          "Трак код", "Харилцагч", "Чиглэл / төлөв", "Жин", "Дүн", "Огноо",
        ]} empty={data && !rows.length && <Empty>Шүүлтэд тохирох ачаа алга.</Empty>}>
          {rows.map((p) => {
            const c = lk.customer(p.customer_id);
            const s = lk.status(p.status_id);
            return (
              <tr key={p.id} className="cursor-pointer" onClick={() => setOpen(p)}>
                <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Сонгох" checked={sel.has(p.id)} onChange={() => toggle(p.id)} /></td>
                <td><b className="font-mono text-[13px]">{p.track_code}</b>{p.note && <div className="text-xs text-mut">{p.note}</div>}</td>
                <td>{c ? <><div className="font-medium">{c.phone}</div><div className="text-xs text-mut">{c.customer_code} {c.name}</div></> : <Badge tone="red">Эзэнгүй</Badge>}</td>
                <td><div className="text-xs text-mut">{lk.route(p.route_id)?.name}</div><Badge tone={s?.is_final ? "green" : s?.is_arrived ? "orange" : "blue"}>{s?.name}</Badge></td>
                <td className="whitespace-nowrap">{kg(p.chargeable_kg)}</td>
                <td className="whitespace-nowrap"><div className="font-semibold">{money(p.price)}</div>{p.price > 0 && <Badge tone={p.paid ? "green" : "orange"}>{p.paid ? "Төлсөн" : "Төлөөгүй"}</Badge>}</td>
                <td className="text-xs whitespace-nowrap text-mut">{day(p.created_at)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <ParcelDialog parcel={open} onClose={() => setOpen(null)} onSaved={reload} />
      <ImportDialog open={imp} onClose={() => setImp(false)} onDone={reload} />
      {printing && <div className="hidden print:block"><LabelSheet parcels={printing} /></div>}
    </>
  );
}

export default function Page() {
  return <Suspense><Parcels /></Suspense>;
}
