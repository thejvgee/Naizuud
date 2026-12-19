"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import { dt } from "@/lib/format";
import { Badge, Card, Empty, Input, PageHeader, Table } from "@/components/ui";

const ACTION: Record<string, string> = {
  "parcel.update": "Ачаа засав", "parcel.import": "Импорт", "parcel.bulk_status": "Олноор төлөв солив", "parcel.delete": "Ачаа устгав",
  "route.create": "Чиглэл нэмэв", "route.update": "Чиглэл засав", "route.delete": "Чиглэл устгав",
  "branch.create": "Салбар нэмэв", "branch.update": "Салбар засав", "branch.delete": "Салбар устгав",
  "profile.create": "Хэрэглэгч нэмэв", "profile.update": "Хэрэглэгч засав",
  "order.update": "Захиалга засав", "order.to_parcel": "Захиалгаас ачаа", "payment.create": "Төлбөр бүртгэв",
  "notification.send": "Мэдэгдэл илгээв", "settings.update": "Тохиргоо засав", "payment.qpay_paid": "QPay төлөгдсөн",
};

export default function Audit() {
  const { data } = useLoad(() => Promise.all([api.listAudit(), api.listProfiles()]));
  const lk = useLookup();
  const [q, setQ] = useState("");
  // UUID-г ойлгомжтой нэр болгоно
  const label = (k: string, v: unknown) => {
    if (v == null) return "—";
    const id = String(v);
    if (k === "status_id") return lk.status(id)?.name ?? id;
    if (k === "route_id") return lk.route(id)?.name ?? id;
    if (k === "branch_id") return lk.branch(id)?.name ?? id;
    if (k === "customer_id") return lk.customer(id)?.phone ?? id;
    return id;
  };
  const [logs, people] = data ?? [[], []];
  const who = (id: string | null) => people.find((p) => p.id === id);
  const list = logs.filter((l) => !q || JSON.stringify(l).toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader title="Үйлдлийн лог" desc="Хэн, хэзээ, юуг өөрчилсөн. Лог устгагдахгүй." />
      <Card className="mb-4 p-3"><Input placeholder="Трак код, үйлдэл, утсаар хайх" value={q} onChange={(e) => setQ(e.target.value)} /></Card>
      <Card className="p-0">
        <Table head={["Хугацаа", "Хэн", "Үйлдэл", "Объект", "Өөрчлөлт"]} empty={data && !list.length && <Empty>Одоогоор бүртгэл алга. Систем дээр өөрчлөлт хийхэд энд гарна.</Empty>}>
          {list.map((l) => (
            <tr key={l.id}>
              <td className="text-xs whitespace-nowrap text-mut">{dt(l.created_at)}</td>
              <td>{who(l.actor_id)?.name ?? "—"}<div className="text-xs text-mut">{who(l.actor_id)?.phone}</div></td>
              <td><Badge tone={l.action.endsWith("delete") ? "red" : "blue"}>{ACTION[l.action] ?? l.action}</Badge></td>
              <td className="font-mono text-xs">{l.entity_id}</td>
              <td className="max-w-md">
                {Object.entries(l.data).map(([k, v]) => (
                  <div key={k} className="truncate text-xs"><span className="text-mut">{k}:</span> {Array.isArray(v) && v.length === 2 ? `${label(k, v[0])} → ${label(k, v[1])}` : label(k, v)}</div>
                ))}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
