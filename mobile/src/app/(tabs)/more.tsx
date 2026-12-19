import { Linking, Pressable, View } from "react-native";
import { router, type Href } from "expo-router";
import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useStore } from "../../lib/store";
import type { Settings } from "../../lib/types";
import { Badge, C, Card, confirm, Icon, Screen, T, type IconName } from "../../components/ui";

type Item = { icon: IconName; label: string; href?: Href; onPress?: () => void; hint?: string };

export default function More() {
  const { me, logout } = useStore();
  const [company, setCompany] = useState<Settings["company"] | null>(null);
  useEffect(() => { api.company().then(setCompany).catch(() => {}); }, []);

  const doLogout = async () => {
    if (await confirm("Гарах", "Апп-аас гарах уу?", "Гарах")) { await logout(); router.replace("/login"); }
  };

  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Ачаа",
      items: [
        { icon: "location-outline", label: "Агуулахын хаяг", href: "/addresses", hint: "Хятад, Япон, Америк" },
        { icon: "calculator-outline", label: "Үнийн тооцоолуур", href: "/calculator" },
        { icon: "car-outline", label: "Хүргэлт", href: "/delivery", hint: "УБ дотор, орон нутаг" },
        { icon: "albums-outline", label: "Ачаа нэгтгэх", href: "/consolidate" },
      ],
    },
    {
      title: "Төлбөр",
      items: [
        { icon: "wallet-outline", label: "Түрийвч, төлбөр, И-баримт", href: "/wallet" },
        { icon: "gift-outline", label: "Найзаа урих", href: "/invite" },
      ],
    },
    {
      title: "Тусламж",
      items: [
        { icon: "chatbubble-ellipses-outline", label: "Гомдол, санал", href: "/claims" },
        { icon: "logo-facebook", label: "Messenger-ээр мэдэгдэл авах", href: "/messenger" },
        { icon: "storefront-outline", label: "Салбарууд", href: "/branches" },
        ...(company?.phone ? [{ icon: "call-outline" as IconName, label: `Залгах: ${company.phone}`, onPress: () => Linking.openURL("tel:" + company.phone.replace(/[^\d+]/g, "")) }] : []),
      ],
    },
    {
      title: "Бүртгэл",
      items: [
        { icon: "person-circle-outline", label: "Профайл", href: "/profile" },
        { icon: "document-text-outline", label: "Үйлчилгээний нөхцөл", href: { pathname: "/legal/[kind]", params: { kind: "terms" } } },
        { icon: "shield-checkmark-outline", label: "Нууцлалын бодлого", href: { pathname: "/legal/[kind]", params: { kind: "privacy" } } },
        { icon: "server-outline", label: "Серверийн тохиргоо", href: "/setup" },
        { icon: "log-out-outline", label: "Гарах", onPress: doLogout },
      ],
    },
  ];

  return (
    <Screen>
      <Card tone="brand" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.brand, alignItems: "center", justifyContent: "center" }}>
          <Icon name="person" color="#fff" size={26} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={16}>{me?.name || "Нэргүй харилцагч"}</T>
          <T mut>{me?.phone}</T>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <T mono bold size={18} color={C.accent}>{me?.customer_code}</T>
          {me?.discount_pct ? <Badge tone="orange">VIP −{me.discount_pct}%</Badge> : null}
        </View>
      </Card>
      {groups.map((g) => (
        <View key={g.title} style={{ gap: 6 }}>
          <T mut bold size={12} style={{ marginLeft: 4 }}>{g.title.toUpperCase()}</T>
          <View style={{ backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: "hidden" }}>
            {g.items.map((it, i) => (
              <Pressable key={it.label} onPress={it.onPress ?? (() => it.href && router.push(it.href))}
                style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }, i > 0 && { borderTopWidth: 1, borderColor: C.line }, pressed && { backgroundColor: "#f6f8fc" }]}>
                <Icon name={it.icon} color={it.label === "Гарах" ? C.red : C.brand} size={22} />
                <View style={{ flex: 1 }}>
                  <T color={it.label === "Гарах" ? C.red : C.ink} size={15}>{it.label}</T>
                  {it.hint ? <T mut size={12}>{it.hint}</T> : null}
                </View>
                {it.href ? <Icon name="chevron-forward" color={C.gray} size={18} /> : null}
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <T mut center size={12}>Найзууд Карго · хувилбар {Constants.expoConfig?.version ?? ""}</T>
    </Screen>
  );
}
