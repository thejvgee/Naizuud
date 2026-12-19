"use client";
import { useState } from "react";
import { Send } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup, useToast } from "@/lib/hooks";
import type { Notification } from "@/lib/types";
import { dt, normPhone } from "@/lib/format";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";

const TARGET: Record<Notification["target"], string> = { all: "Бүх харилцагч", branch: "Салбарын харилцагчид", route: "Чиглэлийн харилцагчид", customer: "Нэг харилцагч" };

export default function Notifications() {
  const { data, reload } = useLoad(() => api.listNotifications());
  const lk = useLookup();
  const toast = useToast();
  const [f, setF] = useState({ title: "", body: "", target: "all" as Notification["target"], target_id: "", phone: "" });
  const [confirm, setConfirm] = useState(false);

  const send = async () => {
    if (!f.title.trim() || !f.body.trim()) return toast("Гарчиг, агуулга оруулна уу", "err");
    let target_id: string | null = f.target_id || null;
    if (f.target === "customer") {
      const c = lk.customers.find((x) => x.phone === normPhone(f.phone));
      if (!c) return toast("Харилцагч олдсонгүй", "err");
      target_id = c.id;
    }
    if (!confirm) return setConfirm(true);
    const n = await api.sendNotification({ title: f.title, body: f.body, target: f.target, target_id });
    toast(`${n.sent_count} хүнд илгээлээ`);
    setF({ title: "", body: "", target: "all", target_id: "", phone: "" }); setConfirm(false); reload();
  };

  const targetName = (n: Notification) =>
    n.target === "branch" ? lk.branch(n.target_id)?.name : n.target === "route" ? lk.route(n.target_id)?.name : n.target === "customer" ? lk.customer(n.target_id)?.phone : "";

  return (
    <>
      <PageHeader title="Мэдэгдэл" desc="Харилцагчийн апп руу push мэдэгдэл илгээх. Төлөв солигдоход автомат мэдэгдлийг Чиглэл хэсэгт тохируулна." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Шинэ мэдэгдэл">
          <div className="grid gap-3">
            <Field label="Хэнд">
              <Select value={f.target} onChange={(e) => { setF({ ...f, target: e.target.value as Notification["target"], target_id: "" }); setConfirm(false); }}>
                {Object.entries(TARGET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            {f.target === "branch" && <Field label="Салбар"><Select value={f.target_id} onChange={(e) => setF({ ...f, target_id: e.target.value })}><option value="">Сонгох…</option>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
            {f.target === "route" && <Field label="Чиглэл" hint="Энэ чиглэлд ачаатай харилцагчид"><Select value={f.target_id} onChange={(e) => setF({ ...f, target_id: e.target.value })}><option value="">Сонгох…</option>{lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>}
            {f.target === "customer" && <Field label="Утас"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>}
            <Field label="Гарчиг"><Input value={f.title} maxLength={60} onChange={(e) => { setF({ ...f, title: e.target.value }); setConfirm(false); }} /></Field>
            <Field label="Агуулга" hint={`${f.body.length}/240`}><Textarea value={f.body} maxLength={240} onChange={(e) => { setF({ ...f, body: e.target.value }); setConfirm(false); }} /></Field>
            <Button variant={confirm ? "danger" : "accent"} onClick={send}><Send size={16} />{confirm ? `Тийм, ${TARGET[f.target].toLowerCase()} руу илгээх` : "Илгээх"}</Button>
          </div>
        </Card>
        <Card title="Илгээсэн түүх">
          <div className="grid gap-3">
            {data?.map((n) => (
              <div key={n.id} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center gap-2"><b>{n.title}</b><Badge tone="blue">{TARGET[n.target]} {targetName(n)}</Badge><span className="ml-auto text-xs text-mut">{dt(n.created_at)}</span></div>
                <p className="mt-1 text-sm">{n.body}</p>
                <p className="mt-1 text-xs text-mut">{n.sent_count} хүнд</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
