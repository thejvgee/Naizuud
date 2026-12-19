"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { MOCK_NOTE, ops } from "@/lib/ops-api";
import { isMock } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import { PAYMENT_METHOD_LABEL, money } from "@/lib/format";
import { Button, Card, Empty, Field, Input, PageHeader, Select, Stat, Table } from "@/components/ui";

const CATS = ["Түрээс", "Цалин", "Тээвэр, түлш", "Түншийн төлбөр (нэмэлт)", "Гааль, татвар", "Сав баглаа", "Цахилгаан, интернэт", "Маркетинг", "Бусад"];
const thisMonth = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 7);
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

export default function Finance() {
  const toast = useToast();
  const lk = useLookup();
  const [month, setMonth] = useState(thisMonth());
  const pnl = useLoad(() => ops.pnl(month), [month]);
  const ex = useLoad(() => ops.expenses(month), [month]);
  const [f, setF] = useState({ spent_on: today(), category: CATS[0], amount: "", note: "", branch_id: "" });

  const add = async () => {
    if (!(Number(f.amount) > 0)) { toast("Дүн оруулна уу", "err"); return; }
    try {
      await ops.createExpense({ spent_on: f.spent_on, category: f.category, amount: Number(f.amount), note: f.note, branch_id: f.branch_id || null });
      setF({ ...f, amount: "", note: "" });
      toast("Нэмлээ"); ex.reload(); pnl.reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const del = async (id: string) => {
    if (!confirm("Устгах уу?")) return;
    try { await ops.deleteExpense(id); ex.reload(); pnl.reload(); } catch (e) { toast((e as Error).message, "err"); }
  };
  const p = pnl.data;

  return (
    <>
      <PageHeader title="Зардал, ашиг" desc="Сарын орлого, зардал, цэвэр ашиг. Түншийн нэхэмжлэл (ачилт) автоматаар зардалд тооцогдоно."
        actions={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />} />
      {isMock && <p className="mb-4 rounded-lg bg-accent/10 p-3 text-sm">{MOCK_NOTE}</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Орлого" value={money(p?.revenue_total)} tone="brand" sub={p?.discounts ? `Хөнгөлөлт −${money(p.discounts)}` : undefined} />
        <Stat label="Түншийн зардал" value={money(p?.partner_cost)} />
        <Stat label="Бусад зардал" value={money((p?.expense_total ?? 0) + (p?.compensation ?? 0) + (p?.referral ?? 0))} />
        <Stat label="Цэвэр ашиг" value={money(p?.profit)} tone="accent" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Орлого, зардлын задаргаа">
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
            {Object.entries(p?.revenue ?? {}).map(([k, v]) => <Row key={k} k={`Орлого · ${PAYMENT_METHOD_LABEL[k] ?? k}`} v={v} />)}
            {!!p?.delivery_fees && <Row k="Үүнээс хүргэлтийн төлбөр" v={p.delivery_fees} />}
            <div className="col-span-2 my-1 border-t border-line" />
            <Row k="Түншийн нэхэмжлэл (ачилт)" v={-(p?.partner_cost ?? 0)} />
            {Object.entries(p?.expenses ?? {}).map(([k, v]) => <Row key={k} k={k} v={-v} />)}
            {!!p?.compensation && <Row k="Гомдлын нөхөн төлбөр" v={-p.compensation} />}
            {!!p?.referral && <Row k="Урилгын урамшуулал" v={-p.referral} />}
            <div className="col-span-2 my-1 border-t border-line" />
            <dt className="font-bold">Цэвэр ашиг</dt><dd className="text-right font-bold">{money(p?.profit)}</dd>
          </dl>
        </Card>
        <Card title="Зардал нэмэх">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Огноо"><Input type="date" value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} /></Field>
            <Field label="Ангилал">
              <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</Select>
            </Field>
            <Field label="Дүн (₮)"><Input type="number" min="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Салбар">
              <Select value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>
                <option value="">Ерөнхий</option>
                {lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="Тайлбар" className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          </div>
          <Button className="mt-3" onClick={add} disabled={isMock}><Plus size={16} />Нэмэх</Button>
        </Card>
      </div>
      <Card title="Зардлын жагсаалт" className="mt-4 p-0 [&>div:first-child]:px-5 [&>div:first-child]:pt-5">
        <Table head={["Огноо", "Ангилал", "Тайлбар", "Салбар", "Дүн", ""]} empty={ex.data && !ex.data.length && <Empty>Энэ сард зардал бүртгээгүй.</Empty>}>
          {ex.data?.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap text-mut">{e.spent_on}</td>
              <td>{e.category}</td>
              <td className="max-w-xs truncate">{e.note}</td>
              <td className="text-mut">{lk.branch(e.branch_id)?.name ?? "—"}</td>
              <td className="font-semibold">{money(e.amount)}</td>
              <td className="text-right"><Button size="sm" variant="ghost" onClick={() => del(e.id)} aria-label="Устгах"><Trash2 size={15} /></Button></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

function Row({ k, v }: { k: string; v: number }) {
  return <><dt className="text-mut">{k}</dt><dd className={v < 0 ? "text-right text-red-600" : "text-right"}>{money(v)}</dd></>;
}
