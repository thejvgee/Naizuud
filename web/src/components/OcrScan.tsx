"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, Loader2 } from "lucide-react";
import jsQR from "jsqr";
import type { Worker } from "tesseract.js";
import { extractCandidates, fixOcr, type Candidates } from "@/lib/scan";
import { Button, Dialog } from "@/components/ui";

/**
 * Шошгоны зургаас (утасны камер, вэбкам, файл, clipboard) QR/баркод ба текстийг уншина.
 * 1) QR — jsQR, 2) 1D баркод — хөтөч дэмжвэл BarcodeDetector, 3) OCR — Tesseract (хөтөч дотор, үнэгүй).
 * Бүх файл /ocr-оос ачаалагдана: зураг гадагш явахгүй.
 */
export function OcrScan({ onResult }: { onResult: (raw: string, c: Candidates, source: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [img, setImg] = useState<string | null>(null);
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const worker = useRef<Promise<Worker> | null>(null);

  useEffect(() => () => { worker.current?.then((w) => w.terminate()); }, []);

  const getWorker = () => {
    worker.current ??= import("tesseract.js").then(({ createWorker }) =>
      createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", gzip: true }),
    );
    return worker.current;
  };

  const handle = async (file: Blob) => {
    setOpen(true);
    setText("");
    const url = URL.createObjectURL(file);
    setImg(url);
    try {
      const bmp = await createImageBitmap(file);
      // Том зургийг багасгана (QR болон OCR-д 1600px хангалттай)
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const ctx = cv.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0, cv.width, cv.height);

      setBusy("QR код хайж байна…");
      const qr = jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
      if (qr?.data) { finish(qr.data, "QR"); return; }

      const BD = (window as unknown as { BarcodeDetector?: new (o?: unknown) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (BD) {
        setBusy("Баркод хайж байна…");
        try {
          const codes = await new BD().detect(cv);
          if (codes.length) { finish(codes.map((c) => c.rawValue).join("\n"), "Баркод"); return; }
        } catch { /* дэмжихгүй формат */ }
      }

      setBusy("Текст уншиж байна (OCR)… эхний удаа ~5 сек");
      const w = await getWorker();
      const { data } = await w.recognize(cv);
      const t = data.text.trim();
      // OCR-д O↔0, I↔1 андуурал түгээмэл тул засварласан хувилбарыг нэмнэ
      const extra = extractCandidates(t).tracks.map(fixOcr).join("\n");
      finish(t + "\n" + extra, "OCR");
    } catch (e) {
      setBusy("");
      setText("Уншиж чадсангүй: " + (e as Error).message);
    }
  };

  const finish = (raw: string, source: string) => {
    setBusy("");
    setText(raw.trim());
    onResult(raw, extractCandidates(raw), source);
  };

  // Ctrl+V-ээр зураг буулгах
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"))?.getAsFile();
      if (f) { e.preventDefault(); handle(f); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Шошгоны зураг"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); e.target.value = ""; }} />
      <Button type="button" variant="outline" className="h-16 px-4" onClick={() => fileRef.current?.click()} title="Шошгоны зургаас унших (камер / файл / Ctrl+V)">
        <Camera size={20} /><span className="hidden sm:inline">Зургаас</span>
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Шошгоны зураг уншуулах"
        footer={<>
          <Button variant="outline" onClick={() => fileRef.current?.click()}><ImageUp size={16} />Өөр зураг</Button>
          <Button onClick={() => setOpen(false)}>Хаах</Button>
        </>}>
        <div className="grid gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img && <img src={img} alt="Шошгоны зураг" className="max-h-64 w-full rounded-lg bg-muted object-contain" />}
          {busy && <p className="flex items-center gap-2 text-sm text-mut"><Loader2 size={16} className="animate-spin" />{busy}</p>}
          {!busy && text && (
            <details className="text-sm">
              <summary className="cursor-pointer text-mut">Уншсан текст</summary>
              <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{text}</pre>
            </details>
          )}
          <p className="text-xs text-mut">Илэрсэн кодууд скан хэсэгт харагдана. Хамгийн сайн үр дүнд: шошгыг ойроос, тод, хазайлтгүй авна.</p>
        </div>
      </Dialog>
    </>
  );
}
