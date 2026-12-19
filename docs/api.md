# Найзууд Карго — Go API гэрээ

Web админ (`web/src/lib/api.ts`) болон React Native апп энэ гэрээгээр Go API-г дуудна.
Бүх хариу JSON. Алдаа: `{"error": "мессеж"}` + HTTP код. Нэвтрэлт: `Authorization: Bearer <JWT>`.

Төрлүүд: `web/src/lib/types.ts`. Үнэ бодох дүрэм: `web/src/lib/pricing.ts` (Go талд яг ижлээр хэрэгжүүлнэ).

## Нэвтрэлт (бүх хэрэглэгч)
| Method | Path | Body | Хариу |
|---|---|---|---|
| POST | `/auth/otp` | `{phone}` | 204. 6 оронтой код SMS-ээр, 5 мин хүчинтэй, 1 мин-д 1 удаа |
| POST | `/auth/verify` | `{phone, code}` | `{token, profile}`. Шинэ дугаар бол `customer` үүснэ |
| GET | `/me` | | `Profile` |
| POST | `/auth/staff/login` | `{username, password, totp?}` | Ажилтан/админ. `{token, profile}`; эсвэл `{password_change_required, change_token}`; 2FA асаалттай бол 401 `{totp_required:true}`. 5 буруу оролдлого → 15 мин түгжинэ |
| POST | `/auth/staff/password` | `{change_token \| old_password, new_password}` | Нууц үг солих (≥10 тэмдэгт, үсэг + тоо) → `{token, profile}` |
| POST | `/me/totp/setup` · `/enable {code}` · `/disable {password}` | | Google Authenticator 2FA |

Анхны нэвтрэлт: админ нууц үггүй бол `/admin/login` дээр **admin / admin** (эсвэл `BOOTSTRAP_ADMIN_PASSWORD`) гэж нэвтэрч, шинэ нууц үгээ тавина. Хэш нь Supabase-ийн `profiles.password_hash`-д (bcrypt) хадгалагдана. Ажилтан OTP-оор нэвтэрч чадахгүй.

## Админ (`role` = `admin`, зарим нь `branch_staff`)
Салбарын ажилтан зөвхөн өөрийн `branch_id`-ийн ачааг харж, хүлээн авч, олгоно. Тохиргооны route-ууд зөвхөн `admin`.

| Method | Path | Тайлбар |
|---|---|---|
| GET | `/admin/dashboard` | `DashboardStats` |
| GET | `/admin/parcels?q&route_id&status_id&branch_id&paid=yes\|no&owner=none` | `Parcel[]` |
| GET | `/admin/parcel-by-code/{code}` | `Parcel` эсвэл 404 |
| POST | `/admin/parcels/import` | `{rows: ParcelInput[]}` → `{created, updated, errors[]}`. Трак кодоор upsert, утас өгвөл харилцагч олж/үүсгэнэ |
| PATCH | `/admin/parcels/{id}` | Хэсэгчлэн засна. `status_id` солигдвол `parcel_events` бичиж, `notify=true` бол push илгээнэ. Үнийг серверт дахин бодно |
| POST | `/admin/parcels/bulk-status` | `{ids, status_id}` → `{updated}` |
| DELETE | `/admin/parcels/{id}` | |
| GET | `/admin/parcels/{id}/events` | `ParcelEvent[]` |
| GET/POST | `/admin/routes` | `Route` (төлөвүүдтэйгээ) |
| PUT/DELETE | `/admin/routes/{id}` | Ачаатай чиглэлийг устгахгүй (409) |
| GET/POST | `/admin/branches`, PUT/DELETE `/admin/branches/{id}` | |
| GET | `/admin/profiles?role=customer\|staff&q` | |
| POST/PUT | `/admin/profiles`, `/admin/profiles/{id}` | Харилцагчид `customer_code` (NZ1001…) автоматаар |
| GET | `/admin/orders` | |
| PATCH | `/admin/orders/{id}` | `total_mnt`-г серверт бодно. `status=quoted` болоход харилцагчид push |
| POST | `/admin/orders/{id}/parcel` | `{track_code}` → `Parcel`, захиалга `shipped` |
| GET/POST | `/admin/payments` | Бэлэн/шилжүүлэг гараар бүртгэх; холбогдох ачааг `paid=true` |
| POST | `/admin/payments/qpay-invoice` | `{customer_id, parcel_ids}` → `{invoice_id, qr_text, amount}` |
| GET/POST | `/admin/notifications` | Бөөн push: `target` = all/branch/route/customer |
| GET | `/admin/audit` | Бичих бүх үйлдэл `audit_logs`-д автоматаар (middleware) |
| GET/PUT | `/admin/settings` | `Settings` (+ `ops`: хадгалалт, хүргэлт, урамшуулал) |
| GET/POST | `/admin/shipments`, GET/PUT `/admin/shipments/{id}` | Ачилт. `status_id` солиход доторх олгогдоогүй бүх ачаанд хэрэгжиж, push очно |
| POST | `/admin/shipments/{id}/parcels` | `{codes[], remove}` → `{updated, missing[]}` |
| POST/DELETE | `/admin/shipments/{id}/bills[/{bill}]` | Түншийн нэхэмжлэл (кг, дүн, валют, ханш) |
| GET | `/admin/reports/shipments` | Ачилт бүрийн орлого, зардал, кг зөрүү |
| GET | `/admin/shelf-suggest?customer_id&branch_id` | Тухайн харилцагчийн ачаа байгаа тавиур |
| GET/POST/DELETE | `/admin/parcels/{id}/photos[/{photo}]` | Зураг (JPEG/PNG/WebP, ≤2MB, ≤10) → гарын үсэгтэй 6 цагийн URL |
| POST | `/admin/pickup/resolve` | `{token}` харилцагчийн олгох QR → `Profile` |
| GET/POST | `/admin/customers/{id}/wallet` | Түрийвч, `{amount, reason, note}` залруулга (админ) |
| POST | `/admin/payments/wallet` | `{customer_id, parcel_ids}` түрийвчээс төлөх |
| POST | `/admin/payments/{id}/ebarimt` | И-баримт дахин илгээх |
| GET, PATCH `/{id}` | `/admin/deliveries` | `{status, driver, fee_paid}`. `delivered` → ачаа олгосон төлөвт |
| GET, PATCH `/{id}` | `/admin/claims` | `{status, resolution, compensation}`. `resolved` + нөхөн төлбөр → түрийвчинд нэг удаа |
| GET/POST, PUT `/{id}` | `/admin/partners` | Түнш, API түлхүүрийг зөвхөн нэг удаа буцаана (`rotate:true` → шинэ) |

