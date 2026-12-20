// Найзууд Карго — Cloudflare Worker.
// 1) Вэбийн статик файлуудыг (web/out) үйлчилнэ — ихэнх хүсэлт энэ скриптийг дуудахгүйгээр шууд файл буцаана.
// 2) 10 минут тутам API-г (Render үнэгүй багц 15 минут идэвхгүй бол унтдаг) сэрүүн байлгаж,
//    өгөгдлийн сантай холбогдож буйг шалгана. Алдаа гарвал ALERT_WEBHOOK_URL руу мэдэгдэнэ.
const SUPABASE_CRON = "17 3 * * *";

async function pingSupabase(env) {
  const base = (env.SUPABASE_URL || "").replace(/\/$/, "");
  if (!base || !env.SUPABASE_KEY) return;
  let detail = "";
  for (let i = 0; i < 3; i++) {
    try {
      // RLS тул хоосон [] буцаана — зөвхөн идэвхжүүлэх зорилготой.
      const r = await fetch(base + "/rest/v1/routes?select=id&limit=1", {
        headers: { apikey: env.SUPABASE_KEY, "User-Agent": "naizuud-keepalive" }, signal: AbortSignal.timeout(30000),
      });
      if (r.ok) return;
      detail = String(r.status);
    } catch (e) {
      detail = String(e);
    }
  }
  if (env.ALERT_WEBHOOK_URL) {
    const text = `Найзууд Карго: Supabase хариу өгөхгүй байна (${detail})`;
    await fetch(env.ALERT_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, content: text }) }).catch(() => {});
  }
}

export default {
  async fetch(request, env) {
    // Next.js-ийн route group хавтас "(site)", "(panel)" нэртэй. Зарим хөтөч/прокси хаалтыг %28 %29 болгож илгээхэд
    // статик файлын сервер 307-оор буцааж, хөтөч давталтад орно. Замыг задлаад шууд файлыг нь өгнө.
    const url = new URL(request.url);
    if (/%2[89]/i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/%28/gi, "(").replace(/%29/gi, ")");
      return env.ASSETS.fetch(new Request(url.toString(), request));
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    // Өдөрт нэг удаа Supabase-ийг шууд сэрээнэ (Render унтарсан ч үнэгүй төсөл 7 хоногийн идэвхгүйгээр зогсохгүй).
    if (event.cron === SUPABASE_CRON) {
      ctx.waitUntil(pingSupabase(env));
      return;
    }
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
