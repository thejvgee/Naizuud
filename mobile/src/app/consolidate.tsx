import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, errMsg } from "../lib/api";
import { CONSOLIDATION_STATUS } from "../lib/labels";
import { dt, money } from "../lib/format";
import { statusOf, useStore } from "../lib/store";
import type { Consolidation } from "../lib/types";
import { Badge, Button, C, Card, Check, Empty, Field, H, Input, Screen, T, toast } from "../components/ui";

export default function Consolidate() {
  const { routes, parcels, terms, reload } = useStore();
  const [list, setList] = useState<Consolidation[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api.consolidations().then(setList).catch(() => setList([])); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const all = parcels ?? [];
  const busyIds = new Set((list ?? []).filter((c) => c.status === "requested").flatMap((c) => c.parcel_ids));
  const eligible = all.filter((p) => {
    const s = statusOf(routes, p).s;
    return !p.paid && !p.merged_into && !p.shipment_id && !s?.is_arrived && !s?.is_final && !busyIds.has(p.id);
  });
  const chosen = eligible.filter((p) => sel.has(p.id));
  const sameRoute = new Set(chosen.map((p) => p.route_id)).size <= 1;
  const code = (id: string) => all.find((p) => p.id === id)?.track_code ?? id.slice(0, 8);
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    setBusy(true);
    try {
      await api.requestConsolidation([...sel], note);
      toast("Нэгтгэх хүсэлт илгээлээ");
      setSel(new Set()); setNote(""); load(); reload().catch(() => {});
    } catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const cancel = async (id: string) => { try { await api.cancelConsolidation(id); load(); } catch (e) { toast(errMsg(e)); } };

  return (
    <Screen>
      <Card>
        <H>Ачаа нэгтгэх</H>
        <T mut>Нэг чиглэлийн олон жижиг ачааг агуулахад нэг хайрцагт хийж нэг ачаа болгоно. Жижиг ачаа бүрийн доод төлбөр төлөхгүй тул хямд. Үйлчилгээний төлбөр {money(terms?.consolidation_fee ?? 0)}. Агуулахаас ачигдахаас өмнө хүсэлт өгнө.</T>
        {eligible.length < 2 ? <T mut>Нэгтгэх боломжтой (агуулахаас гараагүй) 2-оос дээш ачаа алга.</T> : (
          <>
            {eligible.map((p) => {
              const { r, s } = statusOf(routes, p);
              return (
                <Check key={p.id} checked={sel.has(p.id)} onToggle={() => toggle(p.id)}>
                  <T mono>{p.track_code}</T>
                  <T mut size={12}>{r?.name} · {s?.name}</T>
                </Check>
              );
            })}
            {!sameRoute && <T color={C.red}>Зөвхөн нэг чиглэлийн ачааг нэгтгэнэ.</T>}
            <Field label="Тэмдэглэл"><Input value={note} onChangeText={setNote} placeholder="Жишээ: хайрцгийг нь хаяж болно" /></Field>
            <Button variant="accent" title={`${chosen.length} ачаа нэгтгэх`} onPress={submit} loading={busy} disabled={chosen.length < 2 || !sameRoute} />
          </>
        )}
      </Card>
      <H>Миний хүсэлтүүд</H>
      {!list?.length ? <Empty icon="albums-outline" text="Хүсэлт алга." /> : list.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Badge tone={c.status === "done" ? "green" : c.status === "cancelled" ? "gray" : "orange"}>{CONSOLIDATION_STATUS[c.status]}</Badge>
            <T mut size={12}>{dt(c.created_at)}</T>
          </View>
          <T mono size={12}>{c.parcel_ids.map(code).join(", ")}</T>
          {c.status === "done" && c.result_parcel_id ? <T>Шинэ ачаа: <T bold mono>{code(c.result_parcel_id)}</T></T> : null}
          {c.admin_note ? <T mut>{c.admin_note}</T> : null}
          {c.status === "requested" && <Button small variant="ghost" title="Цуцлах" onPress={() => cancel(c.id)} />}
        </Card>
      ))}
    </Screen>
  );
}
