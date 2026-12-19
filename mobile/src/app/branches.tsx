import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { api } from "../lib/api";
import type { Branch } from "../lib/types";
import { Button, Card, Empty, H, Loading, Screen, T } from "../components/ui";

export default function Branches() {
  const [list, setList] = useState<Branch[] | null>(null);
  useEffect(() => { api.branches().then(setList).catch(() => setList([])); }, []);
  if (!list) return <Loading />;
  return (
    <Screen>
      {list.length === 0 ? <Empty icon="storefront-outline" text="Салбар алга." /> : list.map((b) => (
        <Card key={b.id}>
          <H>{b.name}</H>
          {b.address ? <T selectable>{b.address}</T> : null}
          {b.hours ? <T mut>Цагийн хуваарь: {b.hours}</T> : null}
          {b.phone ? <Button small variant="outline" icon="call-outline" title={b.phone} onPress={() => Linking.openURL("tel:" + b.phone.replace(/[^\d+]/g, ""))} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
