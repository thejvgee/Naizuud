import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, errMsg } from "../lib/api";
import { CLAIM_STATUS, CLAIM_TYPE } from "../lib/labels";
import { dt, money } from "../lib/format";
import { useStore } from "../lib/store";
import type { Claim, ClaimType } from "../lib/types";
import { Badge, Button, C, Card, Empty, Field, H, Input, Screen, Select, T, toast } from "../components/ui";

export default function Claims() {
  const { parcels } = useStore();
  const [list, setList] = useState<Claim[] | null>(null);
  const [type, setType] = useState<ClaimType>("damaged");
  const [pid, setPid] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api.claims().then(setList).catch(() => setList([])); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const all = parcels ?? [];
  const code = (id: string | null) => all.find((p) => p.id === id)?.track_code;

  const submit = async () => {
    if (desc.trim().length < 10) return toast("Асуудлаа дэлгэрэнгүй бичнэ үү");
    setBusy(true);
    try {
      await api.createClaim({ parcel_id: pid || null, type, description: desc.trim() });
      toast("Гомдол илгээлээ. Бид удахгүй хариу өгнө.");
      setDesc(""); setPid(""); load();
    } catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };

  return (
    <Screen>
      <Card>
        <H>Гомдол, санал гаргах</H>
        <Field label="Төрөл">
          <Select value={type} title="Төрөл" options={Object.entries(CLAIM_TYPE).map(([k, v]) => ({ value: k, label: v }))} onChange={(v) => setType(v as ClaimType)} />
        </Field>
        <Field label="Ачаа">
          <Select value={pid} title="Ачаа" options={[{ value: "", label: "— Ерөнхий —" }, ...all.map((p) => ({ value: p.id, label: p.track_code }))]} onChange={setPid} />
        </Field>
        <Field label="Дэлгэрэнгүй"><Input multiline value={desc} onChangeText={setDesc} placeholder="Юу болсон, хэзээ анзаарсан" /></Field>
        <Button title="Илгээх" onPress={submit} loading={busy} />
      </Card>
      <H>Миний гомдлууд</H>
      {!list?.length ? <Empty icon="chatbubbles-outline" text="Гомдол алга." /> : list.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Badge tone={c.status === "resolved" ? "green" : c.status === "rejected" ? "gray" : "orange"}>{CLAIM_STATUS[c.status]}</Badge>
            <T bold>{CLAIM_TYPE[c.type]}</T>
            {code(c.parcel_id) ? <T mono mut size={12}>{code(c.parcel_id)}</T> : null}
            <T mut size={12} style={{ marginLeft: "auto" }}>{dt(c.created_at)}</T>
          </View>
          <T>{c.description}</T>
          {c.resolution ? <View style={{ backgroundColor: "#f1f4f9", borderRadius: 10, padding: 10 }}><T><T bold>Хариу: </T>{c.resolution}</T></View> : null}
          {c.compensated_at ? <T color={C.green}>{money(c.compensation)} түрийвчинд орсон</T> : null}
        </Card>
      ))}
    </Screen>
  );
}
