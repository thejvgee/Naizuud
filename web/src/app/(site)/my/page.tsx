"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Copy, LogOut, Package, Plus, Search, Trash2, Wallet } from "lucide-react";
import { siteApi, type PayInvoice } from "@/lib/site-api";
import type { Branch, Parcel, ParcelEvent, Route } from "@/lib/types";
import { dt, kg, money, normCode } from "@/lib/format";
import { useToast } from "@/lib/hooks";
import { useSession } from "@/components/site/session";
import { QPayDialog } from "@/components/site/QPayDialog";
import { Badge, Button, cn, Field, Input, Select, Textarea } from "@/components/ui";
import { ClaimsTab, DeliveryTab, ParcelPhotos, PickupTab, WalletTab } from "@/components/site/MyOps";
import { ConsolidateTab, InboxTab, InsurancePanel, ProfileExtras, Prohibited, PromoField } from "@/components/site/MyExtra";
import { myOps } from "@/lib/ops-api";
import type { OpsSettings } from "@/lib/types";

type Tab = "parcels" | "register" | "inbox" | "pickup" | "delivery" | "consolidate" | "wallet" | "claims" | "address" | "profile";
const TAB_IDS: Tab[] = ["parcels", "register", "inbox", "pickup", "delivery", "consolidate", "wallet", "claims", "address", "profile"];
type Filter = "all" | "transit" | "arrived" | "done";

export default function MyPage() {
  return <Suspense fallback={<Loading />}><My /></Suspense>;
}

function Loading() {
  return <div className="mx-auto max-w-[1100px] px-4 py-20 text-center text-mut">Ачаалж байна…</div>;
}

function My() {
  const { me, ready, requireLogin } = useSession();
  const sp = useSearchParams();
  const [tab, setTabState] = useState<Tab>(() => (TAB_IDS.includes(sp.get("tab") as Tab) ? (sp.get("tab") as Tab) : "parcels"));
  const setTab = (t: Tab) => { setTabState(t); window.history.replaceState(null, "", t === "parcels" ? "/my" : `/my?tab=${t}`); };
  const [terms, setTerms] = useState<OpsSettings | null>(null);
  const [regCode, setRegCode] = useState("");
  const [routes, setRoutes] = useState<Route[]>([]);
  const [parcels, setParcels] = useState<Parcel[] | null>(null);
  const [unread, setUnread] = useState(0);
  const toast = useToast();

  useEffect(() => { if (ready && !me) requireLogin(); }, [ready, me, requireLogin]);

  const reload = useCallback(() => {
    siteApi.myParcels().then(setParcels).catch((e) => toast(e.message, "err"));
  }, [toast]);
  useEffect(() => {
    if (!me) return;
    siteApi.myRoutes().then(setRoutes).catch(() => {});
    myOps.terms().then(setTerms).catch(() => {});
    myOps.inbox().then((r) => setUnread(r.unread)).catch(() => {});
    reload();
  }, [me, reload]);

  if (!ready) return <Loading />;
  if (!me) {
    return (
      <div className="mx-auto grid max-w-md gap-4 px-4 py-24 text-center">
        <h1 className="text-2xl font-extrabold">Нэвтэрнэ үү</h1>
        <p className="text-mut">Ачаагаа харахын тулд утасны дугаараараа нэвтэрнэ.</p>
        <Button onClick={() => requireLogin()}>Нэвтрэх</Button>
      </div>
    );
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: "parcels", label: "Миний ачаа" },
    { id: "register", label: "Трак бүртгэх" },
    { id: "inbox", label: unread ? `Мэдэгдэл (${unread})` : "Мэдэгдэл" },
    { id: "pickup", label: "Ачаа авах QR" },
    { id: "delivery", label: "Хүргэлт" },
    { id: "consolidate", label: "Нэгтгэх" },
    { id: "wallet", label: "Түрийвч, төлбөр" },
    { id: "claims", label: "Гомдол" },
    { id: "address", label: "Агуулахын хаяг" },
    { id: "profile", label: "Профайл" },
  ];

  return (
    <main className="bg-bg">
      <div className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-end justify-between gap-4 px-4 pt-8 md:px-6">
          <div>
            <p className="text-sm text-blue-200">Сайн байна уу{me.name ? `, ${me.name}` : ""}</p>
            <h1 className="text-3xl font-extrabold tracking-tight">Миний ачаа</h1>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-2 text-right">
            <div className="text-xs text-blue-200">Таны код</div>
            <div className="font-mono text-xl font-bold text-accent">{me.customer_code}</div>
          </div>
          <nav className="-mb-px flex w-full gap-1 overflow-x-auto" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={cn("shrink-0 rounded-t-xl px-4 py-3 text-sm font-semibold", tab === t.id ? "bg-bg text-ink" : "text-blue-100 hover:bg-white/10")}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="mx-auto max-w-[1100px] px-4 py-6 md:px-6">
        {tab === "parcels" && <Parcels routes={routes} parcels={parcels} reload={reload} terms={terms} initialTrack={sp.get("track") ?? ""} onRegister={(c) => { setRegCode(c); setTab("register"); }} />}
        {tab === "register" && <Register routes={routes} terms={terms} initial={regCode} onDone={() => { setRegCode(""); reload(); setTab("parcels"); }} />}
        {tab === "inbox" && <InboxTab onRead={() => setUnread(0)} />}
        {tab === "consolidate" && <ConsolidateTab routes={routes} parcels={parcels ?? []} fee={terms?.consolidation_fee ?? 0} reload={reload} />}
        {tab === "pickup" && <PickupTab me={me} routes={routes} parcels={parcels ?? []} />}
        {tab === "delivery" && <DeliveryTab me={me} routes={routes} parcels={parcels ?? []} fee={terms?.delivery_fee ?? 0} provinceFee={terms?.province_fee ?? 0} />}
        {tab === "wallet" && <WalletTab me={me} bonus={terms?.referral_bonus ?? 0} />}
        {tab === "claims" && <ClaimsTab parcels={parcels ?? []} />}
        {tab === "address" && <Addresses routes={routes} terms={terms} />}
        {tab === "profile" && <ProfileTab />}
      </div>
    </main>
  );
}

