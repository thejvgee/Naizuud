import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, errMsg, type PayInvoice } from "../lib/api";
import { money } from "../lib/format";
import { useStore } from "../lib/store";
import { QR } from "../components/QR";
import { Button, C, Card, Icon, Loading, Screen, T, toast } from "../components/ui";

/** QPay нэхэмжлэл: QR + банкны апп-ууд; 3 сек тутам төлөгдсөн эсэхийг шалгана */
export default function Pay() {
  const { ids, promo } = useLocalSearchParams<{ ids: string; promo?: string }>();
  const { reload } = useStore();
  const [inv, setInv] = useState<PayInvoice | null>(null);
  const [err, setErr] = useState("");
  const [paid, setPaid] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !ids) return;
    started.current = true;
    api.pay(ids.split(",").filter(Boolean), promo || undefined).then(setInv).catch((e) => setErr(errMsg(e)));
  }, [ids, promo]);

  useEffect(() => {
    if (!inv || paid) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      try {
        const s = await api.paymentStatus(inv.payment_id);
        if (s === "paid") { setPaid(true); reload().catch(() => {}); return; }
      } catch { /* сүлжээ тасарвал дахин оролдоно */ }
      t = setTimeout(tick, 3000);
    };
    t = setTimeout(tick, 3000);
    return () => { stop = true; clearTimeout(t); };
  }, [inv, paid, reload]);

  if (err) return (
    <Screen>
      <Card tone="red"><T color={C.red}>{err}</T></Card>
      <Button variant="outline" title="Буцах" onPress={() => router.back()} />
    </Screen>
  );
  if (!inv) return <Loading text="Нэхэмжлэл үүсгэж байна…" />;

  if (paid) return (
    <Screen>
      <Card style={{ alignItems: "center", paddingVertical: 30 }}>
        <Icon name="checkmark-circle" size={72} color={C.green} />
        <T bold size={22}>Төлбөр амжилттай</T>
        <T mut center>{money(inv.amount)} төлөгдлөө. Салбараас ачаагаа авахдаа «Авах QR»-аа үзүүлэхэд хангалттай.</T>
        <Button title="Хаах" onPress={() => router.back()} style={{ alignSelf: "stretch" }} />
      </Card>
    </Screen>
  );

  const open = async (link: string) => {
    try { await Linking.openURL(link); }
    catch { toast("Энэ банкны апп суулгаагүй байна"); }
  };

  return (
    <Screen>
      <Card style={{ alignItems: "center" }}>
        <T mut>Төлөх дүн</T>
        <T bold size={30} color={C.accent}>{money(inv.amount)}</T>
        {inv.qr_image
          ? <Image source={{ uri: "data:image/png;base64," + inv.qr_image }} style={{ width: 230, height: 230 }} accessibilityLabel="QPay QR код" />
          : <QR value={inv.qr_text} size={230} />}
        <T mut center>Банкны апп-аа сонгож төлнө үү. Өөр утаснаас бол QR кодыг уншуулна.</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActivityIndicator color={C.accent} size="small" />
          <T mut>Төлбөр хүлээж байна…</T>
        </View>
      </Card>
      {!!inv.urls?.length && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {inv.urls.map((u) => (
            <Pressable key={u.name + u.link} onPress={() => open(u.link)}
              style={{ width: "31%", minHeight: 84, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", padding: 8, gap: 6 }}>
              {u.logo ? <Image source={{ uri: u.logo }} style={{ width: 36, height: 36, borderRadius: 8 }} /> : <Icon name="card-outline" color={C.brand} />}
              <T size={11} center bold numberOfLines={2}>{u.description || u.name}</T>
            </Pressable>
          ))}
        </View>
      )}
      {inv.invoice_id.startsWith("MOCK") && (
        <Card tone="accent">
          <T size={12}>QPay гэрээ хийгдээгүй тул туршилтын нэхэмжлэл байна.</T>
          <Button small variant="outline" title="Туршилт: төлсөн болгох" onPress={() => api.devPay(inv.payment_id).catch((e) => toast(errMsg(e)))} />
        </Card>
      )}
    </Screen>
  );
}
