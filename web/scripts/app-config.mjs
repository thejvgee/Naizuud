// Утасны апп эхлэхдээ API-ийн хаягийг вэб сайтын /app-config.json-оос уншина.
// Ингэснээр API-ийн хаяг солигдоход апп-ыг дахин build хийх шаардлагагүй.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Next.js-тэй ижил дараалал: орчны хувьсагч > .env.production.local > .env.production
function fileEnv() {
  const out = {};
  for (const name of [".env.production", ".env.production.local"]) {
    const p = new URL(`../${name}`, import.meta.url);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return out;
}
const env = { ...fileEnv(), ...process.env };

const mode = env.NEXT_PUBLIC_API_MODE;
const url = (env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
const apiUrl = mode === "http" && url.startsWith("https://") ? url : "";
writeFileSync(new URL("../public/app-config.json", import.meta.url), JSON.stringify({ api_url: apiUrl }) + "\n");
console.log(apiUrl ? `app-config.json: ${apiUrl}` : "app-config.json: API тохируулаагүй (апп серверийн хаяг олохгүй)");
