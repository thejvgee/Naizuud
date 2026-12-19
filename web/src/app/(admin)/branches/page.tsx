"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Branch } from "@/lib/types";
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Switch } from "@/components/ui";

const blank: Branch = { id: "", name: "", address: "", phone: "", hours: "10:00–20:00", active: true };

export default function Branches() {
  const { data, reload } = useLoad(() => api.listBranches());
  const lk = useLookup();
  const toast = useToast();
  const [edit, setEdit] = useState<Branch | null>(null);

  const save = async () => {
    if (!edit?.name.trim()) return toast("Нэр оруулна уу", "err");
    await api.saveBranch(edit);
    toast("Хадгаллаа"); setEdit(null); reload(); lk.refresh();
  };
  const del = async () => {
    try { await api.deleteBranch(edit!.id); toast("Устгалаа"); setEdit(null); reload(); lk.refresh(); }
    catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <>
      <PageHeader title="Салбар" desc="Ачаа олгох цэгүүд. Харилцагч аль салбараас авахаа апп-аас сонгоно."
        actions={<Button variant="accent" onClick={() => setEdit({ ...blank })}><Plus size={16} />Салбар нэмэх</Button>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((b) => (
          <Card key={b.id} title={<span className="flex items-center gap-2">{b.name}{!b.active && <Badge tone="red">Хаалттай</Badge>}</span>}
            action={<Button variant="outline" size="sm" onClick={() => setEdit({ ...b })}>Засах</Button>}>
            <p className="text-sm">{b.address}</p>
            <p className="mt-2 text-sm text-mut">{b.phone} · {b.hours}</p>
          </Card>
        ))}
      </div>
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Салбар засах" : "Шинэ салбар"}
        footer={edit && <>
          {edit.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={del}>Устгах</Button>}
          <Button variant="outline" onClick={() => setEdit(null)}>Болих</Button><Button onClick={save}>Хадгалах</Button>
        </>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="Нэр"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Хаяг"><Input value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Утас"><Input value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
              <Field label="Цагийн хуваарь"><Input value={edit.hours} onChange={(e) => setEdit({ ...edit, hours: e.target.value })} /></Field>
            </div>
            <Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Нээлттэй" />
          </div>
        )}
      </Dialog>
    </>
  );
}
