"use client";
import { useState } from "react";
import { Printer } from "lucide-react";
import { MOCK_NOTE, ops } from "@/lib/ops-api";
import { isMock } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import { PAYMENT_METHOD_LABEL, dt, money } from "@/lib/format";
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Stat, Table, Textarea } from "@/components/ui";
import { useAuthRole } from "@/components/Shell";

export default function Cash() {
  const toast = useToast();
  const lk = useLookup();
  const role = useAuthRole();
  const cur = useLoad(() => ops.cashCurrent());
  const hist = useLoad(() => ops.cashClosings());
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const t = cur.data?.totals;
  const diff = counted === "" ? null : Number(counted) - (cur.data?.expected_cash ?? 0);

  const close = async () => {
    if (counted === "") return;
    if (diff && !note.trim()) { toast("Зөрүүтэй бол тайлбар бичнэ үү", "err"); return; }
    if (!confirm(`Ээлж хаах уу? Тоолсон бэлэн: ${money(Number(counted))}`)) return;
    setBusy(true);
    try {
      await ops.cashClose(Number(counted), note);
      toast("Ээлж хаагдлаа");
      setCounted(""); setNote("");
      cur.reload(); hist.reload();
      setTimeout(() => window.print(), 300);
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Касс" desc="Ээлжийн эцэст бэлэн мөнгөө тоолж хаана. Зөрүү гарвал админд мэдэгдэл очно."
        actions={<Button variant="outline" onClick={() => window.print()}><Printer size={16} />Хэвлэх</Button>} />
      {isMock && <p className="mb-4 rounded-lg bg-accent/10 p-3 text-sm">{MOCK_NOTE}</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Бэлэн (хүлээгдэж буй)" value={money(t?.cash)} tone="accent" />
        <Stat label="Шилжүүлэг" value={money(t?.transfer)} />
        <Stat label="QPay" value={money(t?.qpay)} />
        <Stat label="Түрийвч" value={money(t?.wallet)} />
        <Stat label="Гүйлгээ" value={t?.count ?? 0} sub={t?.discount ? `Хөнгөлөлт ${money(t.discount)}` : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card title="Ээлж хаах" className="print:hidden">
          <p className="mb-3 text-sm text-mut">Ээлж эхэлсэн: {dt(cur.data?.from)}</p>
          <div className="grid gap-3">
            <Field label="Тоолсон бэлэн мөнгө (₮)">
              <Input type="number" min="0" inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value)} className="text-lg font-bold" />
            </Field>
            {diff !== null && (
              <p className={diff === 0 ? "text-emerald-600" : "font-semibold text-red-600"}>
                {diff === 0 ? "Зөрүүгүй" : diff > 0 ? `Илүү ${money(diff)}` : `Дутуу ${money(-diff)}`}
              </p>
            )}
            <Field label="Тайлбар"><Textarea value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" /></Field>
            <Button onClick={close} disabled={busy || counted === "" || isMock}>Ээлж хаах</Button>
          </div>
        </Card>
        <Card title="Энэ ээлжийн гүйлгээ" className="p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5">
          <Table head={["Цаг", "Харилцагч", "Төрөл", "Дүн"]} empty={cur.data && !cur.data.payments.length && <Empty>Гүйлгээ алга.</Empty>}>
            {cur.data?.payments.map((p) => {
              const c = lk.customer(p.customer_id);
              return (
                <tr key={p.id}>
                  <td className="text-xs text-mut">{dt(p.paid_at ?? p.created_at).slice(11)}</td>
                  <td>{c?.customer_code} · {c?.phone}</td>
                  <td>{PAYMENT_METHOD_LABEL[p.method]}{p.promo_code && <Badge tone="orange" className="ml-1">{p.promo_code}</Badge>}</td>
                  <td className="font-semibold">{money(p.amount)}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </div>
      <Card title={role === "admin" ? "Бүх ажилтны хаалт" : "Миний хаалтууд"} className="mt-4 p-0 print:hidden [&>div:first-child]:px-5 [&>div:first-child]:pt-5">
        <Table head={["Хаасан", "Ажилтан", "Бэлэн (систем)", "Тоолсон", "Зөрүү", "Шилжүүлэг", "QPay", "Тайлбар"]}
          empty={hist.data && !hist.data.length && <Empty>Хаалт хийгдээгүй.</Empty>}>
          {hist.data?.map((h) => (
            <tr key={h.id}>
              <td className="text-xs whitespace-nowrap text-mut">{dt(h.created_at)}</td>
              <td>{h.staff_name}<div className="text-xs text-mut">{lk.branch(h.branch_id)?.name}</div></td>
              <td>{money(h.expected_cash)}</td>
              <td>{money(h.counted_cash)}</td>
              <td className={h.diff ? "font-semibold text-red-600" : "text-emerald-600"}>{h.diff ? money(h.diff) : "0"}</td>
              <td>{money(h.totals.transfer)}</td>
              <td>{money(h.totals.qpay)}</td>
              <td className="max-w-xs truncate text-sm">{h.note}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
