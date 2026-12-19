import type { Order, Parcel, Route } from "./types";

/** Эзэлхүүн жин (кг) = урт × өргөн × өндөр (см) / divisor */
export function volumetricKg(p: Pick<Parcel, "length_cm" | "width_cm" | "height_cm">, divisor: number) {
  if (!p.length_cm || !p.width_cm || !p.height_cm || !divisor) return 0;
  return (p.length_cm * p.width_cm * p.height_cm) / divisor;
}

/** Тооцох жин = бодит жин ба эзэлхүүн жингийн их нь */
export function chargeableKg(p: Pick<Parcel, "weight_kg" | "length_cm" | "width_cm" | "height_cm">, route: Route) {
  return round(Math.max(p.weight_kg || 0, volumetricKg(p, route.volumetric_divisor)), 3);
}

/** Төлбөр = max(хамгийн бага төлбөр, тооцох жин × кг үнэ); жингүй бол 0 */
export function parcelPrice(chargeable: number, route: Route) {
  if (!chargeable) return 0;
  return Math.round(Math.max(route.min_fee, chargeable * route.price_per_kg));
}

/** Захиалгын нийт ₮ = (барааны үнэ + дотоод хүргэлт) × ханш × (1 + шимтгэл%) */
export function orderTotal(o: Pick<Order, "item_total" | "local_shipping" | "fx_rate" | "service_fee_pct">) {
  if (o.item_total == null || !o.fx_rate) return null;
  const base = (o.item_total + (o.local_shipping || 0)) * o.fx_rate;
  return Math.round(base * (1 + (o.service_fee_pct || 0) / 100));
}

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
