"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import type { PaymentMethod } from "@/lib/types";
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, dt, money } from "@/lib/format";
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Stat, Table } from "@/components/ui";
import { EBARIMT_STATUS, ops } from "@/lib/ops-api";
import { useToast } from "@/lib/hooks";

export default function Payments() {
  const { data, reload } = useLoad(() => api.listPayments());
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const retry = async (id: string) => {
    setBusy(id);
    try {
      const p = await ops.retryEbarimt(id);
      toast(p.ebarimt_status === "issued" ? "И-баримт гарлаа" : "И-баримт: " + (p.ebarimt_error || EBARIMT_STATUS[p.ebarimt_status ?? ""]), p.ebarimt_status === "issued" ? "ok" : "err");
      reload();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(""); }
  };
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
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Нийт орлого" value={money((data ?? []).filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0))} tone="brand" />
        <Stat label="QPay" value={money(sum("qpay"))} />
        <Stat label="Бэлэн" value={money(sum("cash"))} />
        <Stat label="Шилжүүлэг" value={money(sum("transfer"))} />
        <Stat label="Түрийвчээс" value={money(sum("wallet"))} />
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
        <Table head={["Огноо", "Харилцагч", "Дүн", "Төрөл", "Төлөв", "Ачаа", "И-баримт", "Нэхэмжлэл"]} empty={data && !list.length && <Empty>Төлбөр алга.</Empty>}>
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
                <td className="text-xs">
                  {p.status !== "paid" ? "—" : p.ebarimt_status === "issued" ? (
                    <div><Badge tone="green">Гарсан</Badge><div className="mt-1 font-mono text-mut">{p.ebarimt_id}</div>{p.ebarimt_lottery && <div className="text-mut">Сугалаа: {p.ebarimt_lottery}</div>}</div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Badge tone={p.ebarimt_status === "failed" ? "red" : "gray"}>{EBARIMT_STATUS[p.ebarimt_status ?? ""]}</Badge>
                      {(p.ebarimt_status === "failed" || p.ebarimt_status === "skipped" || !p.ebarimt_status) && (
                        <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => retry(p.id)} title={p.ebarimt_error ?? ""}>Дахин</Button>
                      )}
                    </div>
                  )}
                </td>
                <td className="font-mono text-xs text-mut">{p.qpay_invoice_id ?? "—"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
