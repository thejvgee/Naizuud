import { useEffect, useState } from "react";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";
import QRCode from "qrcode";

/** Текстээс QR код зурах (сүлжээгүй, апп дотор үүсгэнэ) */
export function QR({ value, size = 240 }: { value: string; size?: number }) {
  const [xml, setXml] = useState("");
  useEffect(() => {
    let alive = true;
    if (!value) { setXml(""); return; }
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } })
      .then((x) => { if (alive) setXml(x); })
      .catch(() => { if (alive) setXml(""); });
    return () => { alive = false; };
  }, [value]);
  return (
    <View style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 12, overflow: "hidden" }}>
      {xml ? <SvgXml xml={xml} width={size} height={size} /> : null}
    </View>
  );
}
