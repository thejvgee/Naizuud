"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  BarChart3, Bell, Boxes, Building2, ClipboardList, Combine, CreditCard, FileClock, Handshake, LayoutDashboard, LogOut, Menu,
  MessageSquareWarning, Moon, Receipt, Route as RouteIcon, ScanBarcode, Settings, ShoppingCart, Sun, TicketPercent, Truck,
  UserCircle, UserCog, Users, Wallet, Warehouse, X,
} from "lucide-react";
import { AccountDialog } from "./AccountDialog";
import { cn, Spinner } from "./ui";
import { LookupProvider, ToastProvider } from "@/lib/hooks";
import { api, isMock, token } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { resetMock } from "@/lib/mock";

const NAV: { href: string; label: string; icon: typeof Boxes; group?: string; admin?: boolean }[] = [
  { href: "/admin", label: "Хянах самбар", icon: LayoutDashboard },
  { href: "/admin/parcels", label: "Ачаа", icon: Boxes, group: "Үйл ажиллагаа" },
  { href: "/admin/receive", label: "Скан / хүлээн авах", icon: ScanBarcode },
  { href: "/admin/shipments", label: "Ачилт", icon: Warehouse },
  { href: "/admin/deliveries", label: "Хүргэлт", icon: Truck },
  { href: "/admin/consolidations", label: "Нэгтгэх хүсэлт", icon: Combine },
  { href: "/admin/claims", label: "Гомдол", icon: MessageSquareWarning },
  { href: "/admin/orders", label: "Захиалга", icon: ShoppingCart , admin: true },
  { href: "/admin/payments", label: "Төлбөр", icon: CreditCard },
  { href: "/admin/cash", label: "Касс", icon: Wallet },
  { href: "/admin/customers", label: "Харилцагч", icon: Users },
  { href: "/admin/notifications", label: "Мэдэгдэл", icon: Bell , admin: true },
  { href: "/admin/promos", label: "Хөнгөлөлтийн код", icon: TicketPercent, admin: true },
  { href: "/admin/routes", label: "Чиглэл", icon: RouteIcon, group: "Тохиргоо" , admin: true },
  { href: "/admin/branches", label: "Салбар", icon: Building2 , admin: true },
  { href: "/admin/staff", label: "Ажилтан", icon: UserCog , admin: true },
  { href: "/admin/partners", label: "Түнш (API)", icon: Handshake , admin: true },
  { href: "/admin/settings", label: "Ерөнхий тохиргоо", icon: Settings , admin: true },
  { href: "/admin/reports", label: "Тайлан", icon: BarChart3, group: "Хяналт" , admin: true },
  { href: "/admin/finance", label: "Зардал, ашиг", icon: Receipt, admin: true },
  { href: "/admin/audit", label: "Үйлдлийн лог", icon: FileClock , admin: true },
];

