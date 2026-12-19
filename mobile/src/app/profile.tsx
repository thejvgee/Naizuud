import { useEffect, useState } from "react";
import { router } from "expo-router";
import { api, errMsg } from "../lib/api";
import { useStore } from "../lib/store";
import type { Branch } from "../lib/types";
import { Button, Card, confirm, Field, H, Input, Screen, Select, T, toast } from "../components/ui";

export default function Profile() {
  const { me, setMe, logout } = useStore();
  const [name, setName] = useState(me?.name ?? "");
  const [bid, setBid] = useState(me?.branch_id ?? "");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.branches().then(setBranches).catch(() => {}); }, []);
  if (!me) return null;

  const save = async () => {
    setBusy(true);
    try { setMe(await api.saveProfile({ name: name.trim(), branch_id: bid || null })); toast("Хадгаллаа"); }
    catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const out = async () => {
    if (await confirm("Гарах", "Апп-аас гарах уу?", "Гарах")) { await logout(); router.replace("/login"); }
  };

  return (
    <Screen>
      {me.discount_pct ? <Card tone="accent"><T>Та VIP харилцагч — тээврийн төлбөрөөс <T bold>{me.discount_pct}%</T> хөнгөлөлт автоматаар хасагдана.</T></Card> : null}
      <Card>
        <H>Профайл</H>
        <Field label="Харилцагчийн код"><Input value={me.customer_code ?? ""} editable={false} mono /></Field>
        <Field label="Утас"><Input value={me.phone} editable={false} /></Field>
        <Field label="Нэр"><Input value={name} onChangeText={setName} maxLength={80} placeholder="Таны нэр" /></Field>
        <Field label="Ачаа авах салбар">
          <Select value={bid} title="Салбар" options={[{ value: "", label: "Сонгоогүй" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} onChange={setBid} />
        </Field>
        <Button title="Хадгалах" onPress={save} loading={busy} />
      </Card>
      <Button variant="ghost" icon="log-out-outline" title="Гарах" onPress={out} />
      <T mut size={12} center>Бүртгэлээ устгуулах, утасны дугаараа солиулах бол салбар эсвэл утсаар хандана уу.</T>
    </Screen>
  );
}
