"use client";
import { useState } from "react";
import { Copy, KeyRound, Plus } from "lucide-react";
import { ops } from "@/lib/ops-api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Partner } from "@/lib/types";
import { dt } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, Switch, Table } from "@/components/ui";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

export default function Partners() {
  const lk = useLookup();
  const toast = useToast();
  const { data, reload } = useLoad(() => ops.partners());
  const [edit, setEdit] = useState<Partial<Partner> | null>(null);
  const [key, setKey] = useState<{ name: string; key: string } | null>(null);

  const save = async (p: Partial<Partner> & { rotate?: boolean }) => {
    try {
      const r = await ops.savePartner({ id: p.id, name: p.name ?? "", route_id: p.route_id ?? "", active: p.active, rotate: p.rotate });
      if (r.api_key) setKey({ name: r.partner.name, key: r.api_key });
      toast("Хадгаллаа"); setEdit(null); reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <>
      <PageHeader title="Түнш (API)" desc="Хятад, Япон, АНУ-ын агуулахын түнш Excel илгээхийн оронд ачааны мэдээллээ API-аар шууд оруулна. Түнш зөвхөн өөрийн чиглэлд ачаа нэмж, төлвийг «хүлээн авсан / илгээсэн» болгоно."
        actions={<Button onClick={() => setEdit({ name: "", route_id: lk.routes[0]?.id, active: true })}><Plus size={16} />Шинэ түнш</Button>} />
      <Card className="mb-4 p-0">
        <Table head={["Нэр", "Чиглэл", "Түлхүүр", "Үүсгэсэн", "Төлөв", ""]} empty={data && !data.length && <Empty>Түнш алга.</Empty>}>
          {(data ?? []).map((p) => (
            <tr key={p.id}>
              <td className="font-semibold">{p.name}</td>
              <td>{lk.route(p.route_id)?.name}</td>
              <td className="font-mono text-xs">nzk_…{p.key_hint}</td>
              <td className="text-xs text-mut">{dt(p.created_at)}</td>
              <td><Badge tone={p.active ? "green" : "gray"}>{p.active ? "Идэвхтэй" : "Хаасан"}</Badge></td>
              <td className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => setEdit(p)}>Засах</Button>
                <Button size="sm" variant="outline" onClick={() => save({ ...p, rotate: true })}><KeyRound size={14} />Шинэ түлхүүр</Button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="API заавар (түншид илгээнэ)">
        <div className="grid gap-3 text-sm">
          <p>Бүх хүсэлтэд <code className="rounded bg-muted px-1">X-Api-Key: nzk_…</code> толгой заавал. Түлхүүрийг зөвхөн нэг удаа харуулна, алдвал «Шинэ түлхүүр».</p>
          <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs">{`# Ачаа нэмэх / шинэчлэх (нэг дор 1000 хүртэл)
curl -X POST ${API}/partner/v1/parcels \\
  -H "X-Api-Key: nzk_..." -H "Content-Type: application/json" \\
  -d '{"rows":[{"track_code":"SF1234567890","customer_code":"NZ1001",
        "weight_kg":2.4,"length_cm":40,"width_cm":30,"height_cm":20,
        "shipment_code":"ER-2612-001","status":"received"}]}'
# status: "received" (агуулахад ирсэн) | "shipped" (илгээсэн)

# Ачааны зураг
curl -X POST ${API}/partner/v1/parcels/SF1234567890/photo \\
  -H "X-Api-Key: nzk_..." -H "Content-Type: image/jpeg" --data-binary @photo.jpg

# Сүүлд өөрчлөгдсөн ачаа (анхдагч: сүүлийн 7 хоног)
curl "${API}/partner/v1/parcels?since=2026-12-01T00:00:00Z" -H "X-Api-Key: nzk_..."`}</pre>
        </div>
      </Card>

      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={edit.id ? edit.name ?? "" : "Шинэ түнш"}
          footer={<><Button variant="outline" onClick={() => setEdit(null)}>Болих</Button><Button onClick={() => save(edit)}>{edit.id ? "Хадгалах" : "Үүсгэж түлхүүр авах"}</Button></>}>
          <div className="grid gap-3">
            <Field label="Нэр"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Эрээн агуулах" /></Field>
            <Field label="Чиглэл">
              <Select value={edit.route_id} onChange={(e) => setEdit({ ...edit, route_id: e.target.value })}>
                {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            {edit.id && <Switch checked={!!edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={edit.active ? "Идэвхтэй" : "Хаасан (түлхүүр ажиллахгүй)"} />}
          </div>
        </Dialog>
      )}

      {key && (
        <Dialog open onClose={() => setKey(null)} title={`${key.name} — API түлхүүр`}
          footer={<Button onClick={() => setKey(null)}>Хадгалсан, хаах</Button>}>
          <p className="mb-3 text-sm text-red-600">Энэ түлхүүрийг <b>зөвхөн одоо</b> харуулж байна. Түншид аюулгүй замаар илгээгээд хаана уу.</p>
          <div className="flex gap-2">
            <Input readOnly value={key.key} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button variant="outline" aria-label="Хуулах" onClick={() => navigator.clipboard.writeText(key.key).then(() => toast("Хуулсан"))}><Copy size={16} /></Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
