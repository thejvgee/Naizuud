import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { api, errMsg } from "../../lib/api";
import { normCode } from "../../lib/format";
import { useStore } from "../../lib/store";
import { Prohibited } from "../../components/Prohibited";
import { Button, Card, Field, H, Input, Screen, Select, T, toast } from "../../components/ui";

export default function Register() {
  const { routes, terms, reload } = useStore();
  const params = useLocalSearchParams<{ code?: string }>();
  const [codes, setCodes] = useState("");
  const [rid, setRid] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const route = rid || routes[0]?.id || "";

  useEffect(() => { if (params.code) setCodes(params.code); }, [params.code]);

  const submit = async () => {
    const list = [...new Set(codes.split(/[\s,;]+/).map(normCode).filter(Boolean))];
    if (!list.length) return toast("Трак код оруулна уу");
    if (!route) return toast("Чиглэл сонгоно уу");
    setBusy(true);
    let ok = 0;
    const errs: string[] = [];
    for (const c of list) {
      try { await api.register({ track_code: c, route_id: route, note: note.trim() }); ok++; }
      catch (e) { errs.push(`${c}: ${errMsg(e)}`); }
    }
    setBusy(false);
    if (ok) toast(`${ok} трак бүртгэгдлээ`);
    if (errs.length) { toast(errs.join("\n")); return; }
    setCodes(""); setNote("");
    reload().catch(() => {});
    router.navigate("/(tabs)");
  };

  return (
    <Screen>
      <Card>
        <H>Трак код бүртгэх</H>
        <T mut>Худалдагчаас авсан трак кодоо бүртгүүлбэл ачаа агуулахад ирэнгүүт таны нэр дээр автоматаар орно. Олон кодыг мөр бүрт нэгээр бичиж болно.</T>
        <Field label="Чиглэл">
          <Select value={route} title="Чиглэл" options={routes.map((r) => ({ value: r.id, label: r.name }))} onChange={setRid} />
        </Field>
        <Field label="Трак код(ууд)">
          <Input multiline mono value={codes} onChangeText={setCodes} autoCapitalize="characters" autoCorrect={false}
            placeholder={"YT1234567890\nSF9876543210"} accessibilityLabel="Трак код(ууд)" />
        </Field>
        <Field label="Тэмдэглэл (заавал биш)">
          <Input value={note} onChangeText={setNote} placeholder="Жишээ нь: гутал, 2 ширхэг" maxLength={200} />
        </Field>
        <Button title={busy ? "Бүртгэж байна…" : "Бүртгэх"} icon="add" onPress={submit} loading={busy} disabled={!route} />
        <T mut size={12}>Үнэтэй бараа бол бүртгэсний дараа ачаагаа нээж барааны үнэ, даатгалаа оруулна уу.</T>
      </Card>
      <Prohibited terms={terms} />
    </Screen>
  );
}
