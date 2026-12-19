import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Button, Card, Field, H, Input, Screen, T, toast } from "../components/ui";
import { cleanUrl, ping, setManualApi, WEB_URL } from "../lib/config";
import { useStore } from "../lib/store";

/** Серверийн хаяг тохируулаагүй, эсвэл өөрчлөх үед */
export default function Setup() {
  const { api: src, reconfigure, me } = useStore();
  const [url, setUrl] = useState(src.source === "manual" ? src.url : "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const u = cleanUrl(url);
    if (!u) return toast("Зөв HTTPS хаяг оруулна уу (https://…)");
    setBusy(true);
    const ok = await ping(u);
    setBusy(false);
    if (!ok) return toast("Сервертэй холбогдож чадсангүй. Хаягаа шалгана уу.");
    await setManualApi(u);
    await reconfigure();
    toast("Хадгаллаа");
    router.replace(me ? "/(tabs)" : "/login");
  };
  const reset = async () => {
    await setManualApi(null);
    const s = await reconfigure();
    if (!s.url) return toast("Автомат тохиргоо олдсонгүй");
    toast("Автомат тохиргоо руу буцлаа");
    router.replace(me ? "/(tabs)" : "/login");
  };
  const retry = async () => {
    setBusy(true);
    const s = await reconfigure();
    setBusy(false);
    if (s.url) router.replace("/login");
    else toast("Сервер одоогоор тохируулагдаагүй байна");
  };

  return (
    <Screen>
      <Card>
        <H>Серверийн хаяг</H>
        {src.url ? (
          <T mut>Одоогийн хаяг: <T mono>{src.url}</T> ({src.source === "manual" ? "гараар" : src.source === "build" ? "суулгацад" : "автомат"})</T>
        ) : (
          <T mut>Апп сервертэй холбогдох хаягийг олсонгүй. Компани сервер (API)-ээ асаасны дараа «Дахин шалгах» дарна уу.{WEB_URL ? ` Тохиргоог ${WEB_URL}-аас авдаг.` : ""}</T>
        )}
        {!src.url && <Button title="Дахин шалгах" icon="refresh" onPress={retry} loading={busy} />}
      </Card>
      <Card>
        <Field label="Гараар оруулах (зөвхөн ажилтны заавраар)" hint="Жишээ нь: https://api.naizuud.mn">
          <Input value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" />
        </Field>
        <Button title="Шалгаад хадгалах" onPress={save} loading={busy} />
        {src.source === "manual" && (
          <View><Button title="Автомат тохиргоо руу буцах" variant="ghost" onPress={reset} /></View>
        )}
      </Card>
    </Screen>
  );
}
