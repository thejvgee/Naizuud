import { useState } from "react";
import { View } from "react-native";
import { chargeableKg, parcelPrice, volumetricKg } from "../lib/pricing";
import { kg, money } from "../lib/format";
import { useStore } from "../lib/store";
import { Card, Field, H, Input, Row, Screen, Select, T } from "../components/ui";

const num = (s: string) => Number(s.replace(",", ".")) || 0;

export default function Calculator() {
  const { routes, me } = useStore();
  const [rid, setRid] = useState("");
  const [w, setW] = useState("");
  const [l, setL] = useState("");
  const [wd, setWd] = useState("");
  const [h, setH] = useState("");
  const route = routes.find((r) => r.id === (rid || routes[0]?.id));
  const dims = { weight_kg: num(w), length_cm: num(l) || null, width_cm: num(wd) || null, height_cm: num(h) || null };
  const vol = route ? volumetricKg(dims, route.volumetric_divisor) : 0;
  const ch = route ? chargeableKg(dims, route) : 0;
  const price = route ? parcelPrice(ch, route) : 0;
  const vip = me?.discount_pct ? Math.round(price * (1 - me.discount_pct / 100)) : price;

  return (
    <Screen>
      <Card>
        <H>Үнэ тооцоолох</H>
        <Field label="Чиглэл">
          <Select value={route?.id ?? ""} title="Чиглэл" options={routes.map((r) => ({ value: r.id, label: r.name }))} onChange={setRid} />
        </Field>
        <Field label="Жин (кг)"><Input value={w} onChangeText={setW} keyboardType="decimal-pad" placeholder="1.5" /></Field>
        <T mut size={12}>Хэмжээ (см) — том, хөнгөн ачаанд эзэлхүүн жингээр бодогдоно</T>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Input value={l} onChangeText={setL} keyboardType="decimal-pad" placeholder="Урт" style={{ flex: 1 }} />
          <Input value={wd} onChangeText={setWd} keyboardType="decimal-pad" placeholder="Өргөн" style={{ flex: 1 }} />
          <Input value={h} onChangeText={setH} keyboardType="decimal-pad" placeholder="Өндөр" style={{ flex: 1 }} />
        </View>
      </Card>
      {route && (
        <Card tone="accent">
          <Row label="Эзэлхүүн жин" value={vol ? kg(vol) : "—"} />
          <Row label="Тооцох жин" value={kg(ch)} />
          <Row label="Кг-ийн үнэ" value={`${money(route.price_per_kg)} · доод ${money(route.min_fee)}`} />
          <Row label="Тээврийн төлбөр" value={price ? money(price) : "—"} strong />
          {me?.discount_pct && price ? <Row label={`VIP −${me.discount_pct}%`} value={money(vip)} strong /> : null}
          <T mut size={12}>Ойролцоо дүн. Эцсийн үнийг агуулахад жигнэж хэмжсэний дараа тооцно. Хадгалалт, даатгал, хүргэлт тусдаа.</T>
        </Card>
      )}
    </Screen>
  );
}
