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
  const [kind, setKind] = useState<"" | "ub" | "province">("");
  const [edit, setEdit] = useState<Delivery | null>(null);
  const list = (data ?? []).filter((d) => (!st || (st === "active" ? !["delivered", "cancelled"].includes(d.status) : d.status === st)) && (!kind || (d.kind ?? "ub") === kind));

  return (
    <>
      <PageHeader title="Хүргэлт" desc="УБ дотор гэрт хүргэх болон орон нутаг (аймаг) руу унаа, шуудангаар илгээх хүсэлт. «Хүргэсэн» болгоход ачаа олгосон төлөвт шилжинэ." />
      <Card className="mb-4 flex flex-wrap gap-2 p-3">
        <Select value={st} onChange={(e) => setSt(e.target.value as typeof st)} className="sm:w-64">
          <option value="active">Идэвхтэй</option>
          <option value="">Бүгд</option>
          {Object.entries(DELIVERY_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="sm:w-56">
          <option value="">УБ + орон нутаг</option>
          <option value="ub">Зөвхөн УБ</option>
          <option value="province">Зөвхөн орон нутаг</option>
        </Select>
      </Card>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Хаяг", "Ачаа", "Төлбөр", "Жолооч / тээвэр", "Төлөв"]} empty={data && !list.length && <Empty>Хүргэлт алга.</Empty>}>
          {list.map((d) => {
            const c = lk.customer(d.customer_id);
            return (
              <tr key={d.id} className="cursor-pointer hover:bg-muted/60" onClick={() => setEdit(d)}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(d.created_at)}</td>
                <td><div className="font-medium">{c?.customer_code} · {d.phone}</div><div className="text-xs text-mut">{c?.name}</div></td>
                <td className="max-w-xs text-sm">{d.kind === "province" && <Badge tone="orange" className="mr-1">{d.province}</Badge>}{d.address}{d.note && <div className="text-xs text-mut">{d.note}</div>}</td>
                <td>{d.parcel_ids.length}</td>
                <td>{money(d.fee)} {d.fee_paid ? <Badge tone="green">Төлсөн</Badge> : <Badge tone="orange">Төлөөгүй</Badge>}</td>
                <td>{d.kind === "province" ? <>{d.carrier || "—"}{d.waybill && <div className="font-mono text-xs text-mut">{d.waybill}</div>}</> : d.driver || "—"}</td>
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
    try {
      await ops.updateDelivery(d.id, {
        status: d.status, driver: d.driver, fee_paid: d.fee_paid, carrier: d.carrier ?? "", waybill: d.waybill ?? "",
        fee: !value?.fee_paid && d.fee !== value?.fee ? d.fee : undefined,
      });
      toast("Хадгаллаа"); onSaved(); onClose();
    }
    catch (e) { toast((e as Error).message, "err"); }
  };
  const closed = value?.status === "delivered" || value?.status === "cancelled";
  return (
    <Dialog open onClose={onClose} title="Хүргэлт"
      footer={<><Button variant="outline" onClick={onClose}>Хаах</Button>{!closed && <Button onClick={save}>Хадгалах</Button>}</>}>
      <div className="grid gap-3">
        <p className="text-sm">{d.kind === "province" && <Badge tone="orange" className="mr-1">{d.province}</Badge>}<b>{d.address}</b><br /><span className="text-mut">{d.phone}{d.note && ` · ${d.note}`}</span></p>
        {d.kind === "province" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Тээвэр (унаа, шуудан)"><Input value={d.carrier ?? ""} disabled={closed} onChange={(e) => setD({ ...d, carrier: e.target.value })} placeholder="Мөрөн чиглэлийн унаа" /></Field>
            <Field label="Илгээмжийн дугаар"><Input value={d.waybill ?? ""} disabled={closed} onChange={(e) => setD({ ...d, waybill: e.target.value })} /></Field>
          </div>
        ) : (
          <Field label="Жолооч"><Input value={d.driver} disabled={closed} onChange={(e) => setD({ ...d, driver: e.target.value })} placeholder="Нэр, утас" /></Field>
        )}
        {!value?.fee_paid && !closed && (
          <Field label="Хүргэлтийн төлбөр (₮)" hint="Орон нутгийн тээврийн бодит үнээр засаж болно">
            <Input type="number" min="0" value={d.fee} onChange={(e) => setD({ ...d, fee: Math.max(0, +e.target.value) })} />
          </Field>
        )}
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
