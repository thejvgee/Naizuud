-- Найзууд Карго — үндсэн схем
-- Go API нь Postgres-т шууд (service role / DB connection) холбогдоно.
-- Бүх хүснэгтэд RLS асаалттай, policy байхгүй => anon/authenticated client шууд хандах боломжгүй.

create extension if not exists pgcrypto;

create type user_role as enum ('customer', 'branch_staff', 'admin');
create type order_status as enum ('requested', 'quoted', 'paid', 'purchased', 'shipped', 'cancelled');
create type payment_method as enum ('qpay', 'cash', 'transfer');
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');

-- Салбар (ачаа олгох цэг) — админ нэмнэ
create table branches (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  address     text not null default '',
  phone       text not null default '',
  hours       text not null default '',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Чиглэл (Эрээн авто, Япон, АНУ ...) — админ нэмнэ
create table routes (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  country             text not null,
  transport           text not null default 'auto',   -- auto | air | sea | rail
  warehouse_address   text not null default '',       -- харилцагч захиалгадаа бичих хаяг ({code} = харилцагчийн код)
  price_per_kg        numeric(12,2) not null default 0,
  min_fee             numeric(12,2) not null default 0,
  volumetric_divisor  integer not null default 6000,  -- см³ / divisor = эзэлхүүн жин (кг)
  eta_days_min        integer not null default 7,
  eta_days_max        integer not null default 14,
  currency            text not null default 'CNY',    -- захиалгын валют
  active              boolean not null default true,
  sort                integer not null default 0,
  created_at          timestamptz not null default now()
);

-- Чиглэл бүрийн өөрийн төлөвүүд
create table route_statuses (
  id           uuid primary key default gen_random_uuid(),
  route_id     uuid not null references routes(id) on delete cascade,
  name         text not null,
  description  text not null default '',
  sort         integer not null default 0,
  is_arrived   boolean not null default false,  -- салбарт ирсэн (олгоход бэлэн)
  is_final     boolean not null default false,  -- олгосон
  notify       boolean not null default true,   -- энэ төлөвт орход push илгээх
  unique (route_id, sort)
);

-- Хэрэглэгч: харилцагч, салбарын ажилтан, админ
create table profiles (
  id             uuid primary key default gen_random_uuid(),
  auth_user_id   uuid unique,                    -- supabase auth.users.id (хэрэв ашиглавал)
  phone          text not null unique,
  name           text not null default '',
  role           user_role not null default 'customer',
  customer_code  text unique,                    -- агуулахын хаягт бичих код, ж: NZ1024
  branch_id      uuid references branches(id),   -- ажилтны салбар / харилцагчийн сонгосон салбар
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create sequence customer_code_seq start 1001;

-- Захиалга хийж өгөх үйлчилгээ
create table orders (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references profiles(id),
  route_id         uuid not null references routes(id),
  items            jsonb not null default '[]',  -- [{url, qty, options, note}]
  status           order_status not null default 'requested',
  item_total       numeric(14,2),                -- барааны үнэ (гадаад валютаар)
  currency         text not null default 'CNY',
  fx_rate          numeric(12,4),                -- 1 нэгж = ? ₮
  service_fee_pct  numeric(5,2) not null default 0,
  local_shipping   numeric(14,2) not null default 0, -- тухайн улс доторх хүргэлт (гадаад валютаар)
  total_mnt        numeric(14,2),
  admin_note       text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Ачаа
create table parcels (
  id             uuid primary key default gen_random_uuid(),
  track_code     text not null unique,
  customer_id    uuid references profiles(id),     -- null = эзэнгүй
  route_id       uuid not null references routes(id),
  branch_id      uuid references branches(id),
  status_id      uuid not null references route_statuses(id),
  order_id       uuid references orders(id),
  weight_kg      numeric(10,3) not null default 0,
  length_cm      numeric(8,1),
  width_cm       numeric(8,1),
  height_cm      numeric(8,1),
  chargeable_kg  numeric(10,3) not null default 0,
  price          numeric(14,2) not null default 0,
  paid           boolean not null default false,
  note           text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index parcels_customer_idx on parcels(customer_id);
create index parcels_status_idx on parcels(status_id);

create table parcel_events (
  id          bigserial primary key,
  parcel_id   uuid not null references parcels(id) on delete cascade,
  status_id   uuid not null references route_statuses(id),
  actor_id    uuid references profiles(id),
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create table payments (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references profiles(id),
  amount           numeric(14,2) not null,
  method           payment_method not null,
  status           payment_status not null default 'pending',
  qpay_invoice_id  text,
  parcel_ids       uuid[] not null default '{}',
  order_id         uuid references orders(id),
  created_by       uuid references profiles(id),
  created_at       timestamptz not null default now(),
  paid_at          timestamptz
);

create table push_tokens (
  profile_id  uuid not null references profiles(id) on delete cascade,
  token       text not null,
  platform    text not null default 'expo',
  created_at  timestamptz not null default now(),
  primary key (profile_id, token)
);

create table notifications (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  body         text not null,
  target       text not null default 'all',  -- all | customer | branch | route
  target_id    uuid,
  sent_count   integer not null default 0,
  sent_by      uuid references profiles(id),
  created_at   timestamptz not null default now()
);

create table otp_requests (
  id          bigserial primary key,
  phone       text not null,
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index otp_phone_idx on otp_requests(phone, created_at desc);

create table audit_logs (
  id          bigserial primary key,
  actor_id    uuid references profiles(id),
  action      text not null,      -- parcel.status, route.update ...
  entity      text not null,
  entity_id   text,
  data        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index audit_created_idx on audit_logs(created_at desc);

create table settings (
  key    text primary key,
  value  jsonb not null
);
insert into settings(key, value) values
  ('fx_rates', '{"CNY": 480, "JPY": 23, "USD": 3450}'),
  ('order_service_fee_pct', '10'),
  ('company', '{"name": "Найзууд Карго", "phone": "", "facebook": ""}');

-- RLS: client-ууд шууд хандахгүй, зөвхөн Go API
alter table branches        enable row level security;
alter table routes          enable row level security;
alter table route_statuses  enable row level security;
alter table profiles        enable row level security;
alter table orders          enable row level security;
alter table parcels         enable row level security;
alter table parcel_events   enable row level security;
alter table payments        enable row level security;
alter table push_tokens     enable row level security;
alter table notifications   enable row level security;
alter table otp_requests    enable row level security;
alter table audit_logs      enable row level security;
alter table settings        enable row level security;
