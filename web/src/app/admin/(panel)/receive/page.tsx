"use client";
import { useEffect, useRef, useState } from "react";
import { PackageCheck, PackageOpen, ScanBarcode, ScanSearch, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import { useLookup, useToast } from "@/lib/hooks";
import type { Parcel, PaymentMethod, Profile } from "@/lib/types";
import { dt, kg, money, normPhone } from "@/lib/format";
import { Badge, Button, Card, Field, Input, PageHeader, Select, cn } from "@/components/ui";
import { LabelSheet } from "@/components/Labels";
import { OcrScan } from "@/components/OcrScan";
import { extractCandidates, fixLayout, type Candidates } from "@/lib/scan";
import { ops } from "@/lib/ops-api";
import { PhotoPanel } from "@/components/OpsPanels";
import { useAuthBranch } from "@/components/Shell";

type Mode = "receive" | "check" | "deliver";
interface Resolved { raw: string; source: string; tracks: { code: string; parcel: Parcel | null }[]; owner: Profile | null; layoutFixed: boolean }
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
  const [shelf, setShelf] = useState("");
  const [balance, setBalance] = useState(0);
  const myBranch = useAuthBranch();
  const [autoPrint, setAutoPrint] = useState(false);
  const [newRoute, setNewRoute] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  // Олгох горим
  const [cust, setCust] = useState<Profile | null>(null);
  const [ready, setReady] = useState<Parcel[]>([]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [promoCode, setPromoCode] = useState("");
  const [promo, setPromo] = useState<{ code: string; discount: number; key: string } | null>(null);
  const [res, setRes] = useState<Resolved | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const branch = branchId || myBranch || lk.branches[0]?.id || "";
  useEffect(() => ref.current?.focus(), [mode, last, cust]);

  const push = (l: Omit<Log, "at">) => setLog((x) => [{ ...l, at: new Date().toISOString() }, ...x].slice(0, 50));
  const arrivedOf = (p: Parcel) => lk.route(p.route_id)?.statuses.find((s) => s.is_arrived);
  const finalOf = (p: Parcel) => lk.route(p.route_id)?.statuses.find((s) => s.is_final);

  const receive = async (p: Parcel) => {
    const c = p.track_code;
    const st = arrivedOf(p);
    if (!st) { push({ code: c, ok: false, msg: "Чиглэлд «салбарт ирсэн» төлөв тохируулаагүй" }); return; }
    if (p.status_id === st.id && p.branch_id === branch && !weight) { setLast(p); push({ code: c, ok: true, msg: "Аль хэдийн хүлээн авсан" }); return; }
    // Тавиур: гараар оруулсан эсвэл тухайн харилцагчийн бусад ачаа байгаа тавиур
    let sh = shelf.trim().toUpperCase() || p.shelf || "";
    if (!sh && p.customer_id) sh = (await ops.shelfSuggest(p.customer_id, branch).catch(() => ({ shelf: "" }))).shelf;
    const upd = await api.updateParcel(p.id, { status_id: st.id, branch_id: branch, ...(weight ? { weight_kg: +weight } : {}), ...(sh ? { shelf: sh } : {}), event_note: "Скан" });
    setLast(upd); setWeight(""); setShelf(""); setMissing(null);
    push({ code: c, ok: true, msg: `${st.name}${sh ? ` · тавиур ${sh}` : ""}${lk.customer(p.customer_id) ? "" : " · ЭЗЭНГҮЙ"}` });
    if (autoPrint) setTimeout(() => window.print(), 150);
  };

  const createMissing = async () => {
    if (!missing) return;
    const r = lk.route(newRoute) ?? lk.routes[0];
    const st = r.statuses.find((s) => s.is_arrived) ?? r.statuses[0];
    const owner = res?.owner;
    await api.importParcels([{ track_code: missing, route_id: r.id, status_id: st.id, weight_kg: +weight || undefined, ...(shelf ? { shelf: shelf.trim().toUpperCase() } : {}), ...(owner ? { customer_phone: owner.phone } : {}) }]);
    toast(owner ? `Шинээр бүртгэлээ · ${owner.customer_code}` : "Шинээр бүртгэлээ (эзэнгүй)");
    const p = await api.getParcelByCode(missing);
    setLast(p); setMissing(null); setWeight(""); setShelf("");
  };

  const loadCustomer = async (raw: string) => {
    let customer: Profile | undefined;
    // Харилцагчийн апп дээрх олгох QR (NZP.<id>.<хугацаа>.<гарын үсэг>)
    const t = raw.trim();
    if (/^NZP\./i.test(t)) {
      try { customer = await ops.resolvePickup("NZP." + t.slice(4)); }
      catch (e) { toast("Олгох QR: " + (e as Error).message, "err"); return; }
    }
    const ph = normPhone(raw);
    if (!customer && ph.length === 8 && /^\d+$/.test(raw.trim())) customer = lk.customers.find((c) => c.phone === ph);
    if (!customer) {
      const p = await api.getParcelByCode(raw);
      customer = p ? lk.customer(p.customer_id) : lk.customers.find((c) => c.customer_code === raw.trim().toUpperCase());
    }
    if (!customer) { toast("Харилцагч олдсонгүй", "err"); return; }
    const all = await api.listParcels({ q: customer.phone });
    const list = all.filter((p) => p.customer_id === customer!.id && arrivedOf(p)?.id === p.status_id);
    setCust(customer); setReady(list); setPick(new Set(list.map((p) => p.id)));
    ops.wallet(customer.id).then((w) => setBalance(w.balance)).catch(() => setBalance(0));
  };

  /** Скан/OCR-ийн агуулгаас код ялгаж, бүртгэлтэй ачаа, эзнийг олно */
  const resolve = async (input: string, source: string, pre?: Candidates) => {
    const { text, changed } = fixLayout(input);
    const c = pre ?? extractCandidates(text);
    const tracks: Resolved["tracks"] = [];
    for (const t of c.tracks.slice(0, 6)) tracks.push({ code: t, parcel: await api.getParcelByCode(t) });
    const hit = tracks.find((t) => t.parcel)?.parcel ?? null;
    const owner = (hit && lk.customer(hit.customer_id)) || lk.customers.find((u) => c.customers.includes(u.customer_code ?? "")) || null;
    const r: Resolved = { raw: text, source, tracks, owner, layoutFixed: changed };
    setRes(r);
    return { r, hit, best: tracks[0]?.code ?? null };
  };

  const process = async (input: string, source: string, pre?: Candidates) => {
    if (mode === "deliver") {
      const { text } = fixLayout(input);
      if (/^NZP\./i.test(text.trim())) return loadCustomer(text.trim());
      const c = pre ?? extractCandidates(text);
      return loadCustomer(c.customers[0] ?? (c.tracks.length && !/^\d{8}$/.test(text.trim()) ? c.tracks[0] : text.trim()));
    }
    const { r, hit, best } = await resolve(input, source, pre);
    if (hit) {
      setMissing(null);
      if (mode === "receive") await receive(hit);
      else { setLast(hit); push({ code: hit.track_code, ok: true, msg: "Шалгасан" }); }
      return;
    }
    setLast(null);
    if (!best) { push({ code: "—", ok: false, msg: r.owner ? `Трак код олдсонгүй · ${r.owner.customer_code}` : "Код танигдсангүй" }); return; }
    push({ code: best, ok: false, msg: "Бүртгэлгүй код" });
    if (mode === "receive") setMissing(best);
  };

  const run = async (v: string, source = "Скан", pre?: Candidates) => {
    if (!v.trim()) return;
    setCode("");
    try { await process(v, source, pre); }
    catch (err) { toast((err as Error).message, "err"); }
  };

  const submit = (e: React.FormEvent) => { e.preventDefault(); run(code); };

  // QR доторх мөр шилжилтийг сканнер Enter болгож илгээдэг. Enter-ийн дараа 120мс дотор
  // дахин тэмдэгт ирвэл (сканнер) мөр шилжилт гэж үзнэ, ирэхгүй бол (хүн) илгээнэ.
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterTimer.current) { clearTimeout(enterTimer.current); enterTimer.current = null; }
    if (e.key === "Enter" && !e.shiftKey) enterTimer.current = setTimeout(() => { enterTimer.current = null; run(ref.current?.value ?? ""); }, 120);
  };

  const chosen = ready.filter((p) => pick.has(p.id));
  const gross = chosen.filter((p) => !p.paid).reduce((s, p) => s + p.price + (p.storage_fee ?? 0), 0);
  const promoOk = promo && promo.key === chosen.filter((p) => !p.paid).map((p) => p.id).join(",") ? promo : null;
  const due = gross - (promoOk?.discount ?? 0);
  const checkPromo = async () => {
    if (!cust || !promoCode.trim()) return;
    const ids = chosen.filter((p) => !p.paid).map((p) => p.id);
    try {
      const r = await ops.promoCheck(cust.id, ids, promoCode.trim().toUpperCase());
      setPromo({ code: promoCode.trim().toUpperCase(), discount: r.discount, key: ids.join(",") });
      toast(`Хөнгөлөлт ${money(r.discount)}`);
    } catch (e) { setPromo(null); toast((e as Error).message, "err"); }
  };

  const deliver = async (method: PaymentMethod | null) => {
    if (!cust || !chosen.length) return;
    const unpaid = chosen.filter((p) => !p.paid);
    const code = promoOk?.code;
    if (method === "wallet" && unpaid.length) await ops.payWallet(cust.id, unpaid.map((p) => p.id), code);
    else if (method && unpaid.length) await api.createPayment({ customer_id: cust.id, amount: due, method, parcel_ids: unpaid.map((p) => p.id), promo_code: code });
    for (const p of chosen) { const f = finalOf(p); if (f) await api.updateParcel(p.id, { status_id: f.id, event_note: "Олгосон" }); }
    toast(`${chosen.length} ачаа олголоо`);
    lk.refresh();
    setCust(null); setReady([]); setPromo(null); setPromoCode("");
  };

  return (
    <>
      <PageHeader title="Скан / хүлээн авах" desc="USB/Bluetooth сканнераар шошгоны QR, баркодыг уншуулна. QR доторх URL, JSON-оос трак код, NZ кодыг автоматаар ялгана. Уншигдахгүй бол «Зургаас» — OCR." />
      <div className="mb-4 flex flex-wrap gap-2">
        {([["receive", "Салбарт хүлээн авах", PackageOpen], ["check", "Шалгах (хэнийх вэ?)", ScanSearch], ["deliver", "Харилцагчид олгох", PackageCheck]] as const).map(([m, l, I]) => (
          <button key={m} onClick={() => { setMode(m); setCust(null); setLast(null); setRes(null); setMissing(null); }}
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
              <textarea ref={ref} autoFocus rows={1} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKey} aria-label="Скан"
                className="h-16 w-full resize-none rounded-lg border border-line bg-panel py-4 pr-3 pl-14 font-mono text-xl leading-8 outline-none placeholder:font-sans placeholder:text-lg focus:border-brand focus:ring-2 focus:ring-brand/20"
                placeholder={mode === "deliver" ? "Олгох QR, трак, утас эсвэл NZ код" : "QR / баркод уншуулна уу"} />
            </div>
            <OcrScan onResult={(raw, c, src) => run(raw, src, c)} />
            <Button className="h-16 px-6">OK</Button>
          </form>

          {mode !== "deliver" && res && (
            <div className="mt-4 grid gap-2 rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-mut">
                <span>{res.source}:</span>
                {res.tracks.length === 0 && <span>трак код танигдсангүй</span>}
                {res.tracks.map((t) => (
                  <button key={t.code} type="button" onClick={() => run(t.code, "Сонгосон", { tracks: [t.code], customers: [] })}
                    className={cn("rounded-full border px-2.5 py-0.5 font-mono text-xs", t.parcel ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-line hover:bg-muted")}
                    title={t.parcel ? "Бүртгэлтэй" : "Бүртгэлгүй — дарж энэ кодоор оролдох"}>{t.code}{t.parcel ? " ✓" : ""}</button>
                ))}
                {res.layoutFixed && <Badge tone="orange">Гарын байрлал кирилл байсан — латин руу хөрвүүллээ</Badge>}
              </div>
              {res.owner && (
                <div className="flex items-center gap-2"><UserRound size={16} className="text-accent" />
                  Шошгон дээрх / ачааны эзэн: <b>{res.owner.customer_code}</b> · {res.owner.phone}{res.owner.name ? ` · ${res.owner.name}` : ""}
                </div>
              )}
            </div>
          )}

          {mode === "receive" && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label="Жин (кг, заавал биш)"><Input type="number" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} className="w-36" /></Field>
              <Field label="Тавиур (хоосон бол автоматаар)"><Input value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} placeholder="A-12" className="w-36" /></Field>
              <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />Скан бүрт шошго хэвлэх</label>
            </div>
          )}

          {mode === "check" && res && !last && res.tracks.length > 0 && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm dark:bg-red-950/30">
              <b className="font-mono">{res.tracks[0].code}</b> системд бүртгэлгүй байна{res.owner ? ` — шошгон дээр ${res.owner.customer_code} код байна.` : "."} «Салбарт хүлээн авах» горимд шинээр бүртгэж болно.
            </div>
          )}

          {missing && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm dark:bg-red-950/30">
              <b className="font-mono">{missing}</b> бүртгэлгүй байна. {res?.owner ? <>Шошгон дээрх <b>{res.owner.customer_code}</b> ({res.owner.phone}) нэр дээр шинээр бүртгэх үү?</> : "Шинээр (эзэнгүй) бүртгэх үү?"}
              <div className="mt-3 flex flex-wrap gap-2">
                <Select value={newRoute || lk.routes[0]?.id} onChange={(e) => setNewRoute(e.target.value)} className="w-auto">
                  {lk.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
                <Button variant="accent" onClick={createMissing}>Бүртгэх</Button>
                <Button variant="ghost" onClick={() => setMissing(null)}>Алгасах</Button>
              </div>
            </div>
          )}

          {mode !== "deliver" && last && (() => {
            const c = lk.customer(last.customer_id);
            return (
              <div className="mt-4 rounded-xl bg-muted p-5">
                <div className="font-mono text-lg font-bold">{last.track_code}</div>
                <div className="mt-1 text-3xl font-extrabold">{c ? `${c.customer_code} · ${c.phone}` : <span className="text-red-600">ЭЗЭНГҮЙ</span>}</div>
                <div className="mt-1 text-mut">{c?.name} · {lk.route(last.route_id)?.name} · {kg(last.chargeable_kg)} · {money(last.price)}</div>
                {last.shelf && <div className="mt-2 inline-block rounded-lg bg-accent px-3 py-1 text-2xl font-extrabold text-white">Тавиур {last.shelf}</div>}
                <div className="mt-3"><PhotoPanel parcelId={last.id} compact /></div>
                <div className="hidden print:block"><LabelSheet parcels={[last]} /></div>
              </div>
            );
          })()}

          {mode === "deliver" && cust && (
            <div className="mt-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div><div className="text-2xl font-extrabold">{cust.customer_code} · {cust.phone}</div><div className="text-mut">{cust.name}{balance > 0 && ` · Түрийвч ${money(balance)}`}</div></div>
                <div className="text-right"><div className="text-xs text-mut">Төлөх</div><div className="text-3xl font-extrabold text-accent">{money(due)}</div>
                  {promoOk && <div className="text-xs text-emerald-600">{promoOk.code}: −{money(promoOk.discount)}</div>}</div>
              </div>
              {ready.length === 0 ? <p className="text-mut">Олгоход бэлэн ачаа алга.</p> : (
                <div className="grid gap-2">
                  {ready.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3">
                      <input type="checkbox" checked={pick.has(p.id)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                      <span className="flex-1 font-mono text-sm">{p.track_code}{p.shelf && <Badge tone="orange" className="ml-2">{p.shelf}</Badge>}</span>
                      {!!p.storage_fee && <span className="text-xs text-accent">+ хадгалалт {money(p.storage_fee)}</span>}
                      <span className="text-sm text-mut">{kg(p.chargeable_kg)}</span>
                      <b>{money(p.price)}</b>
                      <Badge tone={p.paid ? "green" : "orange"}>{p.paid ? "Төлсөн" : "Төлөөгүй"}</Badge>
                    </label>
                  ))}
                  {gross > 0 && (
                    <div className="mt-1 flex gap-2">
                      <Input value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())} placeholder="Хөнгөлөлтийн код" className="w-48 font-mono" />
                      <Button variant="outline" onClick={checkPromo} disabled={!promoCode.trim()}>Шалгах</Button>
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {due > 0 ? <>
                      <Button variant="accent" onClick={() => deliver("cash")}>Бэлнээр авч олгох</Button>
                      <Button variant="outline" onClick={() => deliver("transfer")}>Шилжүүлгээр авч олгох</Button>
                      <Button variant="outline" onClick={() => deliver("qpay")}>QPay-ээр төлсөн, олгох</Button>
                      {balance >= due && <Button variant="outline" onClick={() => deliver("wallet")}>Түрийвчээс ({money(balance)}) төлж олгох</Button>}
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
