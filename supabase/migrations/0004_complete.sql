-- 0004: Ажилтны нууц үг ба 2FA, касс хаалт, мэдэгдлийн хайрцаг, хөнгөлөлт, зардал,
-- мэдүүлсэн үнэ ба даатгал, ачаа нэгтгэх, орон нутгийн хүргэлт, Messenger, хууль эрх зүйн текст.
-- Давтан ажиллуулахад аюулгүй (if not exists).

-- ---------- Ажилтны нэвтрэлт ----------
alter table profiles alter column phone drop not null;
alter table profiles add column if not exists username             text;
alter table profiles add column if not exists password_hash        text;
alter table profiles add column if not exists must_change_password boolean not null default false;
alter table profiles add column if not exists totp_secret          text;
alter table profiles add column if not exists totp_enabled         boolean not null default false;
alter table profiles add column if not exists totp_last_step       bigint  not null default 0;
alter table profiles add column if not exists failed_logins        integer not null default 0;
alter table profiles add column if not exists locked_until         timestamptz;
alter table profiles add column if not exists last_login_at        timestamptz;
create unique index if not exists profiles_username_key on profiles (lower(username)) where username is not null;

-- ---------- VIP хөнгөлөлт, Messenger ----------
alter table profiles add column if not exists discount_pct       numeric(5,2) not null default 0;
alter table profiles add column if not exists messenger_psid     text;
alter table profiles add column if not exists messenger_code     text;
alter table profiles add column if not exists messenger_code_exp timestamptz;
create unique index if not exists profiles_messenger_psid_key on profiles (messenger_psid) where messenger_psid is not null;
do $$ begin
  alter table profiles add constraint profiles_discount_pct_check check (discount_pct >= 0 and discount_pct <= 100);
exception when duplicate_object then null; end $$;

-- ---------- Ачаа: үндсэн үнэ, мэдүүлсэн үнэ, даатгал, нэгтгэх ----------
alter table parcels add column if not exists base_price     numeric(14,2) not null default 0;
alter table parcels add column if not exists declared_value numeric(14,2) not null default 0;
alter table parcels add column if not exists insured        boolean       not null default false;
alter table parcels add column if not exists insurance_fee  numeric(12,2) not null default 0;
alter table parcels add column if not exists merged_into    uuid references parcels(id) on delete set null;
alter table parcels add column if not exists extra_fee      numeric(12,2) not null default 0; -- нэгтгэх гэх мэт нэмэлт үйлчилгээ
update parcels set base_price = price where base_price = 0 and price > 0;
create index if not exists parcels_merged_into_idx on parcels (merged_into) where merged_into is not null;

-- ---------- Төлбөр: хөнгөлөлт ----------
alter table payments add column if not exists discount   numeric(12,2) not null default 0;
alter table payments add column if not exists promo_code text;
create index if not exists payments_created_by_idx on payments (created_by, paid_at);

create table if not exists promo_codes (
  code          text primary key,
  kind          text not null default 'percent' check (kind in ('percent', 'amount')),
  value         numeric(12,2) not null check (value > 0),
  min_amount    numeric(12,2) not null default 0,
  max_uses      integer,                 -- null = хязгааргүй
  per_customer  integer not null default 1,
  valid_until   date,
  active        boolean not null default true,
  note          text not null default '',
  created_at    timestamptz not null default now()
);

-- ---------- Зардал ----------
create table if not exists expenses (
  id          uuid primary key default gen_random_uuid(),
  spent_on    date not null default current_date,
  category    text not null,
  amount      numeric(14,2) not null check (amount > 0),
  note        text not null default '',
  branch_id   uuid references branches(id) on delete set null,
  shipment_id uuid references shipments(id) on delete set null,
  created_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists expenses_spent_on_idx on expenses (spent_on);

-- ---------- Касс хаалт ----------
create table if not exists cash_closings (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references profiles(id),
  branch_id     uuid references branches(id),
  from_at       timestamptz not null,
  to_at         timestamptz not null,
  totals        jsonb not null default '{}',   -- {"cash":0,"transfer":0,"qpay":0,"wallet":0,"count":0}
  expected_cash numeric(14,2) not null default 0,
  counted_cash  numeric(14,2) not null default 0,
  diff          numeric(14,2) not null default 0,
  note          text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists cash_closings_staff_idx on cash_closings (staff_id, to_at desc);

-- ---------- Харилцагчийн мэдэгдлийн хайрцаг ----------
create table if not exists inbox (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null references profiles(id) on delete cascade,
  title       text not null,
  body        text not null,
  data        jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists inbox_profile_idx on inbox (profile_id, created_at desc);

-- ---------- Ачаа нэгтгэх ----------
create table if not exists consolidations (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references profiles(id),
  parcel_ids        uuid[] not null,
  status            text not null default 'requested' check (status in ('requested', 'done', 'cancelled')),
  note              text not null default '',
  admin_note        text not null default '',
  result_parcel_id  uuid references parcels(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists consolidations_status_idx on consolidations (status, created_at desc);

-- ---------- Орон нутгийн хүргэлт ----------
alter table deliveries add column if not exists kind     text not null default 'ub';
alter table deliveries add column if not exists province text not null default '';
alter table deliveries add column if not exists carrier  text not null default '';
alter table deliveries add column if not exists waybill  text not null default '';
do $$ begin
  alter table deliveries add constraint deliveries_kind_check check (kind in ('ub', 'province'));
exception when duplicate_object then null; end $$;

-- ---------- RLS: Supabase-ийн anon/auth түлхүүрээр шууд хандахыг хаана (зөвхөн Go API) ----------
alter table promo_codes    enable row level security;
alter table expenses       enable row level security;
alter table cash_closings  enable row level security;
alter table inbox          enable row level security;
alter table consolidations enable row level security;
