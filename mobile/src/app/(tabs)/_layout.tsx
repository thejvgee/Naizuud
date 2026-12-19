import type { ColorValue } from "react-native";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useStore } from "../../lib/store";
import { C, Icon, type IconName } from "../../components/ui";

const tab = (title: string, icon: IconName, iconOn: IconName) => ({
  title,
  tabBarIcon: ({ focused, color }: { focused: boolean; color: ColorValue }) => <Icon name={focused ? iconOn : icon} size={23} color={typeof color === "string" ? color : C.brand} />,
});

export default function TabsLayout() {
  const { me, unread, api } = useStore();
  if (!api.url) return <Redirect href="/setup" />;
  if (!me) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.brand },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "800" },
        tabBarActiveTintColor: C.brand,
        tabBarInactiveTintColor: C.gray,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarStyle: { height: 64, paddingTop: 6, paddingBottom: 8 },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ ...tab("Миний ачаа", "cube-outline", "cube"), headerShown: false }} />
      <Tabs.Screen name="register" options={tab("Трак бүртгэх", "add-circle-outline", "add-circle")} />
      <Tabs.Screen name="pickup" options={tab("Авах QR", "qr-code-outline", "qr-code")} />
      <Tabs.Screen name="inbox" options={{ ...tab("Мэдэгдэл", "notifications-outline", "notifications"), tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined, tabBarBadgeStyle: { backgroundColor: C.accent } }} />
      <Tabs.Screen name="more" options={tab("Бусад", "menu-outline", "menu")} />
    </Tabs>
  );
}
