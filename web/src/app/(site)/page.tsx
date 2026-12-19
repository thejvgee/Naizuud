"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ClipboardList, MapPin, PackageCheck, Search, ShoppingBag, Clock, Phone } from "lucide-react";
import { siteApi } from "@/lib/site-api";
import type { Branch, Route } from "@/lib/types";
import { money, TRANSPORT_LABEL } from "@/lib/format";
import { chargeableKg, parcelPrice } from "@/lib/pricing";
import { useSession } from "@/components/site/session";
import { TruckScene } from "@/components/site/Truck";
import { Field, Input, Select } from "@/components/ui";

const STEPS = [
  { icon: ClipboardList, t: "Нэвтэрч NZ код авах", d: "Утасны дугаараараа нэвтрэхэд танд хувийн NZ код олгогдоно." },
  { icon: ShoppingBag, t: "Агуулахын хаягаар захиалах", d: "Taobao, 1688, Amazon, Rakuten-ээс захиалахдаа манай агуулахын хаягийг кодтойгоо бичнэ." },
  { icon: Search, t: "Трак кодоо бүртгэх", d: "Худалдагчийн өгсөн трак кодыг бүртгэвэл ачаа ирэнгүүт таны нэр дээр орно." },
  { icon: Bell, t: "Мэдэгдэл авч, төлөөд авах", d: "Ачаа ирэхэд мэдэгдэл очно. QPay-ээр төлөөд салбараасаа аваарай." },
];

