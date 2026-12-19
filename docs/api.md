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

## Админ (`role` = `admin`, зарим нь `branch_staff`)
Салбарын ажилтан зөвхөн өөрийн `branch_id`-ийн ачааг харж, хүлээн авч, олгоно. Тохиргооны route-ууд зөвхөн `admin`.

| Method | Path | Тайлбар |
|---|---|---|
| GET | `/admin/dashboard` | `DashboardStats` |
| GET | `/admin/parcels?q&route_id&status_id&branch_id&paid=yes\|no&owner=none` | `Parcel[]` |
| GET | `/admin/parcels/by-code/{code}` | `Parcel` эсвэл 404 |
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
| GET/PUT | `/admin/settings` | `Settings` |

## Харилцагчийн апп (`role` = `customer`) — дараагийн шат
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

## Webhook
| POST | `/qpay/callback?payment_id=` | QPay-аас; `payment/check`-ээр баталгаажуулж, `payments.status=paid`, ачаа/захиалгыг төлсөн болгоно |
