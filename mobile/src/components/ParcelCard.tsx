import { Pressable, View } from "react-native";
import { router } from "expo-router";
import type { Parcel, Route } from "../lib/types";
import { dt, kg, money } from "../lib/format";
import { Badge, C, Icon, T } from "./ui";

/** Ачааны явцын цэгүүд */
export function Progress({ steps, idx }: { steps: Route["statuses"]; idx: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} accessibilityLabel={`Явц ${idx + 1}/${steps.length}`}>
      {steps.map((st, i) => (
        <View key={st.id} style={{ flexDirection: "row", alignItems: "center", flex: i < steps.length - 1 ? 1 : 0 }}>
          <View style={{
            width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center",
            backgroundColor: i < idx ? C.brand : i === idx ? C.accent : "#e9edf4",
            borderWidth: i === idx ? 3 : 0, borderColor: "#ffd2b0",
          }}>
            {i < idx ? <Icon name="checkmark" size={13} color="#fff" /> : <T size={10} bold color={i === idx ? "#fff" : C.mut}>{i + 1}</T>}
          </View>
          {i < steps.length - 1 && <View style={{ flex: 1, height: 3, marginHorizontal: 3, borderRadius: 2, backgroundColor: i < idx ? C.brand : "#e9edf4" }} />}
        </View>
      ))}
    </View>
  );
}

export function ParcelCard({ p, r, idx, selectable, selected, onSelect }: {
  p: Parcel; r?: Route; idx: number; selectable: boolean; selected: boolean; onSelect: () => void;
}) {
  const s = idx >= 0 ? r?.statuses[idx] : undefined;
  return (
    <View style={{ backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: selected ? C.accent : C.line, flexDirection: "row" }}>
      {selectable && (
        <Pressable onPress={onSelect} hitSlop={6} style={{ paddingLeft: 14, paddingTop: 16 }} accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }} accessibilityLabel={`${p.track_code} төлөхөөр сонгох`}>
          <Icon name={selected ? "checkbox" : "square-outline"} size={24} color={selected ? C.accent : C.gray} />
        </Pressable>
      )}
      <Pressable style={{ flex: 1, padding: 14, gap: 8 }} onPress={() => router.push({ pathname: "/parcel/[id]", params: { id: p.id } })}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 6 }}>
            <T mono bold size={15} selectable>{p.track_code}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Badge tone={s?.is_final ? "green" : s?.is_arrived ? "orange" : "blue"}>{s?.name ?? "—"}</Badge>
              {p.price > 0 && (p.paid ? <Badge tone="green">Төлсөн</Badge> : <Badge tone="red">Төлөөгүй</Badge>)}
              {p.merged_into ? <Badge tone="gray">Нэгтгэгдсэн</Badge> : null}
              {p.insured ? <Badge tone="blue">Даатгалтай</Badge> : null}
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T bold size={16}>{p.price ? money(p.price) : "—"}</T>
            {p.storage_fee ? <T size={11} bold color={C.accent}>+{money(p.storage_fee)} хадгалалт</T> : null}
            <T mut size={12}>{kg(p.chargeable_kg || p.weight_kg)}</T>
          </View>
        </View>
        <T mut size={12}>
          {r?.name ?? ""} · {dt(p.updated_at)}
          {p.shipment_code && !s?.is_arrived && !s?.is_final ? ` · Ачилт ${p.shipment_code}${p.shipment_eta ? ` · хүрэх ${p.shipment_eta}` : ""}` : ""}
        </T>
        {r && r.statuses.length > 0 && <Progress steps={r.statuses} idx={idx} />}
      </Pressable>
    </View>
  );
}
