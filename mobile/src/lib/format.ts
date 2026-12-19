export const money = (n: number | null | undefined) =>
  n == null ? "—" : Math.round(n).toLocaleString("en-US").replace(/,/g, " ") + "₮";

export const kg = (n: number | null | undefined) => (n ? `${+n.toFixed(2)} кг` : "—");

export const dt = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const day = (s: string) => dt(s).slice(0, 10);

export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const normPhone = (s: string) => s.replace(/\D/g, "").slice(-8);

export const TRANSPORT_LABEL: Record<string, string> = {
  auto: "Авто",
  air: "Агаар",
  sea: "Далай",
  rail: "Төмөр зам",
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  requested: "Хүсэлт ирсэн",
  quoted: "Үнэ илгээсэн",
  paid: "Төлсөн",
  purchased: "Худалдаж авсан",
  shipped: "Ачаа болсон",
  cancelled: "Цуцалсан",
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = { qpay: "QPay", cash: "Бэлэн", transfer: "Шилжүүлэг", wallet: "Түрийвч" };
export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Хүлээгдэж буй",
  paid: "Төлөгдсөн",
  failed: "Амжилтгүй",
  refunded: "Буцаасан",
};
export const ROLE_LABEL: Record<string, string> = {
  customer: "Харилцагч",
  branch_staff: "Салбарын ажилтан",
  admin: "Супер админ",
};
