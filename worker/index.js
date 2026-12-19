// Найзууд Карго — Cloudflare Worker.
// 1) Вэбийн статик файлуудыг (web/out) үйлчилнэ — ихэнх хүсэлт энэ скриптийг дуудахгүйгээр шууд файл буцаана.
// 2) 10 минут тутам API-г (Render үнэгүй багц 15 минут идэвхгүй бол унтдаг) сэрүүн байлгаж,
//    өгөгдлийн сантай холбогдож буйг шалгана. Алдаа гарвал ALERT_WEBHOOK_URL руу мэдэгдэнэ.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event, env, ctx) {
    const api = (env.API_URL || "").replace(/\/$/, "");
    if (!api) return;
    ctx.waitUntil((async () => {
      let ok = false, detail = "";
      for (let i = 0; i < 3 && !ok; i++) {
        try {
          const r = await fetch(api + "/health/db", { headers: { "User-Agent": "naizuud-keepalive" }, signal: AbortSignal.timeout(60000) });
          ok = r.ok;
          detail = `${r.status}`;
        } catch (e) {
          detail = String(e);
        }
      }
      if (!ok && env.ALERT_WEBHOOK_URL) {
        const text = `Найзууд Карго API хариу өгөхгүй байна (${api}): ${detail}`;
        await fetch(env.ALERT_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, content: text }) }).catch(() => {});
      }
    })());
  },
};
