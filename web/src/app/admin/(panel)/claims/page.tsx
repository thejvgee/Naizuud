"use client";
import { useState } from "react";
import { CLAIM_STATUS, CLAIM_TYPE, ops } from "@/lib/ops-api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Claim, ClaimStatus } from "@/lib/types";
import { dt, money } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { PhotoPanel } from "@/components/OpsPanels";
import { useAuthRole } from "@/components/Shell";

const TONE: Record<ClaimStatus, "orange" | "blue" | "green" | "gray"> = { open: "orange", reviewing: "blue", resolved: "green", rejected: "gray" };

export default function Claims() {
  const lk = useLookup();
  const { data, reload } = useLoad(() => ops.claims());
  const [st, setSt] = useState<ClaimStatus | "active" | "">("active");
  const [edit, setEdit] = useState<Claim | null>(null);
  const list = (data ?? []).filter((c) => !st || (st === "active" ? c.status === "open" || c.status === "reviewing" : c.status === st));
  const open = (data ?? []).filter((c) => c.status === "open").length;

  return (
    <>
      <PageHeader title="Гомдол" desc={`Эвдэрсэн, дутуу, буруу ачааны гомдол. Нөхөн төлбөр харилцагчийн түрийвчинд орно.${open ? ` Шинэ: ${open}` : ""}`} />
      <Card className="mb-4 p-3">
        <Select value={st} onChange={(e) => setSt(e.target.value as typeof st)} className="sm:w-64">
          <option value="active">Шийдвэрлээгүй</option>
          <option value="">Бүгд</option>
          {Object.entries(CLAIM_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Card>
      <Card className="p-0">
        <Table head={["Огноо", "Харилцагч", "Төрөл", "Тайлбар", "Нөхөн төлбөр", "Төлөв"]} empty={data && !list.length && <Empty>Гомдол алга.</Empty>}>
          {list.map((c) => {
            const u = lk.customer(c.customer_id);
            return (
              <tr key={c.id} className="cursor-pointer hover:bg-muted/60" onClick={() => setEdit(c)}>
                <td className="text-xs whitespace-nowrap text-mut">{dt(c.created_at)}</td>
                <td><div className="font-medium">{u?.customer_code} · {u?.phone}</div></td>
                <td>{CLAIM_TYPE[c.type]}</td>
                <td className="max-w-sm truncate text-sm">{c.description}</td>
                <td>{c.compensation ? money(c.compensation) : "—"}</td>
                <td><Badge tone={TONE[c.status]}>{CLAIM_STATUS[c.status]}</Badge></td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Edit value={edit} onClose={() => setEdit(null)} onSaved={reload} />
    </>
  );
}

function Edit({ value, onClose, onSaved }: { value: Claim | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const role = useAuthRole();
  const [c, setC] = useState(value);
  const [key, setKey] = useState(value);
  if (value !== key) { setKey(value); setC(value); }
  if (!c) return null;
  const done = !!value?.compensated_at || value?.status === "rejected";
  const save = async () => {
    try { await ops.updateClaim(c.id, { status: c.status, resolution: c.resolution, compensation: +c.compensation || 0 }); toast("Хадгаллаа"); onSaved(); onClose(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <Dialog open wide onClose={onClose} title={`Гомдол · ${CLAIM_TYPE[c.type]}`}
      footer={<><Button variant="outline" onClick={onClose}>Хаах</Button>{role === "admin" && !done && <Button onClick={save}>Хадгалах</Button>}</>}>
      <div className="grid gap-3">
        <p className="rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap">{c.description}</p>
        {c.parcel_id && <div><div className="mb-1 text-sm font-medium">Ачааны зураг</div><PhotoPanel parcelId={c.parcel_id} compact /></div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Төлөв">
            <Select value={c.status} disabled={done || role !== "admin"} onChange={(e) => setC({ ...c, status: e.target.value as ClaimStatus })}>
              {Object.entries(CLAIM_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Нөхөн төлбөр (₮)" hint="«Шийдвэрлэсэн» болгоход түрийвчинд нэг удаа орно">
            <Input type="number" min="0" disabled={done || role !== "admin"} value={c.compensation || ""} onChange={(e) => setC({ ...c, compensation: +e.target.value })} />
          </Field>
        </div>
        <Field label="Хариу / шийдвэр" hint="Харилцагчид харагдана"><Textarea disabled={done || role !== "admin"} value={c.resolution} onChange={(e) => setC({ ...c, resolution: e.target.value })} /></Field>
        {value?.compensated_at && <p className="text-sm text-emerald-600">{money(value.compensation)} түрийвчинд орсон · {dt(value.compensated_at)}</p>}
      </div>
    </Dialog>
  );
}