## Харилцагч (`role` = `customer`) — вэб ба апп
| Method | Path | Тайлбар |
|---|---|---|
| GET | `/routes` | Идэвхтэй чиглэл, агуулахын хаяг (`{code}` солигдсон) |
| GET | `/branches` | |
| GET | `/my/parcels` | Өөрийн ачаа + төлөв, түүх |
| POST | `/my/parcels` | `{track_code, route_id, note}` урьдчилан бүртгэх. Эзэнгүй ачаа байвал холбоно |
| POST | `/my/orders` | Захиалга хийж өгөх хүсэлт `{route_id, items[]}` |
| GET | `/my/orders` | |
| POST | `/my/pay` | `{parcel_ids}` эсвэл `{order_id}` → QPay нэхэмжлэл (QR, bank deeplink) |
| POST | `/my/push-token` | Expo push token |
| PUT | `/my/profile` | нэр, салбар |
| GET | `/my/payments` | Төлбөрийн түүх, И-баримт |
| GET | `/my/wallet`, POST `/my/pay-wallet` | Түрийвч; `{parcel_ids}` түрийвчээс төлөх |
| GET | `/my/parcels/{id}/photos` | Ачааны зураг |
| GET | `/my/pickup-token` | Олгох QR (15 минут) |
| GET/POST | `/my/deliveries`, POST `/my/deliveries/{id}/cancel` | УБ дотор хүргэлт |
| GET/POST | `/my/claims` | Гомдол |
| GET | `/public/ops` | Хадгалалт, хүргэлт, даатгал, хориотой бараа, урамшууллын нөхцөл |
| GET | `/public/legal` | Үйлчилгээний нөхцөл, нууцлалын бодлого |
| GET | `/my/inbox`, POST `/my/inbox/read {ids?, all?}` | Мэдэгдлийн хайрцаг |
| POST | `/my/promo-check` | `{code, parcel_ids}` → `{discount, amount}` |
| PUT | `/my/parcels/{id}/insurance` | `{declared_value, insured}` (УБ-д ирэхээс өмнө) |
| GET/POST | `/my/consolidations`, POST `/{id}/cancel` | Ачаа нэгтгэх хүсэлт `{parcel_ids, note}` |
| POST | `/my/messenger-code`, DELETE `/my/messenger` | Facebook Messenger холбох код |

`/my/pay`, `/my/pay-wallet` нь `promo_code` хүлээн авна. `/my/deliveries` нь `{kind: ub\|province, province}`.

Нэвтрэхэд `POST /auth/verify {phone, code, ref}` — `ref` нь урьсан хүний NZ код (зөвхөн шинэ харилцагч).

## Нэмэлт админ route
| Method | Path | Тайлбар |
|---|---|---|
| GET | `/admin/cash/current`, POST `/admin/cash/close {counted_cash, note}`, GET `/admin/cash/closings` | Кассын ээлж хаах |
| GET/POST | `/admin/promos`, PUT `/admin/promos/{code}` | Хөнгөлөлтийн код (admin) |
| GET/POST | `/admin/expenses?month=YYYY-MM`, DELETE `/{id}` | Зардал (admin) |
| GET | `/admin/reports/pnl?month=YYYY-MM` | Орлого, зардал, ашиг (admin) |
| GET | `/admin/consolidations`, POST `/{id}/complete {track_code?, weight_kg, ...}` · `/{id}/cancel` | Нэгтгэх |

## Түншийн API (`X-Api-Key: nzk_…`)
| Method | Path | Тайлбар |
|---|---|---|
| POST | `/partner/v1/parcels` | `{rows:[{track_code, customer_code, weight_kg, length_cm, width_cm, height_cm, shipment_code, status: received\|shipped}]}` |
| POST | `/partner/v1/parcels/{code}/photo` | Зургийн binary (`Content-Type: image/jpeg`) |
| GET | `/partner/v1/parcels?since=RFC3339` | Өөрийн чиглэлийн сүүлд өөрчлөгдсөн ачаа |

## Webhook
| GET/POST | `/webhooks/messenger` | Facebook Messenger (X-Hub-Signature-256) |
| POST | `/qpay/callback?payment_id=` | QPay-аас; `payment/check`-ээр баталгаажуулж, `payments.status=paid`, ачаа/захиалгыг төлсөн болгоно |
