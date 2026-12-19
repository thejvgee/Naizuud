import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { WEB_URL } from "../lib/config";
import { money } from "../lib/format";
import { useStore } from "../lib/store";
import { Button, C, Card, H, Icon, Screen, T, toast } from "../components/ui";

export default function Invite() {
  const { me, terms } = useStore();
  const code = me?.customer_code ?? "";
  const link = WEB_URL ? `${WEB_URL}/?ref=${code}` : "";
  const text = `Найзууд Карго-оор Хятад, Япон, Америкаас ачаагаа хялбар захиалаарай. Бүртгүүлэхдээ миний ${code} кодыг оруулаарай${link ? `: ${link}` : "."}`;
  return (
    <Screen>
      <Card tone="accent" style={{ alignItems: "center" }}>
        <Icon name="gift" size={40} color={C.accent} />
        <H>Найзаа урь</H>
        <T mut center>Таны кодоор бүртгүүлсэн найз анх төлбөр төлөхөд танд {money(terms?.referral_bonus ?? 0)} урамшуулал түрийвчинд орно.</T>
        <T mono bold size={28} color={C.accent} selectable>{code}</T>
        <T mut center size={12}>Найз тань апп-д нэвтрэхдээ «Урилгын код байгаа юу?» дээр дарж энэ кодыг оруулна.</T>
      </Card>
      <Button icon="share-social-outline" title="Хуваалцах" onPress={() => Share.share({ message: text })} />
      <Button variant="outline" icon="copy-outline" title="Код хуулах" onPress={() => Clipboard.setStringAsync(code).then(() => toast("Хуулсан"))} />
    </Screen>
  );
}
