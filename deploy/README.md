# Байршуулах заавар (production)

```
Харилцагч / ажилтан ──HTTPS──► Cloudflare Pages (naizuud.mn)        ← web/out статик файлууд
                     ──HTTPS──► Cloudflare Tunnel (api.naizuud.mn) ──► VPS: Docker [api] ──► Supabase Postgres
```

VPS дээр ямар ч порт гадагш нээхгүй. Гэрийн интернэт / CGNAT-тай байсан ч Tunnel ажиллана.

## 1. Supabase (нэг удаа)
SQL Editor → дараалуулж **Run**:
`supabase/migrations/0001_init.sql` → `0002_otp_limits.sql` → `0003_operations.sql` → `supabase/seed.sql`

Migration бүр давтаж ажиллуулсан ч алдаа гаргахгүй (idempotent).

## 2. API → VPS (iTools, Datacom, Hetzner г.м., 2 vCPU / 2–4GB RAM)
```bash
# Ubuntu 24.04
curl -fsSL https://get.docker.com | sh
git clone https://github.com/thejvgee/Naizuud.git && cd Naizuud/deploy
cp .env.example .env && nano .env       # DATABASE_URL, JWT_SECRET, CORS_ORIGINS, PUBLIC_URL, TUNNEL_TOKEN
docker compose up -d --build
docker compose logs -f api               # "Найзууд Карго API ажиллаж байна"
```

### Cloudflare Tunnel
1. Cloudflare → **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** → *Cloudflared* → нэр `naizuud-api`
2. **Docker** сонголтын командаас `--token` дараах утгыг хуулж `.env`-ийн `TUNNEL_TOKEN`-д бичнэ
3. **Public Hostname** → Subdomain `api`, Domain `naizuud.mn`, Service **HTTP** `api:8080`
4. Шалгах: `https://api.naizuud.mn/health` → `{"status":"ok"}`

### Шинэчлэх
```bash
cd Naizuud && git pull && cd deploy && docker compose up -d --build
```

## 3. Веб → Cloudflare Pages
Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → `thejvgee/Naizuud`

| Тохиргоо | Утга |
|---|---|
| Production branch | `main` |
| Root directory | `web` |
| Build command | `npm ci && npm run build` |
| Build output directory | `out` |
| Environment variables | `NEXT_PUBLIC_API_MODE=http`, `NEXT_PUBLIC_API_URL=https://api.naizuud.mn`, `NODE_VERSION=20` |

`main` руу push хийх бүрт автоматаар дахин байршина. **Custom domains** → `naizuud.mn` нэмнэ.

> `NEXT_PUBLIC_API_URL` нь build хийх үед кодонд ордог тул өөрчилбөл **Retry deployment** хийнэ.

## 4. Эхний нэвтрэлт
`https://naizuud.mn/admin` → `BOOTSTRAP_ADMIN_PHONE` дугаар → **Код авах**.
SMS тохируулаагүй (`SMS_PROVIDER=console`) бол код `docker compose logs api`-д хэвлэгдэнэ.

## 5. Production-оос өмнө шалгах
- [ ] `JWT_SECRET` — 64 тэмдэгт санамсаргүй, хэнд ч өгөөгүй
- [ ] `APP_ENV=production` (туршилтын QPay төлөх товч, route-ууд хаагдана)
- [ ] `CORS_ORIGINS` зөвхөн өөрийн домэйн
- [ ] SMS үйлчилгээ үзүүлэгч тохируулсан (`SMS_PROVIDER=http`)
- [ ] QPay гэрээ, `QPAY_*`; `PUBLIC_URL` интернэтээс нээгддэг (QPay callback)
- [ ] И-баримт: PosAPI суулгаж `EBARIMT_*` (татварын байгууллагаас бүртгэл)
- [ ] Supabase → Database → **Backups** идэвхтэй (Pro багцад өдөр бүр)
- [ ] Supabase DB нууц үг, `.env` файлыг зөвхөн VPS дээр

## Нөөцлөлт (нэмэлт)
Supabase-ийн өөрийн нөөцөөс гадна өдөр бүр гадагш хадгалах бол VPS дээр cron:
```bash
0 3 * * * docker run --rm postgres:16 pg_dump "$DATABASE_URL" | gzip > /backup/naizuud-$(date +\%F).sql.gz
```
