// Төлөвийн нэрс (вэбийн ops-api.ts-тэй ижил)
import type { ClaimStatus, ClaimType, DeliveryStatus } from "./types";

export const DEFAULT_PROHIBITED = [
  "Зэвсэг, сум, тэсрэх бодис", "Хар тамхи, мансууруулах бодис", "Шатамхай шингэн, хий (бензин, сав дахь хий)",
  "Литийн задгай батарей, пауэр банк (тусгай зөвшөөрөлгүй)", "Мөнгөн тэмдэгт, үнэт цаас", "Амьд амьтан, ургамал",
  "Хуурамч (брэндийн дуураймал) бараа", "Эм, тариа (зөвшөөрөлгүй)",
].join("\n");
export const CONSOLIDATION_STATUS: Record<string, string> = { requested: "Хүлээгдэж буй", done: "Нэгтгэсэн", cancelled: "Цуцалсан" };

export const DELIVERY_STATUS: Record<DeliveryStatus, string> = {
  requested: "Хүсэлт ирсэн",
  assigned: "Жолооч оноосон",
  out: "Хүргэлтэд гарсан",
  delivered: "Хүргэсэн",
  cancelled: "Цуцалсан",
};
export const CLAIM_TYPE: Record<ClaimType, string> = {
  damaged: "Эвдэрсэн",
  missing: "Дутуу / алга болсон",
  wrong: "Буруу бараа",
  late: "Удаашрал",
  other: "Бусад",
};
export const CLAIM_STATUS: Record<ClaimStatus, string> = {
  open: "Шинэ",
  reviewing: "Шалгаж байна",
  resolved: "Шийдвэрлэсэн",
  rejected: "Татгалзсан",
};
export const WALLET_REASON: Record<string, string> = {
  refund: "Буцаалт",
  adjust: "Залруулга",
  compensation: "Нөхөн төлбөр",
  topup: "Цэнэглэлт",
  payment: "Төлбөр",
  referral: "Урилгын урамшуулал",
};
export const EBARIMT_STATUS: Record<string, string> = {
  "": "—",
  skipped: "Тохируулаагүй",
  pending: "Илгээж байна",
  issued: "Гарсан",
  failed: "Алдаа",
};
