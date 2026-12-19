import { useState } from "react";
import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import { api, errMsg } from "../lib/api";
import { useStore } from "../lib/store";
import { Button, C, Card, H, Icon, Screen, T, toast } from "../components/ui";

export default function Messenger() {
  const { me } = useStore();
  const [r, setR] = useState<{ code: string; page: string; enabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const get = async () => {
    setBusy(true);
    try { setR(await api.messengerCode()); } catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const unlink = async () => { try { await api.messengerUnlink(); toast("Салгалаа"); } catch (e) { toast(errMsg(e)); } };
  const mme = r?.page ? r.page.replace(/\/$/, "").replace(/^https?:\/\/(www\.|m\.)?facebook\.com/, "https://m.me") : "";

  return (
    <Screen>
      <Card>
        <Icon name="logo-facebook" color={C.brand} size={32} />
        <H>Messenger-ээр мэдэгдэл авах</H>
        <T mut>Манай Facebook хуудсанд бичиж ачаагаа шалгах, «ачаа», «хаяг», «үнэ» гэж асуух, төлөвийн мэдэгдэл авах боломжтой.</T>
        {me?.messenger_linked ? <T color={C.green}>Таны Messenger холбогдсон байна.</T> : null}
        {r ? (
          r.enabled ? (
            <Card tone="brand">
              <T>Хуудас руу дараах мессежийг 15 минутын дотор илгээнэ үү:</T>
              <T mono bold size={22} selectable>холбох {r.code}</T>
              <Button small variant="outline" icon="copy-outline" title="Хуулах" onPress={() => Clipboard.setStringAsync(`холбох ${r.code}`).then(() => toast("Хуулсан"))} />
              {mme ? <Button small icon="paper-plane-outline" title="Messenger нээх" onPress={() => Linking.openURL(mme)} /> : null}
            </Card>
          ) : <T mut>Messenger бот одоогоор тохируулаагүй байна.</T>
        ) : <Button title="Холбох код авах" onPress={get} loading={busy} />}
        {me?.messenger_linked ? <Button small variant="ghost" title="Messenger салгах" onPress={unlink} /> : null}
      </Card>
    </Screen>
  );
}
