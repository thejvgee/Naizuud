"use client";
import Link from "next/link";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import { money } from "@/lib/format";
import { Card, PageHeader, Stat } from "@/components/ui";

export default function Dashboard() {
  const { data: s } = useLoad(() => api.dashboard());
  const lk = useLookup();
  if (!s) return <PageHeader title="Хянах самбар" desc="Ачаалж байна…" />;

  const maxDay = Math.max(1, ...s.daily.map((d) => d.revenue));
  const maxRoute = Math.max(1, ...s.by_route.map((r) => r.count));

  return (
    <>
      <PageHeader title="Хянах самбар" desc="Өнөөдрийн байдал, чиглэл бүрийн ачааны урсгал" />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Нийт ачаа" value={s.parcels_total} />
        <Stat label="Салбарт ирж, авахыг хүлээж буй" value={s.waiting_pickup} tone="accent" />
        <Stat label="Эзэнгүй ачаа" value={s.unowned} sub={<Link className="underline" href="/admin/parcels?owner=none">Харах</Link>} />
        <Stat label="Төлөгдөөгүй" value={money(s.unpaid_amount)} tone="accent" />
        <Stat label="Өнөөдрийн орлого" value={money(s.revenue_today)} tone="brand" />
        <Stat label="Энэ сарын орлого" value={money(s.revenue_month)} tone="brand" sub={`${s.orders_open} нээлттэй захиалга`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="Сүүлийн 14 хоногийн орлого">
          <div className="flex h-56 items-end gap-1.5">
            {s.daily.map((d) => (
              <div key={d.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] text-mut opacity-0 group-hover:opacity-100">{Math.round(d.revenue / 1000)}k</span>
                <div className="w-full rounded-t-md bg-brand/85 dark:bg-blue-400/80" style={{ height: `${(d.revenue / maxDay) * 100}%`, minHeight: d.revenue ? 4 : 1 }} title={`${d.date}: ${money(d.revenue)}, ${d.parcels} ачаа`} />
                <span className="text-[10px] text-mut">{d.date}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Чиглэлээр">
          <div className="grid gap-3">
            {s.by_route.map((r) => (
              <div key={r.route_id} className="grid grid-cols-[110px_minmax(0,1fr)_70px] items-center gap-3 text-sm">
                <span className="truncate font-medium">{lk.route(r.route_id)?.name}</span>
                <div className="h-3 rounded-full bg-muted"><div className="h-3 rounded-full bg-accent" style={{ width: `${(r.count / maxRoute) * 100}%` }} /></div>
                <span className="text-right text-mut"><b className="text-ink">{r.count}</b> · {Math.round(r.kg)}кг</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {lk.routes.map((r) => {
          const counts = r.statuses.map((st) => s.by_status.find((b) => b.status_id === st.id)?.count ?? 0);
          const max = Math.max(1, ...counts);
          return (
            <Card key={r.id} title={r.name} action={<Link href={`/admin/parcels?route=${r.id}`} className="text-sm font-semibold text-brand dark:text-blue-300">Бүгд →</Link>}>
              <div className="grid gap-2">
                {r.statuses.map((st, i) => (
                  <Link key={st.id} href={`/admin/parcels?route=${r.id}&status=${st.id}`} className="grid grid-cols-[minmax(0,1fr)_90px_32px] items-center gap-2 rounded-md text-sm hover:bg-muted">
                    <span className="truncate">{st.name}</span>
                    <div className="h-2 rounded-full bg-muted"><div className={`h-2 rounded-full ${st.is_arrived ? "bg-accent" : "bg-brand/70 dark:bg-blue-400/70"}`} style={{ width: `${(counts[i] / max) * 100}%` }} /></div>
                    <b className="text-right">{counts[i]}</b>
                  </Link>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
