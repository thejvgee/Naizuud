import { useCallback, useEffect, useState } from "react";
import { Image, Linking, Modal, Pressable, ScrollView, Switch, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { api, errMsg } from "../../lib/api";
import { dt, kg, money } from "../../lib/format";
import { statusOf, useStore } from "../../lib/store";
import type { Parcel, ParcelEvent, Photo } from "../../lib/types";
import { Progress } from "../../components/ParcelCard";
import { Badge, Button, C, Card, confirm, Divider, Empty, Field, H, Icon, Input, Loading, Row, Screen, T, toast } from "../../components/ui";

export default function ParcelDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { parcels, routes, terms, reload } = useStore();
  const p = parcels?.find((x) => x.id === id);
  const [events, setEvents] = useState<ParcelEvent[] | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [big, setBig] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.events(id).then(setEvents).catch(() => setEvents([]));
    api.photos(id).then(setPhotos).catch(() => setPhotos([]));
  }, [id]);
  useEffect(() => { if (parcels && !p) reload().catch(() => {}); }, [parcels, p, reload]);

  if (!parcels) return <Loading />;
  if (!p) return <Screen><Empty icon="search" text="Ачаа олдсонгүй." /></Screen>;

  const { r, idx, s } = statusOf(routes, p);
  const steps = r?.statuses ?? [];
  const sname = (sid: string) => steps.find((x) => x.id === sid)?.name ?? "—";
  const canDelete = idx === 0 && !p.weight_kg && !p.paid;
  const locked = !!(s?.is_arrived || s?.is_final || p.paid);

  const del = async () => {
    if (!(await confirm("Устгах", `${p.track_code} бүртгэлийг устгах уу?`, "Устгах"))) return;
    try { await api.remove(p.id); toast("Устгалаа"); await reload(); router.back(); }
    catch (e) { toast(errMsg(e)); }
  };
  const copy = async () => { await Clipboard.setStringAsync(p.track_code); toast("Хуулсан"); };

  return (
    <Screen>
      <Stack.Screen options={{ title: p.track_code }} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T mono bold size={17} style={{ flex: 1 }} selectable>{p.track_code}</T>
          <Pressable onPress={copy} hitSlop={8} accessibilityLabel="Трак код хуулах"><Icon name="copy-outline" color={C.brand} /></Pressable>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Badge tone={s?.is_final ? "green" : s?.is_arrived ? "orange" : "blue"}>{s?.name ?? "—"}</Badge>
          {p.price > 0 && (p.paid ? <Badge tone="green">Төлсөн</Badge> : <Badge tone="red">Төлөөгүй</Badge>)}
          {p.merged_into ? <Badge tone="gray">Нэгтгэгдсэн</Badge> : null}
          {p.insured ? <Badge tone="blue">Даатгалтай</Badge> : null}
        </View>
        <T mut>{r?.name}</T>
        {steps.length > 0 && <Progress steps={steps} idx={idx} />}
        {s?.description ? <T>{s.description}</T> : null}
        {p.shipment_code && !s?.is_arrived && !s?.is_final ? (
          <Card tone="brand"><T>Ачилт <T bold>{p.shipment_code}</T>{p.shipment_eta ? <> · хүрэх төлөвлөгөө <T bold>{p.shipment_eta}</T></> : null}</T></Card>
        ) : null}
        {s?.is_arrived && p.shelf ? <Card tone="accent"><T>Салбарт ирсэн. Тавиур: <T bold mono>{p.shelf}</T></T></Card> : null}
      </Card>

      <Card>
        <H>Төлбөр, жин</H>
        <Row label="Төлөх" value={p.price ? money(p.price) : "—"} strong />
        {!!p.storage_fee && <Row label="Хадгалалтын төлбөр" value={money(p.storage_fee)} color={C.accent} />}
        {!!p.base_price && p.base_price !== p.price && <Row label="Тээврийн үнэ" value={money(p.base_price)} />}
        {!!p.insurance_fee && <Row label="Даатгал" value={money(p.insurance_fee)} />}
        {!!p.extra_fee && <Row label="Нэгтгэх үйлчилгээ" value={money(p.extra_fee)} />}
        <Divider />
        <Row label="Бодит жин" value={kg(p.weight_kg)} />
        <Row label="Хэмжээ" value={p.length_cm && p.width_cm && p.height_cm ? `${p.length_cm}×${p.width_cm}×${p.height_cm} см` : "—"} />
        <Row label="Тооцох жин" value={kg(p.chargeable_kg)} />
        <Row label="Бүртгэсэн" value={dt(p.created_at)} />
        {s?.is_arrived && p.arrived_at ? <Row label="Салбарт ирсэн" value={dt(p.arrived_at)} /> : null}
        {p.note ? <Row label="Тэмдэглэл" value={p.note} /> : null}
        {!p.paid && p.price > 0 && (
          <Button variant="accent" icon="qr-code" title={`Төлөх ${money(p.price + (p.storage_fee ?? 0))}`}
            onPress={() => router.push({ pathname: "/pay", params: { ids: p.id, promo: "" } })} />
        )}
      </Card>

      {photos.length > 0 && (
        <Card>
          <H>Зураг</H>
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {photos.map((ph) => (
              <Pressable key={ph.id} onPress={() => setBig(ph.url)} accessibilityLabel="Ачааны зураг томруулах">
                <Image source={{ uri: ph.url }} style={{ width: 110, height: 110, borderRadius: 10, backgroundColor: "#e9edf4" }} />
              </Pressable>
            ))}
          </ScrollView>
        </Card>
      )}

      <Card>
        <H>Түүх</H>
        {events === null ? <T mut>…</T> : events.length === 0 ? <T mut>Түүх алга.</T> : (
          <View style={{ borderLeftWidth: 2, borderColor: C.line, marginLeft: 6, paddingLeft: 16, gap: 14 }}>
            {[...events].reverse().map((e, i) => (
              <View key={e.id}>
                <View style={{ position: "absolute", left: -23, top: 4, width: 12, height: 12, borderRadius: 6, backgroundColor: i === 0 ? C.accent : C.brand, borderWidth: 2, borderColor: "#fff" }} />
                <T bold>{sname(e.status_id)}</T>
                <T mut size={12}>{dt(e.created_at)}{e.note ? ` · ${e.note}` : ""}</T>
              </View>
            ))}
          </View>
        )}
      </Card>

      {!p.merged_into && <Insurance p={p} pct={terms?.insurance_pct ?? 0} min={terms?.insurance_min ?? 0} locked={locked} onSaved={() => reload().catch(() => {})} />}

      {canDelete && <Button variant="ghost" icon="trash-outline" title="Бүртгэл устгах" onPress={del} />}

      <Modal visible={!!big} transparent onRequestClose={() => setBig(null)} animationType="fade">
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.9)", justifyContent: "center" }} onPress={() => setBig(null)}>
          {big ? <Image source={{ uri: big }} style={{ width: "100%", height: "80%" }} resizeMode="contain" /> : null}
          {big ? <Pressable onPress={() => Linking.openURL(big)} style={{ alignSelf: "center", marginTop: 12 }}><T color="#fff">Хөтчөөр нээх</T></Pressable> : null}
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Insurance({ p, pct, min, locked, onSaved }: { p: Parcel; pct: number; min: number; locked: boolean; onSaved: () => void }) {
  const [declared, setDeclared] = useState(p.declared_value ? String(p.declared_value) : "");
  const [insured, setInsured] = useState(!!p.insured);
  const [busy, setBusy] = useState(false);
  const fee = insured && Number(declared) > 0 ? Math.max(min, Math.round((Number(declared) * pct) / 100)) : 0;
  const save = useCallback(async () => {
    setBusy(true);
    try { await api.insurance(p.id, Number(declared) || 0, insured); toast("Хадгаллаа"); onSaved(); }
    catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  }, [p.id, declared, insured, onSaved]);
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Icon name="shield-checkmark" color={C.brand} />
        <H>Барааны үнэ, даатгал</H>
      </View>
      {locked ? (
        <T mut>Мэдүүлсэн үнэ: {money(p.declared_value)}{p.insured ? ` · Даатгалтай (${money(p.insurance_fee)})` : " · Даатгалгүй"}</T>
      ) : (
        <>
          <Field label="Барааны үнэ (₮)" hint="Гааль, гомдлын үед ашиглана">
            <Input value={declared} onChangeText={(v) => setDeclared(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="0" />
          </Field>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Switch value={insured} onValueChange={setInsured} trackColor={{ true: C.brand }} />
            <T style={{ flex: 1 }}>Даатгуулах ({pct}%, доод {money(min)})</T>
            {fee > 0 && <T bold>{money(fee)}</T>}
          </View>
          <T mut size={12}>Даатгалтай ачаа алга болж, эвдэрвэл мэдүүлсэн үнээр нөхөн төлнө. Даатгалгүй бол тээврийн төлбөрийн хэмжээнд.</T>
          <Button small variant="outline" title="Хадгалах" onPress={save} loading={busy} />
        </>
      )}
    </Card>
  );
}
