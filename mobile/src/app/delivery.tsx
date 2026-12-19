import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, errMsg } from "../lib/api";
import { DELIVERY_STATUS } from "../lib/labels";
import { dt, money } from "../lib/format";
import { statusOf, useStore } from "../lib/store";
import { PROVINCES, type Delivery } from "../lib/types";
import { Badge, Button, Card, Check, Empty, Field, H, Input, Screen, Segmented, Select, T, toast } from "../components/ui";

export default function DeliveryScreen() {
  const { me, routes, parcels, terms } = useStore();
  const [list, setList] = useState<Delivery[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<"ub" | "province">("ub");
  const [province, setProvince] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api.deliveries().then(setList).catch(() => setList([])); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const all = parcels ?? [];
  const busyIds = new Set((list ?? []).filter((d) => !["delivered", "cancelled"].includes(d.status)).flatMap((d) => d.parcel_ids));
  const eligible = all.filter((p) => statusOf(routes, p).s?.is_arrived && p.paid && !busyIds.has(p.id));
  const code = (id: string) => all.find((p) => p.id === id)?.track_code ?? id.slice(0, 8);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    if (!sel.size) return toast("Хүргүүлэх ачаагаа сонгоно уу");
    if (kind === "province" && !province) return toast("Аймгаа сонгоно уу");
    if (address.trim().length < 10) return toast("Хаягаа дэлгэрэнгүй бичнэ үү");
    setBusy(true);
    try {
      await api.requestDelivery({ parcel_ids: [...sel], address: address.trim(), phone, note, kind, province: kind === "province" ? province : "" });
      toast("Хүргэлтийн хүсэлт илгээлээ");
      setSel(new Set()); setNote(""); load();
    } catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const cancel = async (id: string) => { try { await api.cancelDelivery(id); load(); } catch (e) { toast(errMsg(e)); } };

  return (
    <Screen>
      <Card>
        <H>Хүргүүлэх</H>
        <Segmented value={kind} onChange={setKind} options={[["ub", "Улаанбаатар дотор"], ["province", "Орон нутаг руу"]]} />
        <T mut>
          {kind === "ub"
            ? `УБ-д ирсэн, төлбөр төлөгдсөн ачаа. Хүргэлтийн төлбөр ${money(terms?.delivery_fee ?? 0)}, жолоочид төлнө.`
            : `Аймгийн төв рүү унаа, шуудангаар илгээнэ. Төлбөр ойролцоогоор ${money(terms?.province_fee ?? 0)} (жин, газраас хамаарна), илгээмжийн дугаарыг мэдэгдэнэ.`}
        </T>
        {eligible.length === 0 ? <T mut>Хүргүүлэх боломжтой ачаа алга. (Салбарт ирсэн, төлбөр төлөгдсөн ачаа)</T> : (
          <>
            {eligible.map((p) => <Check key={p.id} checked={sel.has(p.id)} onToggle={() => toggle(p.id)}><T mono>{p.track_code}</T></Check>)}
            {kind === "province" && (
              <Field label="Аймаг">
                <Select value={province} title="Аймаг" options={PROVINCES.map((x) => ({ value: x, label: x }))} onChange={setProvince} />
              </Field>
            )}
            <Field label={kind === "ub" ? "Хаяг" : "Сум, хүлээн авах хаяг / унааны зогсоол"}>
              <Input multiline value={address} onChangeText={setAddress}
                placeholder={kind === "ub" ? "Дүүрэг, хороо, байр, орц, тоот" : "Мөрөн сум, 5-р баг, ... эсвэл автобусны буудлаас авна"} />
            </Field>
            <Field label="Утас"><Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></Field>
            <Field label="Нэмэлт"><Input value={note} onChangeText={setNote} placeholder="Орцны код, цаг" /></Field>
            <Button variant="accent" title="Хүсэлт илгээх" onPress={submit} loading={busy} />
          </>
        )}
      </Card>
      <H>Миний хүргэлтүүд</H>
      {!list?.length ? <Empty icon="car-outline" text="Хүргэлт алга." /> : list.map((d) => (
        <Card key={d.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Badge tone={d.status === "delivered" ? "green" : d.status === "cancelled" ? "gray" : "orange"}>{DELIVERY_STATUS[d.status]}</Badge>
            <T mut size={12}>{dt(d.created_at)}</T>
          </View>
          <T>{d.kind === "province" ? <T bold>{d.province}: </T> : null}{d.address}</T>
          {d.carrier || d.waybill ? <T>Тээвэр: <T bold>{d.carrier}</T>{d.waybill ? <T mono> · {d.waybill}</T> : null}</T> : null}
          <T mono mut size={12}>{d.parcel_ids.map(code).join(", ")}</T>
          {d.driver ? <T>Жолооч: <T bold>{d.driver}</T></T> : null}
          {d.fee ? <T mut>Төлбөр: {money(d.fee)}{d.fee_paid ? " (төлсөн)" : ""}</T> : null}
          {d.status === "requested" && <Button small variant="ghost" title="Цуцлах" onPress={() => cancel(d.id)} />}
        </Card>
      ))}
    </Screen>
  );
}
