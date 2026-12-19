import { useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { money, TRANSPORT_LABEL } from "../lib/format";
import { useStore } from "../lib/store";
import { Prohibited } from "../components/Prohibited";
import { Button, C, Card, Empty, H, Screen, T } from "../components/ui";

export default function Addresses() {
  const { routes, terms, me } = useStore();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (id: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <Screen>
      <Card tone="brand">
        <T>Онлайн дэлгүүрээс захиалахдаа хүргэлтийн хаяг дээр доорх хаягийг <T bold>яг хэвээр нь</T> хуулж бичээрэй. Таны код <T bold mono color={C.accent}>{me?.customer_code}</T> хаягт орсон байгаа.</T>
      </Card>
      {routes.length === 0 ? <Empty text="Чиглэл алга." /> : routes.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <H>{r.name}</H>
              <T mut size={12}>{TRANSPORT_LABEL[r.transport] ?? r.transport} · {money(r.price_per_kg)}/кг · {r.eta_days_min}–{r.eta_days_max} хоног</T>
            </View>
            <Button small variant="outline" icon={copied === r.id ? "checkmark" : "copy-outline"} title={copied === r.id ? "Хуулсан" : "Хуулах"}
              onPress={() => copy(r.id, r.warehouse_address)} disabled={!r.warehouse_address} />
          </View>
          <View style={{ backgroundColor: "#f1f4f9", borderRadius: 12, padding: 12 }}>
            <T mono selectable>{r.warehouse_address || "Хаяг оруулаагүй байна"}</T>
          </View>
        </Card>
      ))}
      <Prohibited terms={terms} />
    </Screen>
  );
}
