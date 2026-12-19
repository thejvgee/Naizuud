"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, Phone, X } from "lucide-react";
import { siteApi } from "@/lib/site-api";
import type { Branch, Settings } from "@/lib/types";
import { ToastProvider } from "@/lib/hooks";
import { SessionProvider, useSession } from "./session";
import { cn } from "@/components/ui";

const LINKS = [
  { href: "/#prices", label: "Үнэ" },
  { href: "/#calc", label: "Тооцоолуур" },
  { href: "/#how", label: "Хэрхэн ажилладаг" },
  { href: "/#branches", label: "Салбар" },
];

export function Logo({ light }: { light?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5 font-extrabold", light ? "text-white" : "text-ink")}>
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-lg text-white">Н</span>
      <span className="text-[18px] leading-none">Найзууд Карго</span>
    </Link>
  );
}

function Header() {
  const { me, requireLogin } = useSession();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  const cta = me
    ? <Link href="/my" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-bold text-white hover:bg-accent-600">Миний ачаа</Link>
    : <button onClick={() => requireLogin(() => { location.href = "/my"; })} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-bold text-white hover:bg-accent-600">Нэвтрэх</button>;
  return (
    <header className="sticky top-0 z-40 bg-brand-900/95 text-white backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 md:px-6">
        <Logo light />
        <nav className="ml-auto hidden items-center gap-1 md:flex">
          {LINKS.map((l) => <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-blue-50/90 hover:bg-white/10">{l.label}</a>)}
        </nav>
        <div className="ml-auto md:ml-2">{cta}</div>
        <button className="p-2 md:hidden" aria-label="Цэс" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <nav className="grid border-t border-white/10 px-4 pb-3 md:hidden">
          {LINKS.map((l) => <a key={l.href} href={l.href} className="py-3 font-medium">{l.label}</a>)}
        </nav>
      )}
    </header>
  );
}

function Footer() {
  const [c, setC] = useState<Settings["company"] | null>(null);
  const [b, setB] = useState<Branch[]>([]);
  useEffect(() => { siteApi.company().then(setC).catch(() => {}); siteApi.branches().then(setB).catch(() => {}); }, []);
  return (
    <footer className="bg-brand-900 text-blue-100">
      <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-12 md:grid-cols-3 md:px-6">
        <div className="grid content-start gap-3">
          <Logo light />
          <p className="text-sm text-blue-200/80">Хятад, Япон, АНУ-аас захиалсан бараагаа найдвартай, хурдан хүлээн аваарай.</p>
        </div>
        <div className="grid content-start gap-2 text-sm">
          {(c?.phone || c?.facebook) && <b className="text-white">Холбоо барих</b>}
          {c?.phone && <span className="flex items-center gap-2"><Phone size={14} />{c.phone}</span>}
          {c?.facebook?.startsWith("https://") && <a href={c.facebook} className="underline" rel="noreferrer" target="_blank">Facebook хуудас</a>}
        </div>
        <div className="grid content-start gap-2 text-sm">
          <b className="text-white">Салбар</b>
          {b.map((x) => <span key={x.id}>{x.name} · {x.hours}</span>)}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-white/10 py-4 text-center text-xs text-blue-200/60">
        <span>© {new Date().getFullYear()} Найзууд Карго</span>
        <Link href="/terms" className="underline">Үйлчилгээний нөхцөл</Link>
        <Link href="/privacy" className="underline">Нууцлалын бодлого</Link>
      </div>
    </footer>
  );
}

export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <SessionProvider>
        <div className="flex min-h-screen flex-col">
          <Header />
          <div className="flex-1">{children}</div>
          <Footer />
        </div>
      </SessionProvider>
    </ToastProvider>
  );
}
