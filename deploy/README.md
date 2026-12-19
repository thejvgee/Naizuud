# Байршуулах заавар (production)

```
Харилцагч / ажилтан ──HTTPS──► Cloudflare Worker (вэб: web/out)  ── 10 мин тутам /health/db ──┐
Утасны апп (APK)    ──HTTPS──► Go API (Render үнэгүй багц эсвэл VPS) ◄─────────────────────────┘
                                   └──► Supabase Postgres
```

## 1. Supabase (нэг удаа)
SQL Editor → дараалуулж **Run**:
`supabase/migrations/0001_init.sql` → `0002_otp_limits.sql` → `0003_operations.sql` → `0004_complete.sql` → `supabase/seed.sql`

Migration бүр давтаж ажиллуулсан ч алдаа гаргахгүй (idempotent).

Холболтын мөр: Supabase → **Connect** → **Session pooler** (5432 порт, IPv4). Direct connection нь IPv6 тул Render-ээс холбогдохгүй.

## 2a. API → Render (үнэгүй)
1. https://dashboard.render.com → **New** → **Blueprint** → `thejvgee/Naizuud` (репо дахь `render.yaml`-ийг уншина).
2. Render асуух утгуудыг **өөрөө** бөглөнө (чатад бүү бичээрэй):
   - `DATABASE_URL`: Supabase Session pooler мөр
   - `CORS_ORIGINS`: вэбийн хаяг, жишээ нь `https://naizuud.<таны-нэр>.workers.dev`
   - `SITE_URL`: мөн вэбийн хаяг
   - `PUBLIC_URL`: Render-ийн өгсөн хаяг, жишээ нь `https://naizuud-api.onrender.com`
   - `BOOTSTRAP_ADMIN_PASSWORD`: хоосон орхивол анхны нууц үг `admin`
   - `VAPID_*`: хөтчийн push хэрэгтэй бол `go run ./cmd/server -gen-vapid`-ээр үүсгэнэ
   - `ALERT_WEBHOOK_URL`: алдааны мэдэгдэл авах Discord/Slack webhook (заавал биш)
3. `JWT_SECRET` автоматаар үүснэ. Шалгах: `https://naizuud-api.onrender.com/health` → `{"status":"ok"}`

Үнэгүй багц 15 минут хүсэлтгүй бол унтдаг. Доорх Worker 10 минут тутам сэрээдэг тул бараг унтахгүй (сард ~744 цаг, үнэгүй хязгаар 750 цаг). Тогтвортой ажиллуулах бол Render **Starter** ($7/сар) эсвэл VPS.

## 2b. API → VPS (iTools, Datacom г.м.)
```bash
curl -fsSL https://get.docker.com | sh
git clone https://github.com/thejvgee/Naizuud.git && cd Naizuud/deploy
cp .env.example .env && nano .env       # DATABASE_URL, JWT_SECRET, CORS_ORIGINS, PUBLIC_URL, TUNNEL_TOKEN
docker compose up -d --build            # api + cloudflared + өдөр тутмын нөөц (deploy/backups)
```
Cloudflare → Zero Trust → Networks → Tunnels → Create → Public Hostname `api.<домэйн>` → Service `HTTP api:8080`.

## 3. Веб → Cloudflare Workers
Одоо ажиллаж байгаа Worker build (`npm ci && npm run build`, `npx wrangler deploy`) хэвээр. Worker → **Settings**:

| Нэр | Утга | Хаана |
|---|---|---|
| `NEXT_PUBLIC_API_MODE` | `http` | **Build** → Variables (бодит өгөгдөлд шилжүүлнэ) |
| `NEXT_PUBLIC_API_URL` | `https://naizuud-api.onrender.com` | **Build** → Variables |
| `API_URL` | мөн адил | **Variables and Secrets** (10 минутын сэрүүлэг) |
| `ALERT_WEBHOOK_URL` | webhook | **Variables and Secrets**, заавал биш |

Build variable өөрчилсний дараа **Retry build** эсвэл шинэ push хийнэ.

## 4. Эхний нэвтрэлт
`https://<вэб>/admin/login` → нэвтрэх нэр **admin**, нууц үг **admin** (эсвэл `BOOTSTRAP_ADMIN_PASSWORD`).
Шууд шинэ нууц үг тавиулна (bcrypt хэш нь Supabase `profiles.password_hash`-д). Дараа нь «Миний бүртгэл» → **2FA тохируулах**.
Ажилтан нэмэхдээ «Ажилтан» → нэвтрэх нэр + түр нууц үг өгнө; анх нэвтрэхдээ өөрөө солино.

SMS үйлчилгээ тохируулаагүй (`SMS_PROVIDER=console`) бол харилцагчийн OTP код API-ийн лог (Render → Logs)-д хэвлэгдэнэ.

## 5. Нөөцлөлт, хяналт
- **GitHub Actions → DB backup**: Settings → Secrets → `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE` тавибал өдөр бүр шифрлэсэн нөөц 14 хоног хадгална.
- **CI**: push бүрт migration (2 удаа), Go тест, API асаалт, веб build шалгана.
- **Хяналт**: Worker 10 минут тутам `/health/db` шалгаж, унавал `ALERT_WEBHOOK_URL` руу мэдэгдэнэ. API өөрөө 500 алдаа, кассын зөрүүг мөн илгээнэ. Нэмэлтээр https://uptimerobot.com (үнэгүй) дээр `/health/db` монитор нэмж болно.

## 6. Production-оос өмнө шалгах
- [ ] admin нууц үг сольж, 2FA асаасан
- [ ] `CORS_ORIGINS` зөвхөн өөрийн домэйн
- [ ] SMS үйлчилгээ үзүүлэгч (`SMS_PROVIDER=http`, `SMS_URL`…)
- [ ] QPay гэрээ, `QPAY_*`; `PUBLIC_URL` интернэтээс нээгддэг (callback)
- [ ] И-баримт: PosAPI суулгаж `EBARIMT_*`
- [ ] Нөөцлөлтийн secret тавьсан, нэг удаа сэргээж туршсан
- [ ] «Ерөнхий тохиргоо» → Үйлчилгээний нөхцөл, нууцлалын бодлогыг хуульчаар хянуулсан
