import { useEffect, useState } from "react";
import { Stack, useLocalSearchParams } from "expo-router";
import { api } from "../../lib/api";
import { DEFAULT_LEGAL } from "../../lib/legal";
import type { Legal } from "../../lib/types";
import { Card, Loading, Screen, T } from "../../components/ui";

export default function LegalScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const k: keyof Legal = kind === "privacy" ? "privacy" : "terms";
  const [l, setL] = useState<Legal | null>(null);
  useEffect(() => { api.legal().then(setL).catch(() => setL({ terms: "", privacy: "" })); }, []);
  return (
    <>
      <Stack.Screen options={{ title: k === "privacy" ? "Нууцлалын бодлого" : "Үйлчилгээний нөхцөл" }} />
      {!l ? <Loading /> : (
        <Screen>
          <Card><T style={{ lineHeight: 22 }} selectable>{l[k]?.trim() || DEFAULT_LEGAL[k]}</T></Card>
        </Screen>
      )}
    </>
  );
}