export default function Home() {
  const router = useRouter();
  const { requireLogin } = useSession();
  const [code, setCode] = useState("");
  const [routes, setRoutes] = useState<Route[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => {
    siteApi.routes().then(setRoutes).catch(() => {});
    siteApi.branches().then(setBranches).catch(() => {});
  }, []);

  const track = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    requireLogin(() => router.push(c ? `/my?track=${encodeURIComponent(c)}` : "/my"));
  };

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-900 to-brand text-white">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-4 py-12 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:px-6 md:py-20">
          <div>
            <h1 className="text-[clamp(34px,5.4vw,54px)] leading-[1.05] font-extrabold tracking-tight">Ачаагаа хаана явааг<br />агшин бүрт хараарай</h1>
            <p className="mt-4 max-w-[52ch] text-lg text-blue-100/90">Хятад, Япон, АНУ-аас захиалсан бараагаа трак кодоороо хянаж, ирэнгүүт мэдэгдэл авч, QPay-ээр төлөөд салбараасаа аваарай.</p>
            <form onSubmit={track} className="mt-7 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-2xl shadow-black/30 sm:flex-row">
              <label htmlFor="track" className="sr-only">Трак код</label>
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-4 -translate-y-1/2 text-slate-400" size={22} />
                <input id="track" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Трак кодоо оруулна уу"
                  className="h-14 w-full rounded-xl bg-transparent pr-3 pl-12 text-lg font-semibold tracking-wide text-slate-900 uppercase outline-none placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-slate-400 focus:bg-slate-50" />
              </div>
              <button className="h-14 rounded-xl bg-accent px-7 text-lg font-bold text-white hover:bg-accent-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Хайх</button>
            </form>
            <p className="mt-3 text-sm text-blue-200/80">Хайхад нэвтрэх шаардлагатай — таны ачааны мэдээлэл зөвхөн танд харагдана.</p>
          </div>
          <TruckScene />
        </div>
      </section>

      {/* Чиглэл, үнэ */}
      <section id="prices" className="scroll-mt-16 bg-bg">
        <div className="mx-auto max-w-[1240px] px-4 py-14 md:px-6">
          <h2 className="text-3xl font-extrabold tracking-tight">Чиглэл ба үнэ</h2>
          <p className="mt-2 text-mut">Төлбөрийг бодит жин ба эзэлхүүн жингийн ихээр нь тооцно.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {routes.map((r) => (
              <div key={r.id} className="rounded-2xl border border-line bg-panel p-6">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-xl font-bold">{r.name}</h3>
                  <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand dark:text-blue-300">{TRANSPORT_LABEL[r.transport]}</span>
                </div>
                <div className="mt-5 text-4xl font-extrabold tracking-tight text-accent">{money(r.price_per_kg)}<span className="text-base font-semibold text-mut"> / кг</span></div>
                <dl className="mt-4 grid grid-cols-2 gap-y-1 text-sm">
                  <dt className="text-mut">Хугацаа</dt><dd className="flex items-center gap-1.5"><Clock size={14} />{r.eta_days_min}–{r.eta_days_max} хоног</dd>
                  <dt className="text-mut">Доод төлбөр</dt><dd>{money(r.min_fee)}</dd>
                </dl>
                <ol className="mt-5 flex flex-wrap items-center gap-1 text-xs text-mut">
                  {r.statuses.map((s, i) => <li key={s.id} className="flex items-center gap-1">{i > 0 && <span className="text-line">→</span>}{s.name}</li>)}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Тооцоолуур */}
      <section id="calc" className="scroll-mt-16 bg-panel">
        <div className="mx-auto max-w-[1240px] px-4 py-14 md:px-6"><Calculator routes={routes} /></div>
      </section>

      {/* Хэрхэн */}
      <section id="how" className="scroll-mt-16 bg-brand-900 text-white">
        <div className="mx-auto max-w-[1240px] px-4 py-14 md:px-6">
          <h2 className="text-3xl font-extrabold tracking-tight">Хэрхэн ажилладаг вэ</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.t} className="rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent"><s.icon size={22} /></span>
                  <span className="text-sm font-bold text-blue-200">Алхам {i + 1}</span>
                </div>
                <h3 className="mt-4 text-lg font-bold">{s.t}</h3>
                <p className="mt-1 text-sm text-blue-100/80">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Салбар */}
      <section id="branches" className="scroll-mt-16 bg-bg">
        <div className="mx-auto max-w-[1240px] px-4 py-14 md:px-6">
          <h2 className="text-3xl font-extrabold tracking-tight">Салбар</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((b) => (
              <div key={b.id} className="grid gap-2 rounded-2xl border border-line bg-panel p-6">
                <h3 className="flex items-center gap-2 text-lg font-bold"><PackageCheck className="text-accent" size={20} />{b.name}</h3>
                {b.address && <p className="flex gap-2 text-sm"><MapPin size={16} className="mt-0.5 shrink-0 text-mut" />{b.address}</p>}
                {b.hours && <p className="flex gap-2 text-sm"><Clock size={16} className="mt-0.5 shrink-0 text-mut" />{b.hours}</p>}
                {b.phone && <p className="flex gap-2 text-sm"><Phone size={16} className="mt-0.5 shrink-0 text-mut" />{b.phone}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

function Calculator({ routes }: { routes: Route[] }) {
  const [rid, setRid] = useState("");
  const [w, setW] = useState("1");
  const [l, setL] = useState("");
  const [wd, setWd] = useState("");
  const [h, setH] = useState("");
  const route = routes.find((r) => r.id === rid) ?? routes[0];
  const res = useMemo(() => {
    if (!route) return null;
    const p = { weight_kg: +w || 0, length_cm: +l || null, width_cm: +wd || null, height_cm: +h || null };
    const ck = chargeableKg(p, route);
    return { ck, price: parcelPrice(ck, route), vol: p.length_cm && p.width_cm && p.height_cm ? (p.length_cm * p.width_cm * p.height_cm) / route.volumetric_divisor : 0 };
  }, [route, w, l, wd, h]);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center">
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight">Үнийн тооцоолуур</h2>
        <p className="mt-2 text-mut">Жин, хэмжээгээ оруулаад ойролцоо төлбөрөө мэдээрэй. Эцсийн жинг агуулахад хэмжинэ.</p>
        <div className="mt-6 grid gap-3">
          <Field label="Чиглэл">
            <Select id="calc-route" value={route?.id ?? ""} onChange={(e) => setRid(e.target.value)} className="h-12">
              {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Жин (кг)"><Input id="calc-w" type="number" min="0" step="0.1" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} className="h-12" /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Урт (см)"><Input id="calc-l" type="number" min="0" inputMode="numeric" value={l} onChange={(e) => setL(e.target.value)} className="h-12" /></Field>
            <Field label="Өргөн (см)"><Input id="calc-wd" type="number" min="0" inputMode="numeric" value={wd} onChange={(e) => setWd(e.target.value)} className="h-12" /></Field>
            <Field label="Өндөр (см)"><Input id="calc-h" type="number" min="0" inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)} className="h-12" /></Field>
          </div>
        </div>
      </div>
      <div className="rounded-3xl bg-brand p-8 text-white">
        <div className="text-sm text-blue-100">Ойролцоо төлбөр</div>
        <div className="mt-1 text-[clamp(40px,7vw,60px)] leading-none font-extrabold tracking-tight">{money(res?.price ?? 0)}</div>
        <div className="mt-6 grid gap-2 text-sm">
          <Row k="Бодит жин" v={`${+w || 0} кг`} />
          <Row k="Эзэлхүүн жин" v={res?.vol ? `${res.vol.toFixed(2)} кг` : "—"} />
          <Row k="Тооцох жин" v={`${res?.ck ?? 0} кг`} strong />
          {route && <Row k="Тариф" v={`${money(route.price_per_kg)}/кг · доод ${money(route.min_fee)}`} />}
        </div>
        <p className="mt-6 text-xs text-blue-200/80">Эзэлхүүн жин = урт × өргөн × өндөр / {route?.volumetric_divisor ?? 6000}</p>
      </div>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="flex justify-between border-b border-white/15 pb-2"><span className="text-blue-100">{k}</span><span className={strong ? "font-bold" : ""}>{v}</span></div>;
}
