"use client";
// shadcn/ui загварын хөнгөн компонентууд (Tailwind)
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { Check, Copy, Eye, EyeOff, Inbox, Loader2, Wand2, X } from "lucide-react";
import { useEffect, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

type BtnVariant = "primary" | "accent" | "outline" | "ghost" | "danger";
const btn: Record<BtnVariant, string> = {
  primary: "bg-brand text-white shadow-sm shadow-brand/20 hover:bg-brand-600 hover:shadow-md hover:shadow-brand/25",
  accent: "bg-accent text-white shadow-sm shadow-accent/25 hover:bg-accent-600 hover:shadow-md hover:shadow-accent/30",
  outline: "border border-line bg-panel hover:bg-muted hover:border-mut/40 text-ink",
  ghost: "hover:bg-muted text-ink",
  danger: "bg-red-600 text-white shadow-sm shadow-red-600/20 hover:bg-red-700",
};
export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer whitespace-nowrap",
        size === "sm" ? "h-8 rounded-lg px-3 text-sm" : size === "lg" ? "h-12 px-6 text-[15px]" : "h-10 px-4 text-sm",
        btn[variant], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...p}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  );
}

export const Spinner = ({ size = 20, className }: { size?: number; className?: string }) =>
  <Loader2 size={size} className={cn("animate-spin text-brand dark:text-blue-300", className)} aria-label="Ачааллаж байна" />;

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-lg bg-muted", className)} />;

const field = "w-full rounded-xl border border-line bg-panel px-3.5 h-11 text-[15px] text-ink placeholder:text-mut/70 transition-[border-color,box-shadow] duration-150 hover:border-mut/40 focus:outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 dark:focus:border-blue-400 dark:focus:ring-blue-400/20 disabled:opacity-60";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(field, className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(field, "h-auto py-2 min-h-24", className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(field, "pr-8", className)} {...p} />;

/** Санамсаргүй, уншихад амархан нууц үг (0/O, 1/l гэх мэт андуурагдах тэмдэгтгүй). */
export function makePassword(len = 10) {
  const a = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(r, (n) => a[n % a.length]).join("");
}

/**
 * Нууц үгийн талбар: 👁 харах/нуух, Caps Lock анхааруулга; generate=true үед «Үүсгэх» ба «Хуулах» товч.
 */
export function PasswordInput({ className, generate, onValue, value, ...p }:
  Omit<ComponentProps<"input">, "type"> & { generate?: boolean; onValue?: (v: string) => void }) {
  const [show, setShow] = useState(!!generate);
  const [caps, setCaps] = useState(false);
  const [copied, setCopied] = useState(false);
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);
  const iconBtn = "grid h-8 w-8 place-items-center rounded-lg text-mut transition-colors hover:bg-muted hover:text-ink";
  return (
    <div className="grid gap-1">
      <div className="relative">
        <input type={show ? "text" : "password"} className={cn(field, generate ? "pr-28 font-mono" : "pr-11", className)} value={value}
          onKeyDown={key} onKeyUp={key} onBlur={() => setCaps(false)} spellCheck={false} autoCapitalize="none" autoCorrect="off" {...p} />
        <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
          {generate && onValue && <>
            <button type="button" className={iconBtn} title="Санамсаргүй үүсгэх" aria-label="Санамсаргүй нууц үг үүсгэх"
              onClick={() => { onValue(makePassword()); setShow(true); }}><Wand2 size={16} /></button>
            <button type="button" className={iconBtn} title="Хуулах" aria-label="Нууц үг хуулах" disabled={!value}
              onClick={() => { navigator.clipboard?.writeText(String(value ?? "")).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }}>
              {copied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
            </button>
          </>}
          <button type="button" className={iconBtn} onClick={() => setShow(!show)} aria-label={show ? "Нууц үгийг нуух" : "Нууц үгийг харах"} title={show ? "Нуух" : "Харах"}>
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      </div>
      {caps && <span className="text-xs font-medium text-accent-700 dark:text-orange-300">⇪ Caps Lock асаалттай байна</span>}
    </div>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("grid gap-1.5 text-sm", className)}>
      <span className="font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-xs text-mut">{hint}</span>}
    </label>
  );
}

export function Card({ className, children, title, action }: { className?: string; children: ReactNode; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn("rounded-2xl border border-line bg-panel p-5 shadow-[0_1px_2px_rgba(13,21,48,0.04),0_4px_16px_-8px_rgba(13,21,48,0.08)]", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const tones = {
  gray: "bg-muted text-ink",
  blue: "bg-brand/10 text-brand dark:text-blue-300",
  orange: "bg-accent/15 text-accent-700 dark:text-orange-300",
  green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  red: "bg-red-500/15 text-red-700 dark:text-red-300",
};
export function Badge({ tone = "gray", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function PageHeader({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink md:text-[28px]">{title}</h1>
        {desc && <p className="mt-1 text-sm text-mut">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="nz-fade fixed inset-0 z-50 grid items-end bg-ink-strong/50 backdrop-blur-[2px] sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label={title} className={cn("nz-pop max-h-[92vh] w-full overflow-auto rounded-t-2xl bg-panel shadow-2xl sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel/95 px-5 py-3.5 backdrop-blur">
          <h3 className="text-[15px] font-bold">{title}</h3>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Хаах"><X size={18} /></Button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-panel px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-muted/40 text-left text-xs uppercase tracking-wide text-mut">
            {head.map((h, i) => <th key={i} className="px-3 py-3 font-semibold whitespace-nowrap first:rounded-l-lg last:rounded-r-lg">{h}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line/70 [&>tr]:transition-colors [&>tr:hover]:bg-brand/[0.03] dark:[&>tr:hover]:bg-white/[0.03] [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 py-14 text-center text-sm text-mut">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-muted"><Inbox size={22} className="text-mut" /></span>
      <div>{children}</div>
    </div>
  );
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: "accent" | "brand"; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(13,21,48,0.04)] transition-shadow hover:shadow-md">
      <div className="text-xs font-medium text-mut">{label}</div>
      <div className={cn("mt-1 text-2xl font-extrabold tracking-tight", tone === "accent" && "text-accent", tone === "brand" && "text-brand dark:text-blue-300")}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-mut">{sub}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", checked ? "bg-brand dark:bg-blue-500" : "bg-line")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      {label}
    </label>
  );
}
