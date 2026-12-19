import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api } from "../../lib/api";
import { dt } from "../../lib/format";
import { useStore } from "../../lib/store";
import type { InboxItem } from "../../lib/types";
import { Button, C, Card, Empty, H, Icon, Loading, Screen, T, toast } from "../../components/ui";

export default function Inbox() {
  const { setUnread, push, enablePush } = useStore();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.inbox();
      setItems(r.items);
      setUnread(r.unread);
    } catch { setItems((x) => x ?? []); }
  }, [setUnread]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const readAll = async () => {
    await api.inboxRead({ all: true }).catch(() => {});
    load();
  };
  const open = async (i: InboxItem) => {
    if (!i.read_at) {
      api.inboxRead({ ids: [i.id] }).then(load).catch(() => {});
    }
    const pid = i.data?.parcel_id;
    if (typeof pid === "string") router.push({ pathname: "/parcel/[id]", params: { id: pid } });
    else if (i.data?.type === "delivery") router.push("/delivery");
    else if (i.data?.type === "claim") router.push("/claims");
    else if (i.data?.type === "payment") router.push("/wallet");
  };
  const turnOn = async () => {
    await enablePush();
  };

  if (items === null) return <Loading />;
  const unread = items.filter((i) => !i.read_at).length;

  return (
    <Screen onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} refreshing={refreshing}>
      {push.state !== "on" && (
        <Card tone="brand">
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Icon name="notifications" color={C.accent} />
            <T bold>Утсандаа мэдэгдэл авах</T>
          </View>
          {push.state === "denied" ? (
            <T mut>Утасны тохиргоонд мэдэгдлийг хориглосон байна. Тохиргоо → Апп → Найзууд Карго → Мэдэгдэл хэсгээс зөвшөөрнө үү.</T>
          ) : push.state === "unsupported" || push.state === "error" ? (
            <T mut>{push.detail || "Push мэдэгдэл энэ хувилбарт идэвхгүй."} Мэдэгдлүүд энэ хэсэгт хэвээр харагдана.</T>
          ) : (
            <>
              <T mut>Ачаа УБ-д ирэх, хүргэлтэд гарах, төлбөр баталгаажихад шууд мэдэгдэнэ.</T>
              <Button small title="Асаах" icon="notifications-outline" onPress={() => turnOn().catch((e) => toast(String(e)))} />
            </>
          )}
        </Card>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <H>Мэдэгдэл</H>
        {unread > 0 && <Button small variant="outline" title="Бүгдийг уншсан" onPress={readAll} />}
      </View>
      {items.length === 0 ? <Empty icon="notifications-off-outline" text="Мэдэгдэл алга. Ачааны төлөв өөрчлөгдөх бүрт энд харагдана." /> : items.map((i) => (
        <Card key={i.id} style={!i.read_at ? { borderColor: "#ffc79e", backgroundColor: "#fffaf5" } : undefined}>
          <Pressable onPress={() => open(i)} style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              {!i.read_at && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent, marginTop: 6 }} />}
              <T bold style={{ flex: 1 }}>{i.title}</T>
              <T mut size={11}>{dt(i.created_at)}</T>
            </View>
            {i.body ? <T mut>{i.body}</T> : null}
          </Pressable>
        </Card>
      ))}
    </Screen>
  );
}
