import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, errMsg } from "../../lib/api";
import { money } from "../../lib/format";
import { statusOf, useStore } from "../../lib/store";
import { QR } from "../../components/QR";
import { Badge, Button, C, Card, Empty, H, Screen, T } from "../../components/ui";

export default function Pickup() {
  const { me, routes, parcels, reload } = useStore();
  const [token, setToken] = useState("");
  const [exp, setExp] = useState<Date | null>(null);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState("");
  const [focused, setFocused] = useState(false);

  const make = useCallback(async () => {
    setErr("");
    try {
      const t = await api.pickupToken();
      setToken(t.token);
      setExp(new Date(t.expires_at));
    } catch (e) { setErr(errMsg(e)); }
  }, []);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    make();
    reload().catch(() => {});
    return () => setFocused(false);
  }, [make, reload]));

  useEffect(() => {
    if (!exp || !focused) return;
    const tick = () => {
      const s = Math.max(0, Math.round((exp.getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) make();
    };
    tick();
    const h = setInterval(tick, 1000);
    return () => clearInterval(h);
  }, [exp, focused, make]);

  const ready = (parcels ?? []).filter((p) => statusOf(routes, p).s?.is_arrived);
  const due = ready.filter((p) => !p.paid).reduce((a, p) => a + p.price + (p.storage_fee ?? 0), 0);

  return (
    <Screen>
      <Card style={{ alignItems: "center" }}>
        <H>Ачаа авах QR</H>
        <T mut center>Салбарын ажилтанд үзүүлэхэд таны бүх ирсэн ачаа шууд гарч ирнэ.</T>
        {err ? <T color={C.red} center>{err}</T> : token ? <QR value={token} size={250} /> : <View style={{ width: 250, height: 250, borderRadius: 12, backgroundColor: "#e9edf4" }} />}
        <T mono bold size={26} color={C.accent}>{me?.customer_code}</T>
        <T mut size={12} center>
          {left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} дараа шинэчлэгдэнэ · ` : ""}Дэлгэцийн зургийг бусадтай бүү хуваалцаарай
        </T>
        <Button small variant="outline" icon="refresh" title="Шинэчлэх" onPress={make} />
      </Card>
      <Card>
        <H>Авахад бэлэн ({ready.length})</H>
        {ready.length === 0 ? <Empty icon="time-outline" text="Одоогоор салбарт ирсэн ачаа алга." /> : ready.map((p) => (
          <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderColor: C.line, paddingVertical: 8 }}>
            <T mono style={{ flex: 1 }}>{p.track_code}</T>
            {p.shelf ? <Badge tone="gray">{p.shelf}</Badge> : null}
            {p.paid ? <Badge tone="green">Төлсөн</Badge> : <T bold>{money(p.price + (p.storage_fee ?? 0))}</T>}
          </View>
        ))}
        {due > 0 && <Card tone="accent"><T>Төлөх: <T bold>{money(due)}</T>. «Миний ачаа» хэсгээс QPay эсвэл түрийвчээр урьдчилан төлбөл салбар дээр хурдан.</T></Card>}
      </Card>
    </Screen>
  );
}
