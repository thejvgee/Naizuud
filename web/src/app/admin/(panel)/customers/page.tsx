"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import type { Profile } from "@/lib/types";
import { day, money } from "@/lib/format";
import { Badge, Button, Card, Empty, Input, PageHeader, Table } from "@/components/ui";
import { ProfileDialog } from "@/components/ProfileDialog";

export default function Customers() {
  const [q, setQ] = useState("");
  const { data, reload } = useLoad(() => api.listProfiles("customer", q), [q]);
  const { data: parcels } = useLoad(() => api.listParcels({}));
  const lk = useLookup();
  const [edit, setEdit] = useState<Profile | null>(null);

  const stats = useMemo(() => {
    const m = new Map<string, { n: number; due: number; ready: number }>();
    parcels?.forEach((p) => {
      if (!p.customer_id) return;
      const s = m.get(p.customer_id) ?? { n: 0, due: 0, ready: 0 };
      s.n++;
      if (!p.paid) s.due += p.price + (p.storage_fee ?? 0);
      if (lk.status(p.status_id)?.is_arrived) s.ready++;
      m.set(p.customer_id, s);
    });
    return m;
  }, [parcels, lk]);

  return (
    <>
      <PageHeader title="Харилцагч" desc={`${data?.length ?? 0} харилцагч`}
        actions={<Button variant="accent" onClick={() => setEdit({ id: "", phone: "", name: "", role: "customer", customer_code: null, branch_id: lk.branches[0]?.id ?? null, active: true, created_at: "" })}><Plus size={16} />Харилцагч нэмэх</Button>} />
      <Card className="mb-4 p-3"><Input placeholder="Утас, нэр, NZ кодоор хайх" value={q} onChange={(e) => setQ(e.target.value)} /></Card>
      <Card className="p-0">
        <Table head={["Код", "Утас", "Нэр", "Салбар", "Ачаа", "Авахад бэлэн", "Төлөөгүй", "Түрийвч", "Бүртгүүлсэн", ""]}
          empty={data && !data.length && <Empty>Харилцагч олдсонгүй.</Empty>}>
          {data?.map((c) => {
            const s = stats.get(c.id);
            return (
              <tr key={c.id}>
                <td><b>{c.customer_code}</b></td>
                <td>{c.phone}</td>
                <td>{c.name || <span className="text-mut">—</span>}{!!c.discount_pct && <Badge tone="orange" className="ml-1">VIP {c.discount_pct}%</Badge>}{!c.active && <Badge tone="red" className="ml-1">Хаагдсан</Badge>}</td>
                <td className="text-mut">{lk.branch(c.branch_id)?.name}</td>
                <td><Link className="font-semibold text-brand underline dark:text-blue-300" href={`/admin/parcels?q=${c.phone}`}>{s?.n ?? 0}</Link></td>
                <td>{s?.ready ? <Badge tone="orange">{s.ready}</Badge> : "—"}</td>
                <td className={s?.due ? "font-semibold text-accent" : "text-mut"}>{s?.due ? money(s.due) : "—"}</td>
                <td className={c.balance ? "font-semibold text-emerald-600" : "text-mut"}>{c.balance ? money(c.balance) : "—"}</td>
                <td className="text-mut">{day(c.created_at)}</td>
                <td className="text-right"><Button variant="outline" size="sm" onClick={() => setEdit({ ...c })}>Засах</Button></td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <ProfileDialog value={edit} onChange={setEdit} onClose={() => setEdit(null)} onSaved={reload} />
    </>
  );
}
