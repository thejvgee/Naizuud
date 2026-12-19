"use client";
// Харилцагчийн хэсгийн нэмэлт табууд: олгох QR, хүргэлт, түрийвч/төлбөр, гомдол
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Gift, RefreshCw } from "lucide-react";
import { CLAIM_STATUS, CLAIM_TYPE, DELIVERY_STATUS, EBARIMT_STATUS, WALLET_REASON, myOps } from "@/lib/ops-api";
import { PROVINCES, type Claim, type ClaimType, type Delivery, type Parcel, type Payment, type Photo, type Profile, type Route, type Wallet } from "@/lib/types";
import { dt, money, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/format";
import { useToast } from "@/lib/hooks";
import { Badge, Button, Field, Input, Select, Textarea } from "@/components/ui";

const card = "rounded-2xl border border-line bg-panel p-5";

const arrivedOf = (routes: Route[], p: Parcel) => routes.find((r) => r.id === p.route_id)?.statuses.find((s) => s.id === p.status_id);

/* ---------- Олгох QR ---------- */
export function PickupTab({ me, routes, parcels }: { me: Profile; routes: Route[]; parcels: Parcel[] }) {
  const [qr, setQr] = useState("");
  const [exp, setExp] = useState<Date | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState("");
  const ready = parcels.filter((p) => arrivedOf(routes, p)?.is_arrived);
  const due = ready.filter((p) => !p.paid).reduce((a, p) => a + p.price + (p.storage_fee ?? 0), 0);

  const make = useCallback(async () => {
    setErr("");
    try {
      const t = await myOps.pickupToken();
      setQr(await QRCode.toDataURL(t.token, { margin: 1, width: 520, errorCorrectionLevel: "M" }));
      setExp(new Date(t.expires_at));
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { make(); }, [make]);
  useEffect(() => {
    if (!exp) return;
    const tick = () => {
      const s = Math.max(0, Math.round((exp.getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) make();
    };
    tick();
    const h = setInterval(tick, 1000);
    return () => clearInterval(h);
  }, [exp, make]);

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className={`${card} text-center`}>
        <h2 className="text-lg font-bold">Ачаа авах QR</h2>
        <p className="mt-1 text-sm text-mut">Салбарын ажилтанд үзүүлэхэд таны бүх ирсэн ачаа шууд гарч ирнэ.</p>
        {err ? <p className="mt-6 text-red-600">{err}</p> : qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="Ачаа авах QR код" className="mx-auto mt-4 w-64 rounded-xl border border-line bg-white p-2" />
        ) : <div className="mx-auto mt-4 h-64 w-64 animate-pulse rounded-xl bg-muted" />}
        <div className="mt-3 font-mono text-2xl font-extrabold text-accent">{me.customer_code}</div>
        <p className="mt-1 text-xs text-mut">{left > 0 && `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} дараа шинэчлэгдэнэ · `}Дэлгэцийн зураг бүү хуваалцаарай</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={make}><RefreshCw size={14} />Шинэчлэх</Button>
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Авахад бэлэн ({ready.length})</h2>
        {ready.length === 0 ? <p className="mt-3 text-sm text-mut">Одоогоор салбарт ирсэн ачаа алга.</p> : (
          <ul className="mt-3 grid gap-2 text-sm">
            {ready.map((p) => (
              <li key={p.id} className="flex items-center gap-2 border-b border-line/60 pb-2">
                <span className="flex-1 font-mono">{p.track_code}</span>
                {!!p.storage_fee && <span className="text-xs text-accent">+{money(p.storage_fee)} хадгалалт</span>}
                {p.paid ? <Badge tone="green">Төлсөн</Badge> : <b>{money(p.price + (p.storage_fee ?? 0))}</b>}
              </li>
            ))}
          </ul>
        )}
        {due > 0 && <p className="mt-3 rounded-lg bg-accent/10 p-3 text-sm">Төлөх: <b>{money(due)}</b>. «Миний ачаа» хэсгээс QPay эсвэл түрийвчээр урьдчилан төлбөл салбар дээр хурдан.</p>}
      </div>
    </div>
  );
}

/* ---------- Хүргэлт ---------- */
export function DeliveryTab({ me, routes, parcels, fee, provinceFee }: { me: Profile; routes: Route[]; parcels: Parcel[]; fee: number; provinceFee: number }) {
  const toast = useToast();
  const [list, setList] = useState<Delivery[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(me.phone);
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<"ub" | "province">("ub");
  const [province, setProvince] = useState("");
  const load = useCallback(() => myOps.deliveries().then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);

  const busy = new Set((list ?? []).filter((d) => !["delivered", "cancelled"].includes(d.status)).flatMap((d) => d.parcel_ids));
  const eligible = parcels.filter((p) => arrivedOf(routes, p)?.is_arrived && p.paid && !busy.has(p.id));
  const code = (id: string) => parcels.find((p) => p.id === id)?.track_code ?? id.slice(0, 8);

  const submit = async () => {
    if (!sel.size) return toast("Хүргүүлэх ачаагаа сонгоно уу", "err");
    if (kind === "province" && !province) return toast("Аймгаа сонгоно уу", "err");
    if (address.trim().length < 10) return toast("Хаягаа дэлгэрэнгүй бичнэ үү", "err");
    try {
      await myOps.requestDelivery({ parcel_ids: [...sel], address: address.trim(), phone, note, kind, province: kind === "province" ? province : "" });
      toast("Хүргэлтийн хүсэлт илгээлээ", "ok");
      setSel(new Set()); setNote(""); load();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  const cancel = async (id: string) => {
    try { await myOps.cancelDelivery(id); load(); } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className={card}>
        <h2 className="text-lg font-bold">Хүргүүлэх</h2>
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 text-sm font-semibold">
          {([["ub", "Улаанбаатар дотор"], ["province", "Орон нутаг руу"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={kind === k ? "rounded-lg bg-panel py-2 shadow" : "py-2 text-mut"}>{l}</button>
          ))}
        </div>
        <p className="mt-2 text-sm text-mut">
          {kind === "ub"
            ? <>УБ-д ирсэн, төлбөр төлөгдсөн ачаа. Хүргэлтийн төлбөр {money(fee)}, жолоочид төлнө.</>
            : <>Аймгийн төв рүү унаа, шуудангаар илгээнэ. Төлбөр ойролцоогоор {money(provinceFee)} (жин, газраас хамаарч өөрчлөгдөж болно), илгээмжийн дугаарыг мэдэгдэнэ.</>}
        </p>
        {eligible.length === 0 ? <p className="mt-4 text-sm text-mut">Хүргүүлэх боломжтой ачаа алга.</p> : (
          <div className="mt-4 grid gap-3">
            <div className="grid gap-1.5">
              {eligible.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line p-2.5 text-sm">
                  <input type="checkbox" checked={sel.has(p.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                  <span className="font-mono">{p.track_code}</span>
                </label>
              ))}
            </div>
            {kind === "province" && (
              <Field label="Аймаг">
                <Select value={province} onChange={(e) => setProvince(e.target.value)}>
                  <option value="">Сонгох</option>
                  {PROVINCES.map((p) => <option key={p}>{p}</option>)}
                </Select>
              </Field>
            )}
            <Field label={kind === "ub" ? "Хаяг" : "Сум, хүлээн авах хаяг / унааны зогсоол"}>
              <Textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === "ub" ? "Дүүрэг, хороо, байр, орц, тоот" : "Мөрөн сум, 5-р баг, ... эсвэл автобусны буудлаас авна"} className="min-h-20" />
            </Field>
            <Field label="Утас"><Input value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Нэмэлт"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Орцны код, цаг" /></Field>
            <Button variant="accent" onClick={submit}>Хүсэлт илгээх</Button>
          </div>
        )}
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Миний хүргэлтүүд</h2>
        {!list?.length ? <p className="mt-3 text-sm text-mut">Хүргэлт алга.</p> : (
          <ul className="mt-3 grid gap-3">
            {list.map((d) => (
              <li key={d.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={d.status === "delivered" ? "green" : d.status === "cancelled" ? "gray" : "orange"}>{DELIVERY_STATUS[d.status]}</Badge>
                  <span className="text-xs text-mut">{dt(d.created_at)}</span>
                </div>
                <p className="mt-2">{d.kind === "province" && <b>{d.province}: </b>}{d.address}</p>
                {(d.carrier || d.waybill) && <p className="mt-1">Тээвэр: <b>{d.carrier}</b>{d.waybill && <> · <span className="font-mono">{d.waybill}</span></>}</p>}
                <p className="mt-1 font-mono text-xs text-mut">{d.parcel_ids.map(code).join(", ")}</p>
                {d.driver && <p className="mt-1">Жолооч: <b>{d.driver}</b></p>}
                {d.status === "requested" && <Button size="sm" variant="ghost" className="mt-1 text-red-600" onClick={() => cancel(d.id)}>Цуцлах</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- Түрийвч, төлбөрийн түүх, урилга ---------- */
export function WalletTab({ me, bonus }: { me: Profile; bonus: number }) {
  const toast = useToast();
  const [w, setW] = useState<Wallet | null>(null);
  const [pays, setPays] = useState<Payment[] | null>(null);
  useEffect(() => {
    myOps.wallet().then(setW).catch(() => setW({ balance: 0, transactions: [] }));
    myOps.payments().then(setPays).catch(() => setPays([]));
  }, []);
  const link = typeof window === "undefined" ? "" : `${location.origin}/?ref=${me.customer_code}`;

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="grid h-fit gap-5">
        <div className={card}>
          <div className="text-sm text-mut">Түрийвчний үлдэгдэл</div>
          <div className="mt-1 text-3xl font-extrabold text-brand dark:text-blue-300">{money(w?.balance ?? 0)}</div>
          <p className="mt-2 text-xs text-mut">Буцаалт, нөхөн төлбөр, урамшуулал энд орно. Ачааны төлбөрөө түрийвчээсээ төлж болно.</p>
          <ul className="mt-4 grid max-h-64 gap-1 overflow-auto text-sm">
            {(w?.transactions ?? []).map((t) => (
              <li key={t.id} className="flex justify-between gap-2 border-b border-line/60 py-1.5">
                <span className="text-mut">{dt(t.created_at).slice(0, 10)} · {WALLET_REASON[t.reason] ?? t.reason}</span>
                <b className={t.amount < 0 ? "text-red-600" : "text-emerald-600"}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className={`${card} border-accent/40 bg-accent/5`}>
          <h2 className="flex items-center gap-2 text-lg font-bold"><Gift size={18} className="text-accent" />Найзаа урь</h2>
          <p className="mt-1 text-sm text-mut">Таны холбоосоор бүртгүүлсэн найз анх төлбөр төлөхөд танд {money(bonus)} урамшуулал түрийвчинд орно.</p>
          <div className="mt-3 flex gap-2">
            <Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button variant="outline" aria-label="Хуулах" onClick={() => navigator.clipboard.writeText(link).then(() => toast("Хуулсан", "ok"))}><Copy size={16} /></Button>
          </div>
        </div>
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Төлбөрийн түүх, И-баримт</h2>
        {!pays?.length ? <p className="mt-3 text-sm text-mut">Төлбөр алга.</p> : (
          <ul className="mt-3 grid gap-2">
            {pays.map((p) => (
              <li key={p.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-base">{money(p.amount)}</b>
                  <span className="text-xs text-mut">{dt(p.paid_at ?? p.created_at)}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge>{PAYMENT_METHOD_LABEL[p.method]}</Badge>
                  <Badge tone={p.status === "paid" ? "green" : "orange"}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                  {p.status === "paid" && <Badge tone={p.ebarimt_status === "issued" ? "blue" : "gray"}>И-баримт: {EBARIMT_STATUS[p.ebarimt_status ?? ""]}</Badge>}
                </div>
                {p.ebarimt_status === "issued" && <Ebarimt p={p} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Ebarimt({ p }: { p: Payment }) {
  const [qr, setQr] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => { if (show && p.ebarimt_qr) QRCode.toDataURL(p.ebarimt_qr, { margin: 1, width: 360 }).then(setQr); }, [show, p.ebarimt_qr]);
  return (
    <div className="mt-2 text-xs">
      <div>ДДТД: <span className="font-mono">{p.ebarimt_id}</span>{p.ebarimt_lottery && <> · Сугалаа: <b className="font-mono">{p.ebarimt_lottery}</b></>}</div>
      {p.ebarimt_qr && <button className="mt-1 font-semibold text-brand underline" onClick={() => setShow(!show)}>{show ? "Нуух" : "QR харах (ebarimt апп-аар уншуулна)"}</button>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {show && qr && <img src={qr} alt="И-баримтын QR" className="mt-2 w-44 rounded-lg border border-line bg-white p-1" />}
    </div>
  );
}

/* ---------- Гомдол ---------- */
export function ClaimsTab({ parcels }: { parcels: Parcel[] }) {
  const toast = useToast();
  const [list, setList] = useState<Claim[] | null>(null);
  const [type, setType] = useState<ClaimType>("damaged");
  const [pid, setPid] = useState("");
  const [desc, setDesc] = useState("");
  const load = useCallback(() => myOps.claims().then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const code = (id: string | null) => parcels.find((p) => p.id === id)?.track_code;

  const submit = async () => {
    if (desc.trim().length < 10) return toast("Асуудлаа дэлгэрэнгүй бичнэ үү", "err");
    try {
      await myOps.createClaim({ parcel_id: pid || null, type, description: desc.trim() });
      toast("Гомдол илгээлээ. Бид удахгүй хариу өгнө.", "ok");
      setDesc(""); setPid(""); load();
    } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className={`${card} grid h-fit gap-3`}>
        <h2 className="text-lg font-bold">Гомдол, санал гаргах</h2>
        <Field label="Төрөл">
          <Select value={type} onChange={(e) => setType(e.target.value as ClaimType)}>
            {Object.entries(CLAIM_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Ачаа">
          <Select value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">— Ерөнхий —</option>
            {parcels.map((p) => <option key={p.id} value={p.id}>{p.track_code}</option>)}
          </Select>
        </Field>
        <Field label="Дэлгэрэнгүй"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Юу болсон, хэзээ анзаарсан" /></Field>
        <Button onClick={submit}>Илгээх</Button>
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Миний гомдлууд</h2>
        {!list?.length ? <p className="mt-3 text-sm text-mut">Гомдол алга.</p> : (
          <ul className="mt-3 grid gap-3">
            {list.map((c) => (
              <li key={c.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={c.status === "resolved" ? "green" : c.status === "rejected" ? "gray" : "orange"}>{CLAIM_STATUS[c.status]}</Badge>
                  <b>{CLAIM_TYPE[c.type]}</b>
                  {code(c.parcel_id) && <span className="font-mono text-xs text-mut">{code(c.parcel_id)}</span>}
                  <span className="ml-auto text-xs text-mut">{dt(c.created_at)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap">{c.description}</p>
                {c.resolution && <p className="mt-2 rounded-lg bg-muted p-2"><b>Хариу:</b> {c.resolution}</p>}
                {c.compensated_at && <p className="mt-1 text-emerald-600">{money(c.compensation)} түрийвчинд орсон</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ---------- Ачааны зураг (харилцагч) ---------- */
export function ParcelPhotos({ parcelId }: { parcelId: string }) {
  const [list, setList] = useState<Photo[]>([]);
  useEffect(() => { myOps.photos(parcelId).then(setList).catch(() => setList([])); }, [parcelId]);
  if (!list.length) return null;
  return (
    <div className="md:col-span-2">
      <h3 className="mb-2 text-sm font-bold">Зураг</h3>
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="Ачааны зураг" className="h-24 w-24 rounded-lg object-cover" />
          </a>
        ))}
      </div>
    </div>
  );
}
