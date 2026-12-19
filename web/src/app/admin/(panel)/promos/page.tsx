"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { MOCK_NOTE, ops } from "@/lib/ops-api";
import { isMock } from "@/lib/api";
import { useLoad, useToast } from "@/lib/hooks";
import type { Promo } from "@/lib/types";
import { money } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Switch, Table } from "@/components/ui";

const blank = (): Promo => ({ code: "", kind: "percent", value: 10, min_amount: 0, max_uses: null, per_customer: 1, valid_until: null, active: true, note: "" });

export default function Promos() {
  const { data, reload } = useLoad(() => ops.promos());
  const [edit, setEdit] = useState<{ p: Promo; isNew: boolean } | null>(null);
  return (
    <>
      <PageHeader title="Хөнгөлөлтийн код" desc="Харилцагч төлбөр хийхдээ код оруулж хөнгөлөлт авна. Байнгын харилцагчид «Харилцагч» хэсгээс VIP % тавина."
        actions={<Button variant="accent" onClick={() => setEdit({ p: blank(), isNew: true })}><Plus size={16} />Код нэмэх</Button>} />
      {isMock && <p className="mb-4 rounded-lg bg-accent/10 p-3 text-sm">{MOCK_NOTE}</p>}
      <Card className="p-0">
        <Table head={["Код", "Хөнгөлөлт", "Доод дүн", "Ашигласан", "Нийт хөнгөлсөн", "Дуусах", "Төлөв", ""]}
          empty={data && !data.length && <Empty>Код алга.</Empty>}>
          {data?.map((p) => (
            <tr key={p.code}>
              <td className="font-mono font-bold">{p.code}<div className="font-sans text-xs font-normal text-mut">{p.note}</div></td>
              <td>{p.kind === "percent" ? `${p.value}%` : money(p.value)}</td>
              <td>{p.min_amount ? money(p.min_amount) : "—"}</td>
              <td>{p.used ?? 0}{p.max_uses ? ` / ${p.max_uses}` : ""}<div className="text-xs text-mut">Нэг хүн {p.per_customer} удаа</div></td>
              <td>{money(p.discounted ?? 0)}</td>
              <td className="text-mut">{p.valid_until ?? "—"}</td>
              <td><Badge tone={p.active ? "green" : "gray"}>{p.active ? "Идэвхтэй" : "Зогсоосон"}</Badge></td>
              <td className="text-right"><Button size="sm" variant="outline" onClick={() => setEdit({ p: { ...p }, isNew: false })}>Засах</Button></td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit && <Edit value={edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function Edit({ value, onClose, onSaved }: { value: { p: Promo; isNew: boolean }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [p, setP] = useState(value.p);
  const save = async () => {
    try { await ops.savePromo({ ...p, code: p.code.trim().toUpperCase() }, value.isNew); toast("Хадгаллаа"); onSaved(); onClose(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <Dialog open onClose={onClose} title={value.isNew ? "Шинэ код" : p.code}
      footer={<><Button variant="outline" onClick={onClose}>Болих</Button><Button onClick={save}>Хадгалах</Button></>}>
      <div className="grid gap-3">
        <Field label="Код" hint="Латин том үсэг, тоо. Жишээ: SHINE10">
          <Input value={p.code} disabled={!value.isNew} onChange={(e) => setP({ ...p, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} className="font-mono" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Төрөл">
            <Select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as Promo["kind"] })}>
              <option value="percent">Хувь (%)</option>
              <option value="amount">Тогтмол дүн (₮)</option>
            </Select>
          </Field>
          <Field label={p.kind === "percent" ? "Хувь" : "Дүн (₮)"}><Input type="number" min="0" value={p.value} onChange={(e) => setP({ ...p, value: +e.target.value })} /></Field>
          <Field label="Төлбөрийн доод дүн (₮)"><Input type="number" min="0" value={p.min_amount} onChange={(e) => setP({ ...p, min_amount: +e.target.value })} /></Field>
          <Field label="Нийт хэрэглэх тоо" hint="Хоосон = хязгааргүй"><Input type="number" min="1" value={p.max_uses ?? ""} onChange={(e) => setP({ ...p, max_uses: e.target.value ? +e.target.value : null })} /></Field>
          <Field label="Нэг харилцагч хэдэн удаа"><Input type="number" min="1" value={p.per_customer} onChange={(e) => setP({ ...p, per_customer: Math.max(1, +e.target.value) })} /></Field>
          <Field label="Дуусах огноо"><Input type="date" value={p.valid_until ?? ""} onChange={(e) => setP({ ...p, valid_until: e.target.value || null })} /></Field>
        </div>
        <Field label="Тэмдэглэл"><Input value={p.note} onChange={(e) => setP({ ...p, note: e.target.value })} placeholder="Шинэ жилийн урамшуулал" /></Field>
        <Switch checked={p.active} onChange={(v) => setP({ ...p, active: v })} label={p.active ? "Идэвхтэй" : "Зогсоосон"} />
      </div>
    </Dialog>
  );
}
