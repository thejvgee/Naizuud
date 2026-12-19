// Утасны апп эхлэхдээ API-ийн хаягийг вэб сайтын /app-config.json-оос уншина.
// Ингэснээр API-ийн хаяг солигдоход апп-ыг дахин build хийх шаардлагагүй.
import { writeFileSync } from "node:fs";

const mode = process.env.NEXT_PUBLIC_API_MODE;
const url = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
const apiUrl = mode === "http" && url.startsWith("https://") ? url : "";
writeFileSync(new URL("../public/app-config.json", import.meta.url), JSON.stringify({ api_url: apiUrl }) + "\n");
console.log(apiUrl ? `app-config.json: ${apiUrl}` : "app-config.json: API тохируулаагүй (апп серверийн хаяг олохгүй)");
