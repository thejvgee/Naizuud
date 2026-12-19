// OCR-ийн файлуудыг (worker, wasm, англи хэлний өгөгдөл) public/ocr руу хуулна —
// гаднын CDN-ээс татахгүй, зураг серверт ч гарахгүй.
import { cpSync, mkdirSync, existsSync } from "node:fs";
const out = "public/ocr";
mkdirSync(out, { recursive: true });
const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
  ...["", "-simd", "-relaxedsimd"].map((v) => [`node_modules/tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `tesseract-core${v}-lstm.wasm.js`]),
];
for (const [from, to] of files) {
  if (!existsSync(from)) { console.error("OCR asset олдсонгүй:", from); process.exit(1); }
  cpSync(from, `${out}/${to}`);
}
console.log("OCR assets → public/ocr");
