import type { OpsSettings } from "../lib/types";
import { C, Card, T } from "./ui";

export function Prohibited({ terms }: { terms: OpsSettings | null }) {
  const items = (terms?.prohibited_items ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (!items.length) return null;
  return (
    <Card tone="red">
      <T bold color={C.red}>Тээвэрлэхийг хориглосон бараа</T>
      {items.map((i) => <T key={i}>• {i}</T>)}
      <T mut size={12}>Хориотой бараа илэрвэл буцаах, хураалгах бөгөөд төлбөр буцаагдахгүй.</T>
    </Card>
  );
}
