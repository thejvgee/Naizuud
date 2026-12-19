// Excel унших/татах (exceljs-г зөвхөн хэрэгтэй үед ачаална)

export async function readSheet(file: File): Promise<Record<string, string>[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = await file.text();
    const [head, ...lines] = text.split(/\r?\n/).filter(Boolean).map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, "")));
    return lines.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ""])));
  }
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const head: string[] = [];
  ws.getRow(1).eachCell((c, i) => (head[i] = String(c.text).trim()));
  const out: Record<string, string>[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o: Record<string, string> = {};
    head.forEach((h, i) => h && (o[h] = String(row.getCell(i).text ?? "").trim()));
    if (Object.values(o).some(Boolean)) out.push(o);
  });
  return out;
}

export async function downloadXlsx(filename: string, sheets: { name: string; rows: Record<string, string | number | boolean | null>[] }[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    const cols = Object.keys(s.rows[0] ?? { "": "" });
    ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(12, c.length + 4) }));
    ws.getRow(1).font = { bold: true };
    s.rows.forEach((r) => ws.addRow(r));
  }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Excel-ийн толгой нэрийг танина (монгол/англи/хятад хувилбарууд) */
export const COLS = {
  track: ["трак код", "трак", "track", "tracking", "track code", "运单号", "快递单号", "code"],
  weight: ["жин", "weight", "kg", "重量"],
  length: ["урт", "length", "长"],
  width: ["өргөн", "width", "宽"],
  height: ["өндөр", "height", "高"],
  phone: ["утас", "phone", "tel", "电话", "手机"],
  note: ["тайлбар", "note", "备注"],
  customer: ["nz код", "харилцагчийн код", "код nz", "customer code", "customer_code", "客户编号", "唛头"],
  shipment: ["ачилт", "машин", "shipment", "shipment code", "batch", "车次", "批次"],
  shelf: ["тавиур", "shelf", "location", "货架"],
};
export function pick(row: Record<string, string>, names: string[]) {
  const k = Object.keys(row).find((h) => names.includes(h.toLowerCase().trim()));
  return k ? row[k] : "";
}
