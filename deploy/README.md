# Байршуулах заавар (production)

```
Харилцагч / ажилтан ──HTTPS──► Cloudflare Worker (вэб: web/out)  ── 10 мин тутам /health/db ──┐
Утасны апп (APK)    ──HTTPS──► Go API (Render үнэгүй багц эсвэл VPS) ◄─────────────────────────┘
                                   └──► Supabase Postgres
```

## 1. Supabase (нэг удаа)
SQL Editor → дараалуулж **Run**:
`supabase/migrations/0001_init.sql` → `0002_otp_limits.sql` → `0003_operations.sql` → `0004_complete.sql` → `supabase/seed.sql`

Зөвхөн хоосон өгөгдлийн сан дээр **нэг удаа** ажиллуулна (`0001` дахин ажиллуулбал `type already exists` алдаа гарна).

Холболтын мөр: Supabase → **Connect** → **Session pooler** (5432 порт, IPv4). Direct connection нь IPv6 тул Render-ээс холбогдохгүй.

## 2a. API → Render (үнэгүй)
1. https://dashboard.render.com → **New** → **Blueprint** → `thejvgee/Naizuud` (репо дахь `render.yaml`-ийг уншина).
2. Render хоёрхон утга асууна, **өөрөө** бөглөнө (чатад бүү бичээрэй):
   - `DATABASE_URL`: Supabase → **Connect** → **Session pooler** URI, `[YOUR-PASSWORD]`-ийн оронд DB нууц үг
     (мартсан бол Supabase → Project Settings → Database → **Reset database password**)
   - `SITE_URL`: вэбийн хаяг, жишээ нь `https://naizuud.<таны-нэр>.workers.dev`
3. Бусад нь автомат: `JWT_SECRET` үүснэ, `PUBLIC_URL` = Render-ийн хаяг, `CORS_ORIGINS` = `SITE_URL`, хөтчийн push түлхүүр DB-д нэг удаа үүснэ.
   Бүс нь **Frankfurt** — Supabase (Ирланд)-тай ойр тул асуулга бүр хурдан.
4. Шалгах: `https://naizuud-api.onrender.com/health` → `{"status":"ok"}`, `/health/db` → `{"conns":…}`
5. Нэмэлт утгууд (Render → Environment): `BOOTSTRAP_ADMIN_PASSWORD` (хоосон бол анхны нууц үг `admin`), `ALERT_WEBHOOK_URL`, `SMS_*`, `QPAY_*`, `EBARIMT_*`, `EXPO_ACCESS_TOKEN`.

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
Одоо ажиллаж байгаа Worker build (`npm ci && npm run build`, `npx wrangler deploy`) хэвээр.
API-ийн хаяг тодорхой болмогц репод хоёр газар бичээд push хийнэ (хаяг нь нууц биш):
- `web/.env.production`: `NEXT_PUBLIC_API_MODE=http` ба `NEXT_PUBLIC_API_URL=https://naizuud-api.onrender.com`
  → вэб бодит өгөгдөлд шилжиж, `app-config.json`-оор утасны апп хаягаа автоматаар олно.
- `wrangler.jsonc` → `"vars": { "API_URL": "https://naizuud-api.onrender.com" }` → 10 минутын сэрүүлэг.

Эсвэл Cloudflare-ийн самбараас: `NEXT_PUBLIC_*` → Worker → Settings → **Build** → Variables; `API_URL` → **Variables and Secrets**
(`keep_vars: true` тул deploy бүрт устахгүй). Өөрчилсний дараа **Retry build**.

## 3b. Утасны push мэдэгдэл (Firebase, үнэгүй)
1. https://console.firebase.google.com → **Add project** (Analytics хэрэггүй).
2. **Add app → Android** → package name `mn.naizuud.cargo` → **Register** → `google-services.json` татна.
   GitHub → репо → Settings → Secrets and variables → Actions → **New repository secret** → нэр `GOOGLE_SERVICES_JSON`, утга нь файлын бүх агуулга.
   Дараа нь Actions → **Android APK** → Run workflow → шинэ APK суулгана.
3. Firebase → ⚙ Project settings → **Service accounts** → **Generate new private key** → JSON файл.
   Render → naizuud-api → Environment → `FCM_SERVICE_ACCOUNT` = файлын бүх агуулга (нууц — чатад бүү бичээрэй).
4. Админ → «Мэдэгдэл» хэсгээс хүссэн мэдэгдлээ бүх харилцагч / салбар / чиглэл / нэг хүн рүү илгээнэ.
   Ачааны төлөв солигдоход автомат мэдэгдэл явна (Чиглэл → төлөв бүрийн «мэдэгдэл»).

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
