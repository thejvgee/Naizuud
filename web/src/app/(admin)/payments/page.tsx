"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import type { PaymentMethod } from "@/lib/types";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, dt, money } from "@/lib/format";
import { Badge, Card, Empty, Input, PageHeader, Select, Stat, Table } from "@/components/ui";

export default function Payments() {
  const { data } = useLoad(() => api.listPayments());
  const lk = useLookup();
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [q, setQ] = useState("");
  const list = (data ?? []).filter((p) => {
    const c = lk.customer(p.customer_id);
    return (!method || p.method === method) && (!q || [c?.phone, c?.name, c?.customer_code, p.qpay_invoice_id].join(" ").toLowerCase().includes(q.toLowerCase()));
  });
  const sum = (m: PaymentMethod) => (data ?? []).filter((p) => p.method === m && p.status === "paid").reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <PageHeader title="Төлбөр" desc="QPay төлбөр автоматаар (callback), бэлэн ба шилжүүлгийг салбар дээр бүртгэнэ" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Нийт орлого" value={money((data ?? []).filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0))} tone="brand" />
        <Stat label="QPay" value={money(sum("qpay"))} />
        <Stat label="Бэлэн" value={money(sum("cash"))} />
        <Stat label="Шилжүүлэг" value={money(sum("transfer"))} />
      </div>
      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Input placeholder="Утас, нэр, нэхэмжлэлийн дугаар" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | "")}>
            <option value="">Бүх төрөл</option>
            {Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
      </Card>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Дүн", "Төрөл", "Төлөв", "Ачаа", "Нэхэмжлэл"]} empty={data && !list.length && <Empty>Төлбөр алга.</Empty>}>
          {list.map((p) => {
            const c = lk.customer(p.customer_id);
            return (
              <tr key={p.id}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(p.paid_at ?? p.created_at)}</td>
                <td><div className="font-medium">{c?.phone}</div><div className="text-xs text-mut">{c?.customer_code} {c?.name}</div></td>
                <td className="font-semibold whitespace-nowrap">{money(p.amount)}</td>
                <td>{PAYMENT_METHOD_LABEL[p.method]}</td>
                <td><Badge tone={p.status === "paid" ? "green" : p.status === "pending" ? "orange" : "red"}>{PAYMENT_STATUS_LABEL[p.status]}</Badge></td>
                <td>{p.parcel_ids.length || (p.order_id ? "Захиалга" : "—")}</td>
                <td className="font-mono text-xs text-mut">{p.qpay_invoice_id ?? "—"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
