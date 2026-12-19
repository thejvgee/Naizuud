// Хятадын шошгоны QR/баркод эсвэл OCR текстээс трак код, NZ харилцагчийн кодыг ялгана.
// Хятадын шошгон дээрх QR ихэвчлэн зөвхөн код биш: URL (…?no=YT123…), JSON
// ({"mailNo":"…"}), эсвэл олон мөр текст байдаг.

export interface Candidates {
  /** Магадлал өндрөөс нь эрэмбэлсэн трак кодууд */
  tracks: string[];
  /** NZ1001 гэх мэт харилцагчийн кодууд (шошгон дээр бичсэн "shipping mark") */
  customers: string[];
}

const TRACK_KEYS = /^(mail_?no|waybill_?no|waybill|tracking_?(no|number|code)?|track(ing)?|express_?no|logistic_?no|billcode|bill_?no|no|code|sn|number|运单号|单号)$/i;

// Түгээмэл хятад/олон улсын тээврийн компанийн кодын хэв маяг
const KNOWN = [
  /^(YT|JT|SF|ZT|YD|STO|ZTO|YTO|JD|JDV|JDX|DPK|EMS|LP|CN|UT|TT|KYE|DB|HT|BEST)[0-9A-Z]{8,22}$/,
  /^[A-Z]{2}\d{9}[A-Z]{2}$/, // UPU: LX123456789CN
  /^1Z[0-9A-Z]{16}$/, // UPS
  /^\d{10,22}$/, // ZTO, YTO, Yunda зэрэг зөвхөн тоо
];

const CUSTOMER = /^NZ\d{3,7}$/;

export const normToken = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

function score(t: string): number {
  if (KNOWN[0].test(t)) return 100;
  if (KNOWN[1].test(t) || KNOWN[2].test(t)) return 90;
  if (KNOWN[3].test(t)) return 70 + Math.min(t.length, 20) / 2;
  const digits = (t.match(/\d/g) ?? []).length;
  if (t.length >= 8 && t.length <= 30 && digits >= 6 && /^[A-Z]{0,5}\d/.test(t)) return 40 + digits;
  return 0;
}

/** Утга бүрээс боломжит кодуудыг гаргана */
export function extractCandidates(raw: string): Candidates {
  const prio: string[] = [];
  const pool = new Set<string>();
  const text = raw.trim();

  const addPrio = (v: unknown) => {
    if (typeof v === "string" || typeof v === "number") { const t = normToken(String(v)); if (t) prio.push(t); }
  };

  // JSON
  if (/^[{[]/.test(text)) {
    try {
      const walk = (o: unknown) => {
        if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (TRACK_KEYS.test(k)) addPrio(v); walk(v); }
      };
      walk(JSON.parse(text));
    } catch { /* JSON биш */ }
  }
  // URL
  for (const m of text.matchAll(/https?:\/\/\S+/gi)) {
    try {
      const u = new URL(m[0]);
      u.searchParams.forEach((v, k) => { if (TRACK_KEYS.test(k)) addPrio(v); pool.add(normToken(v)); });
      u.pathname.split("/").forEach((seg) => pool.add(normToken(seg)));
    } catch { /* URL биш */ }
  }
  // "运单号: YT123", "Tracking No. 123" гэх мэт
  for (const m of text.matchAll(/(?:运单号|单号|tracking\s*(?:no|number)?|waybill|mail\s*no)\s*[:：.#]?\s*([A-Za-z0-9-]{8,30})/gi)) addPrio(m[1]);
  // Ерөнхий токен. OCR текстийн хоосон зайтай кодыг ("YT 1234 5678") нэгтгэхийн тулд мөрийг бүхэлд нь ч авна.
  for (const tok of text.split(/[^A-Za-z0-9-]+/)) pool.add(normToken(tok));
  for (const line of text.split(/\r?\n/)) { const t = normToken(line); if (t.length <= 30) pool.add(t); }

  const customers = [...new Set([...prio, ...pool].filter((t) => CUSTOMER.test(t)))];
  const scored = new Map<string, number>();
  for (const t of prio) if (!CUSTOMER.test(t) && t.length >= 6) scored.set(t, Math.max(scored.get(t) ?? 0, 200 + score(t)));
  for (const t of pool) { if (CUSTOMER.test(t)) continue; const s = score(t); if (s > 0) scored.set(t, Math.max(scored.get(t) ?? 0, s)); }
  // Бүтэн текст өөрөө ганц код бол (энгийн баркод) хамгийн дээр
  const whole = normToken(text);
  if (whole && whole.length >= 6 && whole.length <= 40 && !/\s/.test(text) && !CUSTOMER.test(whole)) scored.set(whole, 1000);

  const tracks = [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 8);
  return { tracks, customers };
}

/** OCR-д түгээмэл андуурдаг тэмдэгтүүдийг засна (зөвхөн тоон хэсэгт) */
export function fixOcr(t: string): string {
  const m = t.match(/^([A-Z]{0,5})(.*)$/);
  if (!m) return t;
  return m[1] + m[2].replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
}

// USB сканнер «гар» шиг ажилладаг тул Windows-ийн гарын байрлал Монгол (кирилл) байвал
// латин үсгийн оронд кирилл бичигдэнэ. Монгол стандарт байрлалаас QWERTY руу буцаана.
const MN_TO_QWERTY: Record<string, string> = (() => {
  const pairs: [string, string][] = [
    ["фцужэнгшүзкъ", "qwertyuiop[]"],
    ["йыбөахролдп", "asdfghjkl;'"],
    ["ячёсмитьвю", "zxcvbnm,./"],
    ["№-\"₮:._,%?ещ", "1234567890-="],
  ];
  const m: Record<string, string> = {};
  for (const [c, l] of pairs) [...c].forEach((ch, i) => { m[ch] = l[i]; m[ch.toUpperCase()] = l[i].toUpperCase(); });
  return m;
})();

export function fixLayout(s: string): { text: string; changed: boolean } {
  if (!/[\u0400-\u04FF№₮]/.test(s)) return { text: s, changed: false };
  return { text: [...s].map((ch) => MN_TO_QWERTY[ch] ?? ch).join(""), changed: true };
}
