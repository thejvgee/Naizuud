-- Найзууд Карго: ачилт, тавиур, зураг, хадгалалтын төлбөр, хүргэлт, түрийвч, гомдол,
-- И-баримт, Хятадын түнш (API), тооцоо нийлэлт, урамшуулал.

alter type payment_method add value if not exists 'wallet';

-- ---------- Ачилт (машин / ачааны багц) ----------
create table if not exists shipments (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,              -- ERN-0045
  route_id     uuid not null references routes(id),
  status_id    uuid references route_statuses(id), -- багцын одоогийн төлөв
  vehicle      text not null default '',          -- машины дугаар, жолооч
  note         text not null default '',
  departed_at  timestamptz,
  eta          date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists shipments_route_idx on shipments (route_id, created_at desc);

alter table parcels add column if not exists shipment_id  uuid references shipments(id) on delete set null;
alter table parcels add column if not exists shelf        text not null default '';
alter table parcels add column if not exists arrived_at   timestamptz;
alter table parcels add column if not exists storage_paid numeric(12,2) not null default 0;
create index if not exists parcels_shipment_idx on parcels (shipment_id);

-- Салбарт ирсэн төлөвт анх орох үед arrived_at автоматаар (хадгалалтын төлбөрт)
create or replace function parcels_set_arrived() returns trigger language plpgsql as $$
begin
  if new.arrived_at is null and exists (select 1 from route_statuses s where s.id = new.status_id and s.is_arrived) then
    new.arrived_at := now();
  end if;
  return new;
end $$;
drop trigger if exists parcels_arrived_trg on parcels;
create trigger parcels_arrived_trg before insert or update of status_id on parcels
  for each row execute function parcels_set_arrived();

-- ---------- Ачааны зураг ----------
create table if not exists parcel_photos (
  id          uuid primary key default gen_random_uuid(),
  parcel_id   uuid not null references parcels(id) on delete cascade,
  mime        text not null,
  data        bytea not null,
  created_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists parcel_photos_parcel_idx on parcel_photos (parcel_id);

-- ---------- Төлбөр: мөр бүр, И-баримт ----------
alter table payments add column if not exists items           jsonb not null default '[]'; -- [{parcel_id, price, storage}]
alter table payments add column if not exists ebarimt_status  text not null default 'none'; -- none|pending|issued|failed|skipped
alter table payments add column if not exists ebarimt_id      text;
alter table payments add column if not exists ebarimt_lottery text;
alter table payments add column if not exists ebarimt_qr      text;
alter table payments add column if not exists ebarimt_error   text;

-- ---------- Түрийвч, урамшуулал ----------
alter table profiles add column if not exists balance           numeric(12,2) not null default 0;
alter table profiles add column if not exists referred_by       uuid references profiles(id);
alter table profiles add column if not exists referral_rewarded boolean not null default false;

create table if not exists wallet_tx (
  id          bigserial primary key,
  customer_id uuid not null references profiles(id) on delete cascade,
  amount      numeric(12,2) not null,          -- + орлого, - зарлага
  reason      text not null,                   -- refund|compensation|referral|payment|adjust
  note        text not null default '',
  ref_id      text,
  actor_id    uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists wallet_tx_customer_idx on wallet_tx (customer_id, created_at desc);

-- ---------- УБ дотор хүргэлт ----------
create table if not exists deliveries (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references profiles(id),
  parcel_ids  uuid[] not null,
  address     text not null,
  phone       text not null,
  note        text not null default '',
  fee         numeric(12,2) not null default 0,
  status      text not null default 'requested' check (status in ('requested','assigned','out','delivered','cancelled')),
  driver      text not null default '',
  fee_paid    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists deliveries_status_idx on deliveries (status, created_at desc);

-- ---------- Гомдол, нөхөн төлбөр ----------
create table if not exists claims (
  id             uuid primary key default gen_random_uuid(),
  customer_id    uuid not null references profiles(id),
  parcel_id      uuid references parcels(id) on delete set null,
  type           text not null check (type in ('damaged','missing','wrong','late','other')),
  description    text not null,
  status         text not null default 'open' check (status in ('open','reviewing','resolved','rejected')),
  resolution     text not null default '',
  compensation   numeric(12,2) not null default 0,
  compensated_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists claims_status_idx on claims (status, created_at desc);

-- ---------- Хятадын түнш (API түлхүүр) ба тооцоо ----------
create table if not exists partners (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  route_id     uuid not null references routes(id),
  api_key_hash text not null unique,
  key_hint     text not null default '',  -- түлхүүрийн эхний 6 тэмдэгт
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists partner_bills (
  id          uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references shipments(id) on delete cascade,
  billed_kg   numeric(12,2) not null default 0,
  amount      numeric(14,2) not null default 0,
  currency    text not null default 'CNY',
  fx_rate     numeric(12,4) not null default 1,
  note        text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------- Тохиргоо ----------
insert into settings (key, value) values
  ('ops', '{"storage_free_days":14,"storage_fee_per_day":500,"delivery_fee":5000,"referral_bonus":2000}')
on conflict (key) do nothing;

alter table shipments     enable row level security;
alter table parcel_photos enable row level security;
alter table wallet_tx     enable row level security;
alter table deliveries    enable row level security;
alter table claims        enable row level security;
alter table partners      enable row level security;
alter table partner_bills enable row level security;
