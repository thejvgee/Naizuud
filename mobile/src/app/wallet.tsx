import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api } from "../lib/api";
import { EBARIMT_STATUS, WALLET_REASON } from "../lib/labels";
import { dt, money, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from "../lib/format";
import type { Payment, Wallet } from "../lib/types";
import { QR } from "../components/QR";
import { Badge, C, Card, Empty, H, Loading, Screen, T } from "../components/ui";

export default function WalletScreen() {
  const [w, setW] = useState<Wallet | null>(null);
  const [pays, setPays] = useState<Payment[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    await Promise.all([
      api.wallet().then(setW).catch(() => setW({ balance: 0, transactions: [] })),
      api.payments().then(setPays).catch(() => setPays([])),
    ]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!w || !pays) return <Loading />;

  return (
    <Screen onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} refreshing={refreshing}>
      <Card tone="brand">
        <T mut>Түрийвчний үлдэгдэл</T>
        <T bold size={30} color={C.brand}>{money(w.balance)}</T>
        <T mut size={12}>Буцаалт, нөхөн төлбөр, урамшуулал энд орно. Ачааны төлбөрөө «Миний ачаа» хэсгээс түрийвчээрээ төлж болно.</T>
      </Card>
      {w.transactions.length > 0 && (
        <Card>
          <H>Түрийвчний гүйлгээ</H>
          {w.transactions.map((t) => (
            <View key={t.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderColor: C.line, paddingVertical: 6 }}>
              <View style={{ flex: 1 }}>
                <T>{WALLET_REASON[t.reason] ?? t.reason}</T>
                <T mut size={12}>{dt(t.created_at)}{t.note ? ` · ${t.note}` : ""}</T>
              </View>
              <T bold color={t.amount < 0 ? C.red : C.green}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</T>
            </View>
          ))}
        </Card>
      )}
      <H>Төлбөрийн түүх, И-баримт</H>
      {pays.length === 0 ? <Empty icon="receipt-outline" text="Төлбөр алга." /> : pays.map((p) => <PaymentCard key={p.id} p={p} />)}
    </Screen>
  );
}

function PaymentCard({ p }: { p: Payment }) {
  const [show, setShow] = useState(false);
  return (
    <Card>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <T bold size={17}>{money(p.amount)}</T>
        <T mut size={12}>{dt(p.paid_at ?? p.created_at)}</T>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Badge>{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</Badge>
        <Badge tone={p.status === "paid" ? "green" : "orange"}>{PAYMENT_STATUS_LABEL[p.status] ?? p.status}</Badge>
        {p.status === "paid" && <Badge tone={p.ebarimt_status === "issued" ? "blue" : "gray"}>И-баримт: {EBARIMT_STATUS[p.ebarimt_status ?? ""]}</Badge>}
        {p.discount ? <Badge tone="green">−{money(p.discount)}{p.promo_code ? ` ${p.promo_code}` : ""}</Badge> : null}
      </View>
      {p.ebarimt_status === "issued" && (
        <View style={{ gap: 4 }}>
          <T size={12}>ДДТД: <T mono size={12} selectable>{p.ebarimt_id}</T></T>
          {p.ebarimt_lottery ? <T size={12}>Сугалаа: <T bold mono size={12} selectable>{p.ebarimt_lottery}</T></T> : null}
          {p.ebarimt_qr ? (
            <Pressable onPress={() => setShow(!show)}><T bold color={C.brand} size={13}>{show ? "Нуух" : "QR харах (ebarimt апп-аар уншуулна)"}</T></Pressable>
          ) : null}
          {show && p.ebarimt_qr ? <QR value={p.ebarimt_qr} size={200} /> : null}
        </View>
      )}
    </Card>
  );
}