/* ---------------- Миний ачаа ---------------- */

function Parcels({ routes, parcels, reload, terms, initialTrack, onRegister }: {
  routes: Route[]; parcels: Parcel[] | null; reload: () => void; terms: OpsSettings | null; initialTrack: string; onRegister: (code: string) => void;
}) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState(initialTrack);
  const [found, setFound] = useState<{ code: string; state: "unclaimed" | "not_found"; route_id?: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [invoice, setInvoice] = useState<PayInvoice | null>(null);
  const [paying, setPaying] = useState(false);
  const [promo, setPromo] = useState<{ code: string; discount: number; key: string } | null>(null);
  const rmap = useMemo(() => new Map(routes.map((r) => [r.id, r])), [routes]);

  const statusOf = useCallback((p: Parcel) => {
    const r = rmap.get(p.route_id);
    const idx = r?.statuses.findIndex((s) => s.id === p.status_id) ?? -1;
    return { r, idx, s: r?.statuses[idx] };
  }, [rmap]);

  const group = useCallback((p: Parcel): Filter => {
    const { s } = statusOf(p);
    if (s?.is_final) return "done";
    if (s?.is_arrived) return "arrived";
    return "transit";
  }, [statusOf]);

  // ?track= хайлт
  const search = useCallback(async (raw: string) => {
    const code = normCode(raw);
    setFound(null);
    if (!code) return;
    const mine = parcels?.find((p) => normCode(p.track_code) === code);
    if (mine) { setFilter("all"); setOpen(mine.id); setTimeout(() => document.getElementById("p-" + mine.id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); return; }
    try {
      const r = await siteApi.track(code);
      if (r.state === "mine") { reload(); setOpen(r.parcel.id); }
      else setFound({ code, state: r.state, route_id: r.state === "unclaimed" ? r.route_id : undefined });
    } catch (e) { toast((e as Error).message, "err"); }
  }, [parcels, reload, toast]);

  const [didInit, setDidInit] = useState(false);
  useEffect(() => {
    if (didInit || parcels === null || routes.length === 0) return;
    setDidInit(true);
    if (initialTrack) search(initialTrack);
  }, [didInit, parcels, routes, initialTrack, search]);

  const claim = async () => {
    if (!found?.route_id) return;
    try {
      await siteApi.register({ track_code: found.code, route_id: found.route_id, note: "" });
      toast("Ачаа таны нэр дээр бүртгэгдлээ", "ok");
      setFound(null); reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };

  const list = (parcels ?? []).filter((p) => filter === "all" || group(p) === filter);
  const counts = useMemo(() => {
    const c = { all: 0, transit: 0, arrived: 0, done: 0 } as Record<Filter, number>;
    for (const p of parcels ?? []) { c.all++; c[group(p)]++; }
    return c;
  }, [parcels, group]);
  const payable = (parcels ?? []).filter((p) => !p.paid && p.price > 0);
  const selected = payable.filter((p) => sel.has(p.id));
  const gross = selected.reduce((a, p) => a + p.price + (p.storage_fee ?? 0), 0);
  const selKey = selected.map((p) => p.id).join(",");
  const promoOk = promo && promo.key === selKey ? promo : null;
  const total = gross - (promoOk?.discount ?? 0);
  const [balance, setBalance] = useState(0);
  useEffect(() => { myOps.wallet().then((w) => setBalance(w.balance)).catch(() => {}); }, [parcels]);
  const payWallet = async () => {
    setPaying(true);
    try { await myOps.payWallet(selected.map((p) => p.id), promoOk?.code); setSel(new Set()); setPromo(null); toast("Түрийвчээс төллөө", "ok"); reload(); }
    catch (e) { toast((e as Error).message, "err"); }
    finally { setPaying(false); }
  };

  const pay = async () => {
    setPaying(true);
    try { setInvoice(await siteApi.pay(selected.map((p) => p.id), promoOk?.code)); }
    catch (e) { toast((e as Error).message, "err"); }
    finally { setPaying(false); }
  };

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "all", label: "Бүгд" }, { id: "transit", label: "Замд" }, { id: "arrived", label: "Ирсэн" }, { id: "done", label: "Олгосон" },
  ];

  return (
    <div className="grid gap-5 pb-24">
      <form onSubmit={(e) => { e.preventDefault(); search(q); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 -translate-y-1/2 text-mut" size={18} />
          <Input aria-label="Трак кодоор хайх" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Трак кодоор хайх" className="h-12 pl-10 font-mono" />
        </div>
        <Button className="h-12 px-6">Хайх</Button>
      </form>

      {found && (
        <div className="rounded-2xl border border-accent/40 bg-accent/10 p-5">
          {found.state === "unclaimed" ? (
            <>
              <p className="font-semibold"><span className="font-mono">{found.code}</span> — энэ ачаа агуулахад бүртгэгдсэн, гэхдээ эзэнгүй байна.</p>
              <p className="mt-1 text-sm text-mut">Таных бол өөрийн нэр дээр бүртгүүлээрэй.</p>
              <Button className="mt-3" onClick={claim}><Check size={16} />Миний ачаа</Button>
            </>
          ) : (
            <>
              <p className="font-semibold"><span className="font-mono">{found.code}</span> — одоогоор агуулахад ирээгүй байна.</p>
              <p className="mt-1 text-sm text-mut">Урьдчилан бүртгүүлбэл ачаа ирэнгүүт таны нэр дээр автоматаар орж, мэдэгдэл очно.</p>
              <Button className="mt-3" onClick={() => onRegister(found.code)}><Plus size={16} />Трак бүртгэх</Button>
            </>
          )}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Шүүлт">
        {FILTERS.map((f) => (
          <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
            className={cn("shrink-0 rounded-full border px-4 py-2 text-sm font-semibold", filter === f.id ? "border-brand bg-brand text-white" : "border-line bg-panel hover:bg-muted")}>
            {f.label} <span className="ml-1 opacity-70">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {parcels === null ? <p className="py-10 text-center text-mut">Ачаалж байна…</p>
        : list.length === 0 ? (
          <div className="grid place-items-center gap-3 rounded-2xl border border-dashed border-line bg-panel py-14 text-center">
            <Package size={40} className="text-mut" />
            <p className="text-mut">{parcels.length ? "Энэ ангилалд ачаа алга." : "Танд одоогоор ачаа алга. Захиалсан барааныхаа трак кодыг бүртгүүлээрэй."}</p>
          </div>
        ) : (
          <ul className="grid gap-3">
            {list.map((p) => (
              <ParcelCard key={p.id} p={p} info={statusOf(p)} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)}
                selectable={!p.paid && p.price > 0} selected={sel.has(p.id)} terms={terms} onChanged={reload}
                onSelect={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(p.id); else n.delete(p.id); return n; })}
                onDeleted={reload} />
            ))}
          </ul>
        )}

      {payable.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-3 px-4 py-3 md:px-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={selected.length === payable.length}
                onChange={(e) => setSel(e.target.checked ? new Set(payable.map((p) => p.id)) : new Set())} />
              Бүгдийг сонгох ({payable.length})
            </label>
            <PromoField parcelIds={selected.map((p) => p.id)} onApply={(v) => setPromo(v ? { ...v, key: selKey } : null)} />
            <div className="ml-auto text-right">
              <div className="text-xs text-mut">Төлөх дүн</div>
              <div className="text-xl font-extrabold">{money(total)}</div>
              {promoOk && <div className="text-xs text-emerald-600">{promoOk.code}: −{money(promoOk.discount)}</div>}
            </div>
            {balance > 0 && balance >= total && selected.length > 0 && (
              <Button variant="outline" disabled={paying} onClick={payWallet}>Түрийвчээс ({money(balance)})</Button>
            )}
            <Button variant="accent" disabled={!selected.length || paying} onClick={pay}><Wallet size={16} />QPay-ээр төлөх</Button>
          </div>
        </div>
      )}

      <QPayDialog invoice={invoice} onClose={() => setInvoice(null)} onPaid={() => { setInvoice(null); setSel(new Set()); toast("Төлбөр амжилттай", "ok"); reload(); }} />
    </div>
  );
}

function ParcelCard({ p, info, open, onToggle, selectable, selected, onSelect, onDeleted, terms, onChanged }: {
  p: Parcel; info: { r?: Route; idx: number; s?: Route["statuses"][number] };
  open: boolean; onToggle: () => void; selectable: boolean; selected: boolean; onSelect: (v: boolean) => void; onDeleted: () => void;
  terms: OpsSettings | null; onChanged: () => void;
}) {
  const toast = useToast();
  const [events, setEvents] = useState<ParcelEvent[] | null>(null);
  const { r, idx, s } = info;
  const steps = r?.statuses ?? [];
  useEffect(() => {
    if (open && events === null) siteApi.myEvents(p.id).then(setEvents).catch(() => setEvents([]));
  }, [open, events, p.id]);

  const canDelete = idx === 0 && !p.weight_kg && !p.paid;
  const del = async () => {
    if (!confirm(`${p.track_code} бүртгэлийг устгах уу?`)) return;
    try { await siteApi.remove(p.id); toast("Устгалаа", "ok"); onDeleted(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  const sname = (id: string) => steps.find((x) => x.id === id)?.name ?? "—";

  return (
    <li id={"p-" + p.id} className={cn("rounded-2xl border bg-panel", open ? "border-brand/50 shadow-lg" : "border-line")}>
      <div className="flex items-start gap-3 p-4 md:p-5">
        {selectable && (
          <input type="checkbox" aria-label={`${p.track_code} төлөхөөр сонгох`} checked={selected} onChange={(e) => onSelect(e.target.checked)}
            className="mt-1.5 h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
        )}
        <button onClick={onToggle} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base font-bold break-all">{p.track_code}</span>
            <Badge tone={s?.is_final ? "green" : s?.is_arrived ? "orange" : "blue"}>{s?.name ?? "—"}</Badge>
            {p.price > 0 && (p.paid ? <Badge tone="green">Төлсөн</Badge> : <Badge tone="red">Төлөөгүй</Badge>)}
            {p.merged_into && <Badge tone="gray">Нэгтгэгдсэн</Badge>}
            {p.insured && <Badge tone="blue">Даатгалтай</Badge>}
          </div>
          <div className="mt-1 text-sm text-mut">{r?.name} · {dt(p.updated_at)}
            {p.shipment_code && !s?.is_arrived && !s?.is_final && <> · Ачилт {p.shipment_code}{p.shipment_eta && <b className="text-ink"> · хүрэх {p.shipment_eta}</b>}</>}
          </div>
          {/* Явцын мөр */}
          <ol className="mt-4 flex items-center" aria-label="Явц">
            {steps.map((st, i) => (
              <li key={st.id} className="flex flex-1 items-center last:flex-none" title={st.name}>
                <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold",
                  i < idx ? "bg-brand text-white" : i === idx ? "bg-accent text-white ring-4 ring-accent/25" : "bg-muted text-mut")}>
                  {i < idx ? <Check size={13} /> : i + 1}
                </span>
                {i < steps.length - 1 && <span className={cn("mx-1 h-1 flex-1 rounded", i < idx ? "bg-brand" : "bg-muted")} />}
              </li>
            ))}
          </ol>
          {s?.description && <p className="mt-3 text-sm">{s.description}</p>}
        </button>
        <div className="shrink-0 text-right">
          <div className="text-lg font-extrabold">{p.price ? money(p.price) : "—"}</div>
          {!!p.storage_fee && <div className="text-xs font-semibold text-accent">+{money(p.storage_fee)} хадгалалт</div>}
          <div className="text-xs text-mut">{kg(p.chargeable_kg || p.weight_kg)}</div>
          <ChevronDown size={18} className={cn("mt-2 ml-auto text-mut transition", open && "rotate-180")} />
        </div>
      </div>
      {open && (
        <div className="grid gap-4 border-t border-line p-4 md:grid-cols-2 md:p-5">
          <div>
            <h3 className="mb-3 text-sm font-bold">Түүх</h3>
            {events === null ? <p className="text-sm text-mut">…</p> : (
              <ol className="relative grid gap-4 border-l-2 border-line pl-5">
                {[...events].reverse().map((e, i) => (
                  <li key={e.id} className="relative">
                    <span className={cn("absolute top-1 -left-[27px] h-3 w-3 rounded-full ring-4 ring-panel", i === 0 ? "bg-accent" : "bg-brand")} />
                    <div className="text-sm font-semibold">{sname(e.status_id)}</div>
                    <div className="text-xs text-mut">{dt(e.created_at)}{e.note ? ` · ${e.note}` : ""}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <dl className="grid h-fit grid-cols-2 gap-y-2 text-sm">
            <dt className="text-mut">Бодит жин</dt><dd>{kg(p.weight_kg)}</dd>
            <dt className="text-mut">Хэмжээ</dt><dd>{p.length_cm && p.width_cm && p.height_cm ? `${p.length_cm}×${p.width_cm}×${p.height_cm} см` : "—"}</dd>
            <dt className="text-mut">Тооцох жин</dt><dd>{kg(p.chargeable_kg)}</dd>
            <dt className="text-mut">Бүртгэсэн</dt><dd>{dt(p.created_at)}</dd>
            {p.note && <><dt className="text-mut">Тэмдэглэл</dt><dd>{p.note}</dd></>}
            {s?.is_arrived && p.arrived_at && <><dt className="text-mut">Салбарт ирсэн</dt><dd>{dt(p.arrived_at)}</dd></>}
            {!!p.storage_fee && <><dt className="text-mut">Хадгалалтын төлбөр</dt><dd className="text-accent">{money(p.storage_fee)}</dd></>}
            {!!p.base_price && p.base_price !== p.price && <><dt className="text-mut">Тээврийн үнэ</dt><dd>{money(p.base_price)}</dd></>}
            {!!p.insurance_fee && <><dt className="text-mut">Даатгал</dt><dd>{money(p.insurance_fee)}</dd></>}
            {!!p.extra_fee && <><dt className="text-mut">Нэгтгэх үйлчилгээ</dt><dd>{money(p.extra_fee)}</dd></>}
            {canDelete && <dd className="col-span-2 pt-2"><Button variant="ghost" size="sm" onClick={del} className="text-red-600"><Trash2 size={14} />Бүртгэл устгах</Button></dd>}
          </dl>
          <ParcelPhotos parcelId={p.id} />
          {!p.merged_into && <InsurancePanel p={p} terms={terms} locked={!!(s?.is_arrived || s?.is_final || p.paid)} onSaved={onChanged} />}
        </div>
      )}
    </li>
  );
}

/* ---------------- Трак бүртгэх ---------------- */

function Register({ routes, terms, initial, onDone }: { routes: Route[]; terms: OpsSettings | null; initial: string; onDone: () => void }) {
  const toast = useToast();
  const [codes, setCodes] = useState(initial);
  const [rid, setRid] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const route = rid || routes[0]?.id || "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = [...new Set(codes.split(/[\s,;]+/).map(normCode).filter(Boolean))];
    if (!list.length) { toast("Трак код оруулна уу", "err"); return; }
    setBusy(true);
    let ok = 0;
    const errs: string[] = [];
    for (const c of list) {
      try { await siteApi.register({ track_code: c, route_id: route, note }); ok++; }
      catch (err) { errs.push(`${c}: ${(err as Error).message}`); }
    }
    setBusy(false);
    if (ok) toast(`${ok} трак бүртгэгдлээ`, "ok");
    if (errs.length) toast(errs.join("\n"), "err");
    else onDone();
  };

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4 rounded-2xl border border-line bg-panel p-5 md:p-6">
      <div>
        <h2 className="text-xl font-bold">Трак код бүртгэх</h2>
        <p className="mt-1 text-sm text-mut">Худалдагчаас авсан трак кодоо бүртгүүлбэл ачаа агуулахад ирэнгүүт таны нэр дээр автоматаар орно. Олон кодыг мөр бүрт нэгээр бичиж болно.</p>
      </div>
      <Field label="Чиглэл">
        <Select value={route} onChange={(e) => setRid(e.target.value)}>
          {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      </Field>
      <Field label="Трак код(ууд)">
        <Textarea required value={codes} onChange={(e) => setCodes(e.target.value)} className="font-mono" placeholder={"YT1234567890\nSF9876543210"} />
      </Field>
      <Field label="Тэмдэглэл (заавал биш)">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Жишээ нь: гутал, 2 ширхэг" maxLength={200} />
      </Field>
      <Button disabled={busy || !route}><Plus size={16} />{busy ? "Бүртгэж байна…" : "Бүртгэх"}</Button>
      <p className="text-xs text-mut">Үнэтэй бараа бол бүртгэсний дараа «Миний ачаа» → ачаагаа дарж барааны үнэ, даатгалаа оруулна уу.</p>
      <Prohibited terms={terms} className="p-4" />
    </form>
  );
}

/* ---------------- Агуулахын хаяг ---------------- */

function Addresses({ routes, terms }: { routes: Route[]; terms: OpsSettings | null }) {
  const toast = useToast();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (id: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1500); }
    catch { toast("Хуулж чадсангүй", "err"); }
  };
  return (
    <div className="grid gap-4">
      <p className="text-sm text-mut">Онлайн дэлгүүрээс захиалахдаа хүргэлтийн хаяг дээр доорх хаягийг <b className="text-ink">яг хэвээр нь</b> хуулж бичээрэй. Таны код хаягт орсон байгаа.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {routes.map((r) => (
          <div key={r.id} className="rounded-2xl border border-line bg-panel p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold">{r.name}</h3>
              <Button variant="outline" size="sm" onClick={() => copy(r.id, r.warehouse_address)}>
                {copied === r.id ? <><Check size={14} />Хуулсан</> : <><Copy size={14} />Хуулах</>}
              </Button>
            </div>
            <pre className="mt-3 rounded-xl bg-muted p-4 font-mono text-sm whitespace-pre-wrap">{r.warehouse_address || "Хаяг оруулаагүй байна"}</pre>
            <p className="mt-2 text-xs text-mut">{money(r.price_per_kg)}/кг · {r.eta_days_min}–{r.eta_days_max} хоног</p>
          </div>
        ))}
      </div>
      <Prohibited terms={terms} />
    </div>
  );
}

/* ---------------- Профайл ---------------- */

function ProfileTab() {
  const { me, setMe, logout } = useSession();
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(me?.name ?? "");
  const [bid, setBid] = useState(me?.branch_id ?? "");
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => { siteApi.branches().then(setBranches).catch(() => {}); }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { setMe(await siteApi.saveProfile({ name: name.trim(), branch_id: bid || null })); toast("Хадгаллаа", "ok"); }
    catch (err) { toast((err as Error).message, "err"); }
  };
  return (
    <form onSubmit={save} className="grid max-w-xl gap-4 rounded-2xl border border-line bg-panel p-5 md:p-6">
      <h2 className="text-xl font-bold">Профайл</h2>
      {me && <ProfileExtras me={me} />}
      <Field label="Утас"><Input value={me?.phone ?? ""} disabled /></Field>
      <Field label="Нэр"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
      <Field label="Ачаа авах салбар">
        <Select value={bid} onChange={(e) => setBid(e.target.value)}>
          <option value="">Сонгоогүй</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button>Хадгалах</Button>
        <Button type="button" variant="ghost" onClick={() => { logout(); router.push("/"); }}><LogOut size={16} />Гарах</Button>
      </div>
    </form>
  );
}
