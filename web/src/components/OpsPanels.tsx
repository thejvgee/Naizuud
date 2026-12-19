"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { ops, WALLET_REASON } from "@/lib/ops-api";
import { useToast } from "@/lib/hooks";
import type { Photo, Wallet } from "@/lib/types";
import { dt, money } from "@/lib/format";
import { Button, Field, Input, Select } from "./ui";

/** Ачааны зураг: утасны камераар шууд авах эсвэл файл сонгох */
export function PhotoPanel({ parcelId, compact }: { parcelId: string; compact?: boolean }) {
  const toast = useToast();
  const [list, setList] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { ops.photos(parcelId).then(setList).catch(() => setList([])); }, [parcelId]);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      let l = list;
      for (const f of Array.from(files)) l = await ops.uploadPhoto(parcelId, f);
      setList(l);
      toast("Зураг нэмэгдлээ");
    } catch (e) { toast((e as Error).message, "err"); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  };
  const del = async (id: string) => {
    try { setList(await ops.deletePhoto(parcelId, id)); } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {list.map((p) => (
          <div key={p.id} className="group relative">
            <a href={p.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="Ачааны зураг" className={compact ? "h-16 w-16 rounded-lg object-cover" : "h-24 w-24 rounded-lg object-cover"} />
            </a>
            <button onClick={() => del(p.id)} aria-label="Зураг устгах"
              className="absolute top-1 right-1 hidden rounded-md bg-black/60 p-1 text-white group-hover:block"><Trash2 size={12} /></button>
          </div>
        ))}
        <button onClick={() => file.current?.click()} disabled={busy}
          className={`${compact ? "h-16 w-16" : "h-24 w-24"} grid place-items-center rounded-lg border-2 border-dashed border-line text-mut hover:border-brand hover:text-brand disabled:opacity-50`}>
          <span className="grid place-items-center gap-1 text-xs"><Camera size={18} />{busy ? "..." : "Зураг"}</span>
        </button>
        <input ref={file} type="file" accept="image/*" capture="environment" multiple hidden aria-label="Ачааны зураг нэмэх" onChange={(e) => upload(e.target.files)} />
      </div>
    </div>
  );
}

/** Харилцагчийн түрийвч: үлдэгдэл, гүйлгээ, админ залруулга */
export function WalletPanel({ customerId, canAdjust }: { customerId: string; canAdjust: boolean }) {
  const toast = useToast();
  const [w, setW] = useState<Wallet | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("refund");
  const [note, setNote] = useState("");
  useEffect(() => { ops.wallet(customerId).then(setW).catch(() => setW(null)); }, [customerId]);

  const adjust = async (sign: 1 | -1) => {
    const a = +amount;
    if (!a || a <= 0) return toast("Дүн оруулна уу", "err");
    try {
      setW(await ops.walletAdjust(customerId, sign * a, reason, note));
      setAmount(""); setNote("");
      toast("Түрийвч шинэчлэгдлээ");
    } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex items-baseline justify-between">
        <span className="font-bold">Түрийвч</span>
        <span className="text-xl font-extrabold text-brand">{money(w?.balance ?? 0)}</span>
      </div>
      {canAdjust && (
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr]">
          <Field label="Дүн (₮)"><Input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Шалтгаан">
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              {["refund", "topup", "compensation", "adjust"].map((k) => <option key={k} value={k}>{WALLET_REASON[k]}</option>)}
            </Select>
          </Field>
          <Field label="Тайлбар"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex gap-2 sm:col-span-3">
            <Button size="sm" onClick={() => adjust(1)}>+ Нэмэх</Button>
            <Button size="sm" variant="outline" onClick={() => adjust(-1)}>− Хасах</Button>
          </div>
        </div>
      )}
      <ul className="mt-3 grid max-h-40 gap-1 overflow-auto text-sm">
        {(w?.transactions ?? []).map((t) => (
          <li key={t.id} className="flex justify-between gap-2 border-b border-line/60 py-1">
            <span className="text-mut">{dt(t.created_at)} · {WALLET_REASON[t.reason] ?? t.reason}{t.note && ` · ${t.note}`}</span>
            <b className={t.amount < 0 ? "text-red-600" : "text-emerald-600"}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</b>
          </li>
        ))}
        {w && !w.transactions.length && <li className="text-mut">Гүйлгээ алга</li>}
      </ul>
    </div>
  );
}
