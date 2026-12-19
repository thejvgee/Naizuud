import { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errMsg } from "../../lib/api";
import { money, normCode } from "../../lib/format";
import { statusOf, useStore } from "../../lib/store";
import type { Parcel } from "../../lib/types";
import { ParcelCard } from "../../components/ParcelCard";
import { Button, C, Card, Chips, Empty, Icon, Input, Loading, Screen, T, toast } from "../../components/ui";

type Filter = "all" | "transit" | "arrived" | "done";

export default function MyParcels() {
  const { me, routes, parcels, reload } = useStore();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ code: string; state: "unclaimed" | "not_found"; route_id?: string } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [promo, setPromo] = useState<{ code: string; discount: number; key: string } | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [balance, setBalance] = useState(0);
  const [paying, setPaying] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await reload(); } catch (e) { toast(errMsg(e)); }
    setRefreshing(false);
    api.wallet().then((w) => setBalance(w.balance)).catch(() => {});
  }, [reload]);

  useFocusEffect(useCallback(() => {
    reload().catch(() => {});
    api.wallet().then((w) => setBalance(w.balance)).catch(() => {});
  }, [reload]));

  const group = useCallback((p: Parcel): Filter => {
    const { s } = statusOf(routes, p);
    if (s?.is_final) return "done";
    if (s?.is_arrived) return "arrived";
    return "transit";
  }, [routes]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, transit: 0, arrived: 0, done: 0 };
    for (const p of parcels ?? []) { c.all++; c[group(p)]++; }
    return c;
  }, [parcels, group]);

  if (!me) return null;
  if (parcels === null) return <Loading />;

  const search = async () => {
    const code = normCode(q);
    setFound(null);
    if (!code) return;
    const mine = parcels.find((p) => normCode(p.track_code) === code);
    if (mine) { router.push({ pathname: "/parcel/[id]", params: { id: mine.id } }); return; }
    try {
      const r = await api.track(code);
      if (r.state === "mine") { await reload(); router.push({ pathname: "/parcel/[id]", params: { id: r.parcel.id } }); }
      else setFound({ code, state: r.state, route_id: r.state === "unclaimed" ? r.route_id : undefined });
    } catch (e) { toast(errMsg(e)); }
  };
  const claim = async () => {
    if (!found?.route_id) return;
    try {
      await api.register({ track_code: found.code, route_id: found.route_id, note: "" });
      toast("Ачаа таны нэр дээр бүртгэгдлээ");
      setFound(null); setQ(""); reload().catch(() => {});
    } catch (e) { toast(errMsg(e)); }
  };

  const list = parcels.filter((p) => filter === "all" || group(p) === filter);
  const payable = parcels.filter((p) => !p.paid && p.price > 0);
  const selected = payable.filter((p) => sel.has(p.id));
  const gross = selected.reduce((a, p) => a + p.price + (p.storage_fee ?? 0), 0);
  const selKey = selected.map((p) => p.id).join(",");
  const promoOk = promo && promo.key === selKey ? promo : null;
  const total = gross - (promoOk?.discount ?? 0);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const checkPromo = async () => {
    const code = promoCode.trim().toUpperCase();
    if (!code || !selected.length) return;
    try {
      const r = await api.promoCheck(code, selected.map((p) => p.id));
      setPromo({ code, discount: r.discount, key: selKey });
      toast(`Хөнгөлөлт ${money(r.discount)}`);
    } catch (e) { setPromo(null); toast(errMsg(e)); }
  };
  const payWallet = async () => {
    setPaying(true);
    try {
      await api.payWallet(selected.map((p) => p.id), promoOk?.code);
      setSel(new Set()); setPromo(null);
      toast("Түрийвчээс төллөө");
      refresh();
    } catch (e) { toast(errMsg(e)); }
    finally { setPaying(false); }
  };
  const payQPay = () => router.push({ pathname: "/pay", params: { ids: selected.map((p) => p.id).join(","), promo: promoOk?.code ?? "" } });

  const FILTERS: [Filter, string][] = [
    ["all", `Бүгд ${counts.all}`], ["transit", `Замд ${counts.transit}`], ["arrived", `Ирсэн ${counts.arrived}`], ["done", `Олгосон ${counts.done}`],
  ];

  const footer = payable.length > 0 ? (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopWidth: 1, borderColor: C.line, padding: 12, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable onPress={() => setSel(selected.length === payable.length ? new Set() : new Set(payable.map((p) => p.id)))}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityRole="checkbox" accessibilityState={{ checked: selected.length === payable.length }}>
          <Icon name={selected.length === payable.length ? "checkbox" : "square-outline"} size={22} color={selected.length === payable.length ? C.accent : C.gray} />
          <T size={13}>Бүгд ({payable.length})</T>
        </Pressable>
        <Pressable onPress={() => setPromoOpen(!promoOpen)}><T size={13} bold color={C.brand}>Хөнгөлөлтийн код</T></Pressable>
        <View style={{ marginLeft: "auto", alignItems: "flex-end" }}>
          <T mut size={11}>Төлөх дүн</T>
          <T bold size={18}>{money(total)}</T>
          {promoOk ? <T size={11} color={C.green}>{promoOk.code}: −{money(promoOk.discount)}</T> : null}
        </View>
      </View>
      {promoOpen && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Input value={promoCode} onChangeText={(v) => setPromoCode(v.toUpperCase())} placeholder="КОД" autoCapitalize="characters" mono style={{ flex: 1, height: 42 }} />
          <Button small variant="outline" title="Шалгах" onPress={checkPromo} disabled={!promoCode.trim() || !selected.length} />
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {balance > 0 && balance >= total && selected.length > 0 && (
          <Button variant="outline" title={`Түрийвч (${money(balance)})`} onPress={payWallet} loading={paying} style={{ flex: 1 }} small />
        )}
        <Button variant="accent" icon="qr-code" title="QPay-ээр төлөх" onPress={payQPay} disabled={!selected.length || paying} style={{ flex: 1 }} small />
      </View>
    </View>
  ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.brand900 }} edges={["top"]}>
      <View style={{ backgroundColor: C.brand900, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, flexDirection: "row", alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <T color="#c7d5f2" size={13}>Сайн байна уу{me.name ? `, ${me.name}` : ""}</T>
          <T color="#fff" bold size={24}>Миний ачаа</T>
        </View>
        <Pressable onPress={() => router.push("/addresses")} style={{ backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, alignItems: "flex-end" }}>
          <T color="#c7d5f2" size={11}>Таны код</T>
          <T color={C.accent} bold mono size={20}>{me.customer_code ?? "—"}</T>
        </Pressable>
      </View>
      <Screen onRefresh={refresh} refreshing={refreshing} footer={footer}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Input value={q} onChangeText={setQ} placeholder="Трак кодоор хайх" autoCapitalize="characters" autoCorrect={false} mono
            returnKeyType="search" onSubmitEditing={search} style={{ flex: 1 }} accessibilityLabel="Трак кодоор хайх" />
          <Button title="Хайх" icon="search" onPress={search} />
        </View>

        {found && (
          <Card tone="accent">
            {found.state === "unclaimed" ? (
              <>
                <T bold><T mono>{found.code}</T> — энэ ачаа агуулахад бүртгэгдсэн, гэхдээ эзэнгүй байна.</T>
                <T mut>Таных бол өөрийн нэр дээр бүртгүүлээрэй.</T>
                <Button title="Миний ачаа" icon="checkmark" onPress={claim} />
              </>
            ) : (
              <>
                <T bold><T mono>{found.code}</T> — одоогоор агуулахад ирээгүй байна.</T>
                <T mut>Урьдчилан бүртгүүлбэл ачаа ирэнгүүт таны нэр дээр автоматаар орж, мэдэгдэл очно.</T>
                <Button title="Трак бүртгэх" icon="add" onPress={() => router.push({ pathname: "/register", params: { code: found.code } })} />
              </>
            )}
          </Card>
        )}

        <Chips value={filter} options={FILTERS} onChange={setFilter} />

        {list.length === 0 ? (
          <Empty text={parcels.length ? "Энэ ангилалд ачаа алга." : "Танд одоогоор ачаа алга. Захиалсан барааныхаа трак кодыг бүртгүүлээрэй."} />
        ) : list.map((p) => {
          const { r, idx } = statusOf(routes, p);
          return <ParcelCard key={p.id} p={p} r={r} idx={idx} selectable={!p.paid && p.price > 0} selected={sel.has(p.id)} onSelect={() => toggle(p.id)} />;
        })}
        {parcels.length === 0 && <Button variant="outline" title="Агуулахын хаяг харах" icon="location-outline" onPress={() => router.push("/addresses")} />}
      </Screen>
    </SafeAreaView>
  );
}