const RoleCtx = createContext<string>("admin");
/** Нэвтэрсэн ажилтны эрх: "admin" | "branch_staff" */
export const useAuthRole = () => useContext(RoleCtx);
const BranchCtx = createContext<string | null>(null);
/** Нэвтэрсэн ажилтны салбар */
export const useAuthBranch = () => useContext(BranchCtx);

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<string>("admin");
  const [branch, setBranch] = useState<string | null>(null);
  const [account, setAccount] = useState(false);
  const [me, setMe] = useState<{ name: string; username?: string | null } | null>(null);

  useEffect(() => {
    if (!isMock && !token.get()) { router.replace("/admin/login"); return; }
    api.me()
      .then((p) => { setRole(p.role); setBranch(p.branch_id); setMe({ name: p.name, username: p.username }); setReady(true); })
      .catch(() => { token.clear(); router.replace("/admin/login"); });
    setDark(document.documentElement.classList.contains("dark"));
  }, [router]);
  useEffect(() => setOpen(false), [path]);

  // 30 минут идэвхгүй байвал автоматаар гаргана (хэн нэгэн хүний компьютер дээр нээлттэй үлдээхээс хамгаална).
  useEffect(() => {
    if (!ready) return;
    const KEY = "nz_last_active", LIMIT = 30 * 60 * 1000;
    const mark = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} };
    mark();
    const evs = ["pointerdown", "keydown", "scroll"] as const;
    let last = 0;
    const onAct = () => { const n = Date.now(); if (n - last > 15000) { last = n; mark(); } };
    evs.forEach((e) => window.addEventListener(e, onAct, { passive: true }));
    const t = setInterval(() => {
      const v = Number(localStorage.getItem(KEY) || 0);
      if (v && Date.now() - v > LIMIT) { token.clear(); router.replace("/admin/login"); }
    }, 30000);
    return () => { evs.forEach((e) => window.removeEventListener(e, onAct)); clearInterval(t); };
  }, [ready, router]);

  const toggleTheme = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle("dark", d);
    try { localStorage.setItem("nz_theme", d ? "dark" : "light"); } catch {}
  };

  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  const current = [...NAV].reverse().find((n) => active(n.href));
  const logout = () => { token.clear(); router.replace("/admin/login"); };
  const initials = (me?.name || me?.username || "?").trim().slice(0, 1).toUpperCase();

  const nav = (
    <nav className="flex h-full flex-col gap-0.5 overflow-y-auto px-3 pb-4">
      {NAV.filter((n) => role === "admin" || !n.admin).map((n) => (
        <div key={n.href}>
          {n.group && <div className="mt-5 mb-1.5 px-3 text-[11px] font-bold tracking-wider text-blue-200/50 uppercase">{n.group}</div>}
          <Link href={n.href} aria-current={active(n.href) ? "page" : undefined}
            className={cn("group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-blue-50/80 transition-colors hover:bg-white/[0.07] hover:text-white",
              active(n.href) && "bg-white/[0.12] text-white shadow-inner")}>
            {active(n.href) && <span className="absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-accent" />}
            <n.icon size={18} className={cn("shrink-0 transition-colors", active(n.href) ? "text-accent" : "text-blue-200/70 group-hover:text-white")} />
            {n.label}
          </Link>
        </div>
      ))}
      <div className="mt-auto grid gap-0.5 border-t border-white/10 pt-3">
        <button onClick={() => setAccount(true)} className="flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.07]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent to-orange-400 text-sm font-extrabold text-white">{initials}</span>
          <span className="min-w-0 leading-tight">
            <b className="block truncate text-sm text-white">{me?.name || me?.username || "Миний бүртгэл"}</b>
            <span className="text-xs text-blue-200/70">{ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role}</span>
          </span>
          <UserCircle size={16} className="ml-auto text-blue-200/60" />
        </button>
        <div className="flex gap-1">
          <button onClick={toggleTheme} title={dark ? "Цайвар горим" : "Бараан горим"} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-xl text-xs text-blue-50/80 hover:bg-white/[0.07]">
            {dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? "Цайвар" : "Бараан"}
          </button>
          <button onClick={logout} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-xl text-xs text-blue-50/80 hover:bg-red-500/20 hover:text-white">
            <LogOut size={16} />Гарах
          </button>
        </div>
      </div>
    </nav>
  );

  const logo = (
    <Link href="/admin" className="flex items-center gap-2.5 px-6 py-5 text-white">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-lg font-extrabold">Н</span>
      <span className="leading-tight"><b className="block text-[17px]">Найзууд Карго</b><span className="text-xs text-blue-200">Удирдлагын систем</span></span>
    </Link>
  );

  if (!ready) return (
    <div className="grid min-h-screen place-items-center">
      <div className="grid justify-items-center gap-3 text-sm text-mut"><Spinner size={28} />Ачааллаж байна…</div>
    </div>
  );

  return (
    <RoleCtx.Provider value={role}><BranchCtx.Provider value={branch}>
    <ToastProvider>
      <LookupProvider>
        <div className="min-h-screen lg:pl-64">
          <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-gradient-to-b from-brand-900 to-[#051a3d] lg:flex">{logo}{nav}</aside>
          {open && (
            <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setOpen(false)}>
              <div className="absolute inset-0 bg-black/40" />
              <aside className="nz-up relative flex h-full w-72 flex-col bg-gradient-to-b from-brand-900 to-[#051a3d]" onClick={(e) => e.stopPropagation()}>
                <button className="absolute top-5 right-3 p-2 text-white" onClick={() => setOpen(false)} aria-label="Хаах"><X /></button>
                {logo}{nav}
              </aside>
            </div>
          )}
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-panel/90 px-4 backdrop-blur lg:hidden">
            <button onClick={() => setOpen(true)} aria-label="Цэс" className="-ml-1 rounded-lg p-2 hover:bg-muted"><Menu /></button>
            <b className="truncate">{current?.label ?? "Найзууд Карго"}</b>
            <button onClick={toggleTheme} aria-label="Горим солих" className="ml-auto rounded-lg p-2 hover:bg-muted">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          </header>
          {isMock && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs md:px-8">
              <ClipboardList size={14} className="text-accent" />
              <span>Туршилтын горим: жишээ өгөгдөл, зөвхөн энэ хөтөчид хадгалагдана. Go API холбогдоход бодит өгөгдөл рүү шилжинэ.</span>
              <button className="font-semibold text-accent underline" onClick={() => { resetMock(); location.reload(); }}>Жишээг шинэчлэх</button>
            </div>
          )}
          <title>{`${current?.label ?? "Удирдлага"} · Найзууд Карго`}</title>
          <main key={path} className="nz-fade mx-auto max-w-[1400px] p-4 md:p-8">{children}</main>
          {account && <AccountDialog onClose={() => setAccount(false)} />}
        </div>
      </LookupProvider>
    </ToastProvider>
    </BranchCtx.Provider></RoleCtx.Provider>
  );
}
