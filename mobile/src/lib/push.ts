// Утасны push мэдэгдэл. Firebase (google-services.json)-тэй build бол FCM токеныг серверт өгч,
// сервер FCM HTTP v1-ээр шууд илгээнэ (Expo бүртгэл хэрэггүй). EAS projectId байвал Expo push ашиглана.
// Аль нь ч байхгүй бол апп доторх «Мэдэгдэл» хайрцаг хэвээр ажиллана.
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export type PushState = "on" | "denied" | "unsupported" | "error";

export async function registerPush(ask: boolean): Promise<{ state: PushState; detail?: string }> {
  try {
    if (!Device.isDevice) return { state: "unsupported", detail: "Эмулятор дээр push ажиллахгүй" };
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Ачааны мэдэгдэл",
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: "#ff7a1a",
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return { state: "denied" };
    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (projectId) {
      const t = await Notifications.getExpoPushTokenAsync({ projectId });
      await api.pushToken(t.data, "expo");
      return { state: "on" };
    }
    if (Platform.OS !== "android") return { state: "unsupported", detail: "Энэ хувилбарт push үйлчилгээ холбогдоогүй байна." };
    let dev: string;
    try {
      dev = String((await Notifications.getDevicePushTokenAsync()).data);
    } catch {
      return { state: "unsupported", detail: "Энэ хувилбарт push үйлчилгээ (Firebase) холбогдоогүй байна. Мэдэгдэл апп дотор ирнэ." };
    }
    await api.pushToken(dev, "fcm");
    return { state: "on" };
  } catch (e) {
    return { state: "error", detail: e instanceof Error ? e.message : String(e) };
  }
}

export function onNotificationTap(fn: (data: Record<string, unknown>) => void) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    fn((r.notification.request.content.data ?? {}) as Record<string, unknown>);
  });
  return () => sub.remove();
}
