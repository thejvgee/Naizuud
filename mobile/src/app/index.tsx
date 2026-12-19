import { Redirect } from "expo-router";
import { useStore } from "../lib/store";

export default function Index() {
  const { api, me } = useStore();
  if (!api.url) return <Redirect href="/setup" />;
  if (!me) return <Redirect href="/login" />;
  return <Redirect href="/(tabs)" />;
}
