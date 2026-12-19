"use client";
import { useEffect, useRef, useState } from "react";
import { PackageCheck, PackageOpen, ScanBarcode } from "lucide-react";
import { api } from "@/lib/api";
import { useLookup, useToast } from "@/lib/hooks";
import type { Parcel, PaymentMethod, Profile } from "@/lib/types";
import { dt, kg, money, normCode, normPhone } from "@/lib/format";
import { Badge, Button, Card, Field, Input, PageHeader, Select, cn } from "@/components/ui";
import { LabelSheet } from "@/components/Labels";

type Mode = "receive" | "deliver";
interface Log { code: string; ok: boolean; msg: string; at: string }

export default function Receive() {
  const lk = useLookup();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("receive");
  const [branchId, setBranchId] = useState("");
  const [code, setCode] = useState("");
  const [log, setLog] = useState<Log[]>([]);
  const [last, setLast] = useState<Parcel | null>(null);
  const [weight, setWeight] = useState("");
  const [autoPrint, setAutoPrint] = useState(false);
  const [newRoute, setNewRoute] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  // Олгох горим
  const [cust, setCust] = useState<Profile | null>(null);
  const [ready, setReady] = useState<Parcel[]>([]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLInputElement>(null);

  const branch = branchId || lk.branches[0]?.id || "";
  useEffect(() => ref.current?.focus(), [mode, last, cust]);

  const push = (l: Omit<Log, "at">) => setLog((x) => [{ ...l, at: new Date().toISOString() }, ...x].slice(0, 50));
  const arrivedOf = (p: Parcel) => lk.route(p.route_id)?.statuses.find((s) => s.is_arrived);
  const finalOf = (p: Parcel) => lk.route(p.route_id)?.statuses.find((s) => s.is_final);

  const receive = async (raw: string) => {
    const c = normCode(raw);
    const p = await api.getParcelByCode(c);
    if (!p) { setMissing(c); push({ code: c, ok: false, msg: "Бүртгэлгүй код" }); return; }
    const st = arrivedOf(p);
    if (!st) { push({ code: c, ok: false, msg: "Чиглэлд «салбарт ирсэн» төлөв тохируулаагүй" }); return; }
    const upd = await api.updateParcel(p.id, { status_id: st.id, branch_id: branch, ...(weight ? { weight_kg: +weight } : {}), event_note: "Скан" });
    setLast(upd); setWeight(""); setMissing(null);
    push({ code: c, ok: true, msg: `${st.name}${lk.customer(p.customer_id) ? "" : " · ЭЗЭНГҮЙ"}` });
    if (autoPrint) setTimeout(() => window.print(), 150);
  };

  const createMissing = async () => {
    if (!missing) return;
    const r = lk.route(newRoute) ?? lk.routes[0];
    const st = r.statuses.find((s) => s.is_arrived) ?? r.statuses[0];
    await api.importParcels([{ track_code: missing, route_id: r.id, status_id: st.id, weight_kg: +weight || undefined }]);
    toast("Шинээр бүртгэлээ (эзэнгүй)");
    const p = await api.getParcelByCode(missing);
    setLast(p); setMissing(null); setWeight("");
  };

  const loadCustomer = async (raw: string) => {
    let customer: Profile | undefined;
    const ph = normPhone(raw);
    if (ph.length === 8 && /^\d+$/.test(raw.trim())) customer = lk.customers.find((c) => c.phone === ph);
    if (!customer) {
      const p = await api.getParcelByCode(raw);
      customer = p ? lk.customer(p.customer_id) : lk.customers.find((c) => c.customer_code === raw.trim().toUpperCase());
    }
    if (!customer) { toast("Харилцагч олдсонгүй", "err"); return; }
    const all = await api.listParcels({ q: customer.phone });
    const list = all.filter((p) => p.customer_id === customer!.id && arrivedOf(p)?.id === p.status_id);
    setCust(customer); setReady(list); setPick(new Set(list.map((p) => p.id)));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = code.trim();
    if (!v) return;
    setCode("");
    try { if (mode === "receive") await receive(v); else await loadCustomer(v); }
    catch (err) { toast((err as Error).message, "err"); }
  };

  const chosen = ready.filter((p) => pick.has(p.id));
  const due = chosen.filter((p) => !p.paid).reduce((s, p) => s + p.price, 0);

  const deliver = async (method: PaymentMethod | null) => {
    if (!cust || !chosen.length) return;
    const unpaid = chosen.filter((p) => !p.paid);
    if (method && unpaid.length) await api.createPayment({ customer_id: cust.id, amount: due, method, parcel_ids: unpaid.map((p) => p.id) });
    for (const p of chosen) { const f = finalOf(p); if (f) await api.updateParcel(p.id, { status_id: f.id, event_note: "Олгосон" }); }
    toast(`${chosen.length} ачаа олголоо`);
    setCust(null); setReady([]);
  };

  return (
    <>
      <PageHeader title="Скан / хүлээн авах" desc="USB баркод скан (эсвэл гараар) — код уншуулаад Enter" />
      <div className="mb-4 flex flex-wrap gap-2">
        {([["receive", "Салбарт хүлээн авах", PackageOpen], ["deliver", "Харилцагчид олгох", PackageCheck]] as const).map(([m, l, I]) => (
          <button key={m} onClick={() => { setMode(m); setCust(null); setLast(null); }}
            className={cn("flex h-11 items-center gap-2 rounded-lg border px-4 font-semibold", mode === m ? "border-brand bg-brand text-white" : "border-line bg-panel")}>
            <I size={18} />{l}
          </button>
        ))}
        <Select value={branch} onChange={(e) => setBranchId(e.target.value)} className="ml-auto h-11 w-auto">
          {lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <form onSubmit={submit} className="flex gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="absolute top-1/2 left-4 -translate-y-1/2 text-mut" />
              <Input ref={ref} autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="h-16 pl-14 font-mono text-xl"
                placeholder={mode === "receive" ? "Трак код уншуулна уу" : "Трак код, утас эсвэл NZ код"} />
            </div>
            <Button className="h-16 px-6">OK</Button>
          </form>

          {mode === "receive" && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label="Жин (кг, заавал биш)"><Input type="number" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} className="w-36" /></Field>
              <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />Скан бүрт шошго хэвлэх</label>
            </div>
          )}

          {missing && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm dark:bg-red-950/30">
              <b className="font-mono">{missing}</b> бүртгэлгүй байна. Шинээр (эзэнгүй) бүртгэх үү?
              <div className="mt-3 flex flex-wrap gap-2">
                <Select value={newRoute || lk.routes[0]?.id} onChange={(e) => setNewRoute(e.target.value)} className="w-auto">
                  {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
                <Button variant="accent" onClick={createMissing}>Бүртгэх</Button>
                <Button variant="ghost" onClick={() => setMissing(null)}>Алгасах</Button>
              </div>
            </div>
          )}

          {mode === "receive" && last && (() => {
            const c = lk.customer(last.customer_id);
            return (
              <div className="mt-4 rounded-xl bg-muted p-5">
                <div className="font-mono text-lg font-bold">{last.track_code}</div>
                <div className="mt-1 text-3xl font-extrabold">{c ? `${c.customer_code} · ${c.phone}` : <span className="text-red-600">ЭЗЭНГҮЙ</span>}</div>
                <div className="mt-1 text-mut">{c?.name} · {lk.route(last.route_id)?.name} · {kg(last.chargeable_kg)} · {money(last.price)}</div>
                <div className="hidden print:block"><LabelSheet parcels={[last]} /></div>
              </div>
            );
          })()}

          {mode === "deliver" && cust && (
            <div className="mt-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div><div className="text-2xl font-extrabold">{cust.customer_code} · {cust.phone}</div><div className="text-mut">{cust.name}</div></div>
                <div className="text-right"><div className="text-xs text-mut">Төлөх</div><div className="text-3xl font-extrabold text-accent">{money(due)}</div></div>
              </div>
              {ready.length === 0 ? <p className="text-mut">Олгоход бэлэн ачаа алга.</p> : (
                <div className="grid gap-2">
                  {ready.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3">
                      <input type="checkbox" checked={pick.has(p.id)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                      <span className="flex-1 font-mono text-sm">{p.track_code}</span>
                      <span className="text-sm text-mut">{kg(p.chargeable_kg)}</span>
                      <b>{money(p.price)}</b>
                      <Badge tone={p.paid ? "green" : "orange"}>{p.paid ? "Төлсөн" : "Төлөөгүй"}</Badge>
                    </label>
                  ))}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {due > 0 ? <>
                      <Button variant="accent" onClick={() => deliver("cash")}>Бэлнээр авч олгох</Button>
                      <Button variant="outline" onClick={() => deliver("transfer")}>Шилжүүлгээр авч олгох</Button>
                      <Button variant="outline" onClick={() => deliver("qpay")}>QPay-ээр төлсөн, олгох</Button>
                    </> : <Button variant="accent" onClick={() => deliver(null)} disabled={!chosen.length}>{chosen.length} ачаа олгох</Button>}
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card title="Энэ ээлжийн скан">
          {log.length === 0 ? <p className="text-sm text-mut">Скан хийгээгүй байна.</p> : (
            <ul className="grid gap-1.5 text-sm">
              {log.map((l, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className={cn("h-2 w-2 rounded-full", l.ok ? "bg-emerald-500" : "bg-red-500")} />
                  <span className="font-mono">{l.code}</span>
                  <span className="truncate text-mut">{l.msg}</span>
                  <span className="ml-auto text-xs text-mut">{dt(l.at).slice(11)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
