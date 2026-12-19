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
import { cn } from "./ui";
import { LookupProvider, ToastProvider } from "@/lib/hooks";
import { api, isMock, token } from "@/lib/api";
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

  useEffect(() => {
    if (!isMock && !token.get()) { router.replace("/admin/login"); return; }
    api.me()
      .then((p) => { setRole(p.role); setBranch(p.branch_id); setReady(true); })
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

  const nav = (
    <nav className="flex h-full flex-col gap-0.5 overflow-y-auto px-3 pb-4">
      {NAV.filter((n) => role === "admin" || !n.admin).map((n) => (
        <div key={n.href}>
          {n.group && <div className="mt-4 mb-1 px-3 text-xs font-semibold text-blue-200/70">{n.group}</div>}
          <Link href={n.href}
            className={cn("flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-blue-50/90 hover:bg-white/10",
              active(n.href) && "bg-white/15 text-white")}>
            <n.icon size={18} className={active(n.href) ? "text-accent" : ""} />
            {n.label}
          </Link>
        </div>
      ))}
      <div className="mt-auto pt-4">
        <button onClick={toggleTheme} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-blue-50/90 hover:bg-white/10">
          {dark ? <Sun size={18} /> : <Moon size={18} />}{dark ? "Цайвар горим" : "Бараан горим"}
        </button>
        <button onClick={() => setAccount(true)} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-blue-50/90 hover:bg-white/10">
          <UserCircle size={18} />Миний бүртгэл
        </button>
        <button onClick={() => { token.clear(); router.replace("/admin/login"); }} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-blue-50/90 hover:bg-white/10">
          <LogOut size={18} />Гарах
        </button>
      </div>
    </nav>
  );

  const logo = (
    <Link href="/admin" className="flex items-center gap-2.5 px-6 py-5 text-white">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-lg font-extrabold">Н</span>
      <span className="leading-tight"><b className="block text-[17px]">Найзууд Карго</b><span className="text-xs text-blue-200">Удирдлагын систем</span></span>
    </Link>
  );

  if (!ready) return null;

  return (
    <RoleCtx.Provider value={role}><BranchCtx.Provider value={branch}>
    <ToastProvider>
      <LookupProvider>
        <div className="min-h-screen lg:pl-64">
          <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-brand-900 lg:flex">{logo}{nav}</aside>
          {open && (
            <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setOpen(false)}>
              <div className="absolute inset-0 bg-black/40" />
              <aside className="relative flex h-full w-72 flex-col bg-brand-900" onClick={(e) => e.stopPropagation()}>
                <button className="absolute top-5 right-3 p-2 text-white" onClick={() => setOpen(false)} aria-label="Хаах"><X /></button>
                {logo}{nav}
              </aside>
            </div>
          )}
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-panel/90 px-4 backdrop-blur lg:hidden">
            <button onClick={() => setOpen(true)} aria-label="Цэс" className="p-2"><Menu /></button>
            <b>Найзууд Карго</b>
          </header>
          {isMock && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent/10 px-4 py-2 text-xs md:px-8">
              <ClipboardList size={14} className="text-accent" />
              <span>Туршилтын горим: жишээ өгөгдөл, зөвхөн энэ хөтөчид хадгалагдана. Go API холбогдоход бодит өгөгдөл рүү шилжинэ.</span>
              <button className="font-semibold text-accent underline" onClick={() => { resetMock(); location.reload(); }}>Жишээг шинэчлэх</button>
            </div>
          )}
          <main className="mx-auto max-w-[1400px] p-4 md:p-8">{children}</main>
          {account && <AccountDialog onClose={() => setAccount(false)} />}
        </div>
      </LookupProvider>
    </ToastProvider>
    </BranchCtx.Provider></RoleCtx.Provider>
  );
}
