"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2 } from "lucide-react";
import { siteApi, type PayInvoice } from "@/lib/site-api";
import { money } from "@/lib/format";
import { Button, Dialog } from "@/components/ui";


/** QPay нэхэмжлэлийн QR, банкны апп-уудын холбоос; төлөгдсөн эсэхийг 3 сек тутам шалгана */
export function QPayDialog({ invoice, onClose, onPaid }: { invoice: PayInvoice | null; onClose: () => void; onPaid: () => void }) {
  const [qr, setQr] = useState("");
  const [paid, setPaid] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setPaid(false); setErr(""); setQr("");
    if (!invoice) return;
    if (invoice.qr_image) setQr("data:image/png;base64," + invoice.qr_image);
    else QRCode.toDataURL(invoice.qr_text, { margin: 1, width: 480 }).then(setQr);
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const s = await siteApi.paymentStatus(invoice.payment_id);
        if (s === "paid") { setPaid(true); onPaid(); return; }
      } catch (e) { setErr((e as Error).message); }
      setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stop = true; clearTimeout(t); };
  }, [invoice, onPaid]);

  if (!invoice) return null;
  return (
    <Dialog open onClose={onClose} title="QPay-ээр төлөх">
      {paid ? (
        <div className="grid justify-items-center gap-3 py-6 text-center">
          <CheckCircle2 size={56} className="text-emerald-500" />
          <b className="text-xl">Төлбөр амжилттай</b>
          <p className="text-sm text-mut">{money(invoice.amount)} төлөгдлөө. Салбараас ачаагаа авахдаа утасны дугаараа хэлэхэд хангалттай.</p>
          <Button onClick={onClose}>Хаах</Button>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="text-center">
            <div className="text-sm text-mut">Төлөх дүн</div>
            <div className="text-3xl font-extrabold text-accent">{money(invoice.amount)}</div>
          </div>
          {qr && <img src={qr} alt="QPay QR код" className="mx-auto w-60 rounded-lg border border-line bg-white p-2" />}
          <p className="text-center text-sm text-mut">Банкны апп-аараа QR кодыг уншуулна уу. Утаснаасаа орж байгаа бол доорх банкаа сонгоно уу.</p>
          {!!invoice.urls?.length && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {invoice.urls.map((u) => (
                <a key={u.name} href={u.link} className="flex min-h-11 items-center justify-center rounded-lg border border-line px-2 text-center text-xs font-semibold hover:bg-muted">{u.name}</a>
              ))}
            </div>
          )}
          <div className="flex items-center justify-center gap-2 text-sm text-mut"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" />Төлбөр хүлээж байна…</div>
          {err && <p className="text-center text-sm text-red-600">{err}</p>}
          {invoice.invoice_id.startsWith("MOCK") && (
            <Button variant="outline" onClick={() => siteApi.devPay(invoice.payment_id)}>Туршилт: төлсөн болгох</Button>
          )}
        </div>
      )}
    </Dialog>
  );
}
