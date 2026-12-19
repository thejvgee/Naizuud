"use client";
import { useState } from "react";
import { DELIVERY_STATUS, ops } from "@/lib/ops-api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Delivery, DeliveryStatus } from "@/lib/types";
import { dt, money } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Switch, Table } from "@/components/ui";

const TONE: Record<DeliveryStatus, "orange" | "blue" | "green" | "gray"> = {
  requested: "orange", assigned: "blue", out: "blue", delivered: "green", cancelled: "gray",
};

export default function Deliveries() {
  const lk = useLookup();
  const { data, reload } = useLoad(() => ops.deliveries());
  const [st, setSt] = useState<DeliveryStatus | "active" | "">("active");
  const [edit, setEdit] = useState<Delivery | null>(null);
  const list = (data ?? []).filter((d) => !st || (st === "active" ? !["delivered", "cancelled"].includes(d.status) : d.status === st));

  return (
    <>
      <PageHeader title="Хүргэлт" desc="Харилцагч УБ-д ирсэн, төлбөр төлсөн ачаагаа гэрт нь хүргүүлэх хүсэлт өгнө. «Хүргэсэн» болгоход ачаа олгосон төлөвт шилжинэ." />
      <Card className="mb-4 p-3">
        <Select value={st} onChange={(e) => setSt(e.target.value as typeof st)} className="sm:w-64">
          <option value="active">Идэвхтэй</option>
          <option value="">Бүгд</option>
          {Object.entries(DELIVERY_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Card>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Хаяг", "Ачаа", "Төлбөр", "Жолооч", "Төлөв"]} empty={data && !list.length && <Empty>Хүргэлт алга.</Empty>}>
          {list.map((d) => {
            const c = lk.customer(d.customer_id);
            return (
              <tr key={d.id} className="cursor-pointer hover:bg-muted/60" onClick={() => setEdit(d)}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(d.created_at)}</td>
                <td><div className="font-medium">{c?.customer_code} · {d.phone}</div><div className="text-xs text-mut">{c?.name}</div></td>
                <td className="max-w-xs text-sm">{d.address}{d.note && <div className="text-xs text-mut">{d.note}</div>}</td>
                <td>{d.parcel_ids.length}</td>
                <td>{money(d.fee)} {d.fee_paid ? <Badge tone="green">Төлсөн</Badge> : <Badge tone="orange">Төлөөгүй</Badge>}</td>
                <td>{d.driver || "—"}</td>
                <td><Badge tone={TONE[d.status]}>{DELIVERY_STATUS[d.status]}</Badge></td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Edit value={edit} onClose={() => setEdit(null)} onSaved={reload} />
    </>
  );
}

function Edit({ value, onClose, onSaved }: { value: Delivery | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState(value);
  const [key, setKey] = useState(value);
  if (value !== key) { setKey(value); setD(value); }
  if (!d) return null;
  const save = async () => {
    try { await ops.updateDelivery(d.id, { status: d.status, driver: d.driver, fee_paid: d.fee_paid }); toast("Хадгаллаа"); onSaved(); onClose(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  const closed = value?.status === "delivered" || value?.status === "cancelled";
  return (
    <Dialog open onClose={onClose} title="Хүргэлт"
      footer={<><Button variant="outline" onClick={onClose}>Хаах</Button>{!closed && <Button onClick={save}>Хадгалах</Button>}</>}>
      <div className="grid gap-3">
        <p className="text-sm"><b>{d.address}</b><br /><span className="text-mut">{d.phone}{d.note && ` · ${d.note}`}</span></p>
        <Field label="Жолооч"><Input value={d.driver} disabled={closed} onChange={(e) => setD({ ...d, driver: e.target.value })} placeholder="Нэр, утас" /></Field>
        <Field label="Төлөв">
          <Select value={d.status} disabled={closed} onChange={(e) => setD({ ...d, status: e.target.value as DeliveryStatus })}>
            {Object.entries(DELIVERY_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Switch checked={d.fee_paid} onChange={(v) => !closed && setD({ ...d, fee_paid: v })} label={`Хүргэлтийн төлбөр ${money(d.fee)} ${d.fee_paid ? "төлсөн" : "төлөөгүй"}`} />
      </div>
    </Dialog>
  );
}
