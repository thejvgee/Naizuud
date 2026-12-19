import { useEffect } from "react";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StoreProvider, useStore } from "../lib/store";
import { onNotificationTap } from "../lib/push";
import { C } from "../components/ui";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="light" />
        <Nav />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Nav() {
  const { ready } = useStore();
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  useEffect(() => onNotificationTap((d) => {
    if (typeof d.parcel_id === "string") router.push({ pathname: "/parcel/[id]", params: { id: d.parcel_id } });
    else if (d.type === "delivery") router.push("/delivery");
    else if (d.type === "claim") router.push("/claims");
    else if (d.type === "payment") router.push("/wallet");
    else router.push("/inbox");
  }), []);
  if (!ready) return null;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.brand },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "800" },
        contentStyle: { backgroundColor: C.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="setup" options={{ title: "Серверийн тохиргоо" }} />
      <Stack.Screen name="parcel/[id]" options={{ title: "Ачааны дэлгэрэнгүй" }} />
      <Stack.Screen name="pay" options={{ title: "Төлбөр төлөх", presentation: "modal" }} />
      <Stack.Screen name="addresses" options={{ title: "Агуулахын хаяг" }} />
      <Stack.Screen name="calculator" options={{ title: "Үнийн тооцоолуур" }} />
      <Stack.Screen name="delivery" options={{ title: "Хүргэлт" }} />
      <Stack.Screen name="consolidate" options={{ title: "Ачаа нэгтгэх" }} />
      <Stack.Screen name="wallet" options={{ title: "Түрийвч, төлбөр" }} />
      <Stack.Screen name="claims" options={{ title: "Гомдол, санал" }} />
      <Stack.Screen name="profile" options={{ title: "Профайл" }} />
      <Stack.Screen name="messenger" options={{ title: "Messenger" }} />
      <Stack.Screen name="invite" options={{ title: "Найзаа урих" }} />
      <Stack.Screen name="branches" options={{ title: "Салбарууд" }} />
      <Stack.Screen name="legal/[kind]" options={{ title: "" }} />
    </Stack>
  );
}
