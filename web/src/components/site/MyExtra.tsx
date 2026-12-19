"use client";
// Харилцагчийн нэмэлт хэсгүүд: мэдэгдэл, нэгтгэх, даатгал, хориотой бараа, Messenger, хөтчийн push.
import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, MessageCircle, ShieldCheck } from "lucide-react";
import { CONSOLIDATION_STATUS, myOps } from "@/lib/ops-api";
import { isMock } from "@/lib/api";
import type { Consolidation, InboxItem, OpsSettings, Parcel, Profile, Route } from "@/lib/types";
import { dt, money } from "@/lib/format";
import { useToast } from "@/lib/hooks";
import { Badge, Button, Field, Input, cn } from "@/components/ui";

const card = "rounded-2xl border border-line bg-panel p-5";

/* ---------- Мэдэгдлийн хайрцаг ---------- */
export function InboxTab({ onRead }: { onRead: () => void }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const load = useCallback(() => myOps.inbox().then((r) => setItems(r.items)).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);
  const readAll = async () => { await myOps.inboxRead({ all: true }).catch(() => {}); load(); onRead(); };
  const unread = (items ?? []).filter((i) => !i.read_at).length;
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Мэдэгдэл</h2>
          {unread > 0 && <Button size="sm" variant="outline" onClick={readAll}>Бүгдийг уншсан</Button>}
        </div>
        {items === null ? <p className="mt-3 text-sm text-mut">…</p> : items.length === 0 ? (
          <p className="mt-3 text-sm text-mut">Мэдэгдэл алга. Ачааны төлөв өөрчлөгдөх бүрт энд харагдана.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {items.map((i) => (
              <li key={i.id} className={cn("rounded-lg border p-3 text-sm", i.read_at ? "border-line" : "border-accent/50 bg-accent/5")}>
                <div className="flex items-start justify-between gap-2">
                  <b>{i.title}</b>
                  <span className="shrink-0 text-xs text-mut">{dt(i.created_at)}</span>
                </div>
                {i.body && <p className="mt-1 whitespace-pre-wrap text-mut">{i.body}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid content-start gap-5">
        <WebPushCard />
        <MessengerCard />
      </div>
    </div>
  );
}

function b64ToBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Хөтчийн push мэдэгдэл (Chrome, Edge, Firefox, iPhone дээр «Home Screen»-д нэмсэн үед Safari) */
export function WebPushCard() {
  const toast = useToast();
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on" | "denied" | "nokey">("loading");
  useEffect(() => {
    (async () => {
      if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);
  const enable = async () => {
    try {
      const key = await myOps.webPushKey();
      if (!key) { setState("nokey"); return; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await myOps.pushToken(JSON.stringify(sub), "web");
      setState("on");
      toast("Мэдэгдэл асаалаа", "ok");
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const disable = async () => {
    const reg = await navigator.serviceWorker.getRegistration("/");
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
    setState("off");
  };
  return (
    <div className={card}>
      <h3 className="flex items-center gap-2 font-bold"><Bell size={18} className="text-accent" />Энэ төхөөрөмж дээр мэдэгдэл</h3>
      <p className="mt-1 text-sm text-mut">Ачаа УБ-д ирэх, хүргэлтэд гарахад шууд мэдэгдэнэ. Утасны апп ашиглавал апп дотроо мэдэгдэл ирнэ.</p>
      <div className="mt-3">
        {state === "on" && <Button variant="outline" size="sm" onClick={disable}><BellOff size={15} />Унтраах</Button>}
        {state === "off" && <Button size="sm" onClick={enable} disabled={isMock}><Bell size={15} />Асаах</Button>}
        {state === "denied" && <p className="text-sm text-red-600">Хөтчийн тохиргоонд мэдэгдлийг хориглосон байна. Сайтын тохиргооноос зөвшөөрнө үү.</p>}
        {state === "unsupported" && <p className="text-sm text-mut">Энэ хөтөч дэмжихгүй. iPhone дээр Safari → Share → «Add to Home Screen» хийгээд тэндээс нээнэ үү.</p>}
        {state === "nokey" && <p className="text-sm text-mut">Сервер дээр вэб мэдэгдэл тохируулаагүй байна.</p>}
      </div>
    </div>
  );
}

/** Facebook Messenger-ээр мэдэгдэл авах, ачаагаа асуух */
export function MessengerCard() {
  const toast = useToast();
  const [r, setR] = useState<{ code: string; page: string; enabled: boolean } | null>(null);
  const get = async () => { try { setR(await myOps.messengerCode()); } catch (e) { toast((e as Error).message, "err"); } };
  return (
    <div className={card}>
      <h3 className="flex items-center gap-2 font-bold"><MessageCircle size={18} className="text-brand" />Messenger</h3>
      <p className="mt-1 text-sm text-mut">Манай Facebook хуудсанд бичиж ачаагаа шалгах, «ачаа», «хаяг», «үнэ» гэж асуух, төлөвийн мэдэгдэл авах боломжтой.</p>
      {r ? (
        r.enabled ? (
          <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
            Хуудас руу дараах мессежийг 15 минутын дотор илгээнэ үү:
            <div className="mt-2 font-mono text-lg font-bold">холбох {r.code}</div>
            {r.page && <a href={r.page.replace(/\/$/, "").replace("facebook.com", "m.me")} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-brand underline">Messenger нээх</a>}
          </div>
        ) : <p className="mt-3 text-sm text-mut">Messenger бот одоогоор тохируулаагүй байна.</p>
      ) : <Button className="mt-3" size="sm" variant="outline" onClick={get} disabled={isMock}>Холбох код авах</Button>}
    </div>
  );
}

/* ---------- Нэгтгэх ---------- */
export function ConsolidateTab({ routes, parcels, fee, reload }: { routes: Route[]; parcels: Parcel[]; fee: number; reload: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<Consolidation[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const load = useCallback(() => myOps.consolidations().then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const busy = new Set((list ?? []).filter((c) => c.status === "requested").flatMap((c) => c.parcel_ids));
  const st = (p: Parcel) => routes.find((r) => r.id === p.route_id)?.statuses.find((s) => s.id === p.status_id);
  const eligible = parcels.filter((p) => !p.paid && !p.merged_into && !p.shipment_id && !st(p)?.is_arrived && !st(p)?.is_final && !busy.has(p.id));
  const chosen = eligible.filter((p) => sel.has(p.id));
  const sameRoute = new Set(chosen.map((p) => p.route_id)).size <= 1;
  const code = (id: string) => parcels.find((p) => p.id === id)?.track_code ?? id.slice(0, 8);

  const submit = async () => {
    try {
      await myOps.requestConsolidation([...sel], note);
      toast("Нэгтгэх хүсэлт илгээлээ", "ok");
      setSel(new Set()); setNote(""); load(); reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const cancel = async (id: string) => { try { await myOps.cancelConsolidation(id); load(); } catch (e) { toast((e as Error).message, "err"); } };

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className={card}>
        <h2 className="text-lg font-bold">Ачаа нэгтгэх</h2>
        <p className="mt-1 text-sm text-mut">
          Нэг чиглэлийн олон жижиг ачааг агуулахад нэг хайрцагт хийж нэг ачаа болгоно. Жижиг ачаа бүрийн доод төлбөр төлөхгүй тул хямд.
          Үйлчилгээний төлбөр {money(fee)}. Агуулахаас ачигдахаас өмнө хүсэлт өгнө.
        </p>
        {eligible.length < 2 ? <p className="mt-4 text-sm text-mut">Нэгтгэх боломжтой (агуулахаас гараагүй) 2-оос дээш ачаа алга.</p> : (
          <div className="mt-4 grid gap-3">
            <div className="grid gap-1.5">
              {eligible.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line p-2.5 text-sm">
                  <input type="checkbox" checked={sel.has(p.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                  <span className="font-mono">{p.track_code}</span>
                  <span className="ml-auto text-xs text-mut">{routes.find((r) => r.id === p.route_id)?.name} · {st(p)?.name}</span>
                </label>
              ))}
            </div>
            {!sameRoute && <p className="text-sm text-red-600">Зөвхөн нэг чиглэлийн ачааг нэгтгэнэ.</p>}
            <Field label="Тэмдэглэл"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Жишээ: хайрцгийг нь хаяж болно" /></Field>
            <Button variant="accent" onClick={submit} disabled={chosen.length < 2 || !sameRoute}>{chosen.length} ачаа нэгтгэх</Button>
          </div>
        )}
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Миний хүсэлтүүд</h2>
        {!list?.length ? <p className="mt-3 text-sm text-mut">Хүсэлт алга.</p> : (
          <ul className="mt-3 grid gap-3">
            {list.map((c) => (
              <li key={c.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={c.status === "done" ? "green" : c.status === "cancelled" ? "gray" : "orange"}>{CONSOLIDATION_STATUS[c.status]}</Badge>
                  <span className="text-xs text-mut">{dt(c.created_at)}</span>
                </div>
                <p className="mt-2 font-mono text-xs">{c.parcel_ids.map(code).join(", ")}</p>
                {c.status === "done" && c.result_parcel_id && <p className="mt-1">Шинэ ачаа: <b className="font-mono">{code(c.result_parcel_id)}</b></p>}
                {c.admin_note && <p className="mt-1 text-mut">{c.admin_note}</p>}
                {c.status === "requested" && <Button size="sm" variant="ghost" className="mt-1" onClick={() => cancel(c.id)}>Цуцлах</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- Даатгал (ачааны дэлгэрэнгүй дотор) ---------- */
export function InsurancePanel({ p, terms, locked, onSaved }: { p: Parcel; terms: OpsSettings | null; locked: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [declared, setDeclared] = useState(String(p.declared_value || ""));
  const [insured, setInsured] = useState(!!p.insured);
  const pct = terms?.insurance_pct ?? 0, min = terms?.insurance_min ?? 0;
  const fee = insured && Number(declared) > 0 ? Math.max(min, Math.round((Number(declared) * pct) / 100)) : 0;
  const save = async () => {
    try { await myOps.insurance(p.id, Number(declared) || 0, insured); toast("Хадгаллаа", "ok"); onSaved(); }
    catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <div className="rounded-xl border border-line p-4 text-sm">
      <h3 className="flex items-center gap-2 font-bold"><ShieldCheck size={16} className="text-brand" />Барааны үнэ, даатгал</h3>
      {locked ? (
        <p className="mt-2 text-mut">Мэдүүлсэн үнэ: {money(p.declared_value)}{p.insured ? ` · Даатгалтай (${money(p.insurance_fee)})` : " · Даатгалгүй"}</p>
      ) : (
        <div className="mt-2 grid gap-2">
          <Field label="Барааны үнэ (₮)" hint="Гааль, гомдлын үед ашиглана"><Input type="number" min="0" value={declared} onChange={(e) => setDeclared(e.target.value)} /></Field>
          <label className="flex items-center gap-2"><input type="checkbox" checked={insured} onChange={(e) => setInsured(e.target.checked)} />
            Даатгуулах ({pct}%, доод {money(min)}){fee > 0 && <b className="ml-auto">{money(fee)}</b>}</label>
          <p className="text-xs text-mut">Даатгалтай ачаа алга болж, эвдэрвэл мэдүүлсэн үнээр нөхөн төлнө. Даатгалгүй бол тээврийн төлбөрийн хэмжээнд.</p>
          <Button size="sm" variant="outline" onClick={save} disabled={isMock}>Хадгалах</Button>
        </div>
      )}
    </div>
  );
}

/* ---------- Хориотой бараа ---------- */
export function Prohibited({ terms, className }: { terms: OpsSettings | null; className?: string }) {
  const items = (terms?.prohibited_items ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (!items.length) return null;
  return (
    <div className={cn("rounded-2xl border border-red-300/60 bg-red-50 p-5 dark:bg-red-950/20", className)}>
      <h3 className="font-bold text-red-700 dark:text-red-300">Тээвэрлэхийг хориглосон бараа</h3>
      <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{items.map((i) => <li key={i}>• {i}</li>)}</ul>
      <p className="mt-2 text-xs text-mut">Хориотой бараа илэрвэл буцаах, хураалгах бөгөөд төлбөр буцаагдахгүй.</p>
    </div>
  );
}

/* ---------- Хөнгөлөлтийн код (төлбөрийн мөрөнд) ---------- */
export function PromoField({ parcelIds, onApply }: { parcelIds: string[]; onApply: (v: { code: string; discount: number } | null) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const check = async () => {
    try {
      const r = await myOps.promoCheck(code.trim().toUpperCase(), parcelIds);
      onApply({ code: code.trim().toUpperCase(), discount: r.discount });
      toast(`Хөнгөлөлт ${money(r.discount)}`, "ok");
    } catch (e) { onApply(null); toast((e as Error).message, "err"); }
  };
  if (!open) return <button type="button" className="text-sm font-semibold text-brand underline dark:text-blue-300" onClick={() => setOpen(true)}>Хөнгөлөлтийн код</button>;
  return (
    <div className="flex gap-1.5">
      <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="КОД" className="h-9 w-32 font-mono" />
      <Button size="sm" variant="outline" onClick={check} disabled={!code.trim() || !parcelIds.length || isMock}>OK</Button>
    </div>
  );
}

/** Профайл дээрх товч мэдээлэл */
export function ProfileExtras({ me }: { me: Profile }) {
  return me.discount_pct ? <p className="rounded-lg bg-accent/10 p-3 text-sm">Та VIP харилцагч — тээврийн төлбөрөөс <b>{me.discount_pct}%</b> хөнгөлөлт автоматаар хасагдана.</p> : null;
}

export function LongText({ text, fallback }: { text: string; fallback: string }) {
  return <div className="whitespace-pre-wrap leading-7">{text.trim() || fallback}</div>;
}
