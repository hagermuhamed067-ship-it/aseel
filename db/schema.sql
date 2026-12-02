-- Aseel — PostgreSQL schema. Built from the Entity Relationship Diagram of the System Design (section 4):
-- 25 entities, the same attributes, keys and enum types. Derived attributes (/name in the ERD) are generated columns,
-- and the fee rate comes from the maker type through triggers, so fees and totals are computed by the database (NFR-03).
-- Runs on PGlite (development and tests) and on any PostgreSQL 13+ / Supabase (DATABASE_URL).

create extension if not exists citext;

-- ---------- enumerations (Class Diagram 7.2) ----------
create type user_role as enum ('buyer', 'maker', 'funder', 'admin');
create type maker_type as enum ('artisan', 'productive_family', 'person_of_determination');
create type account_status as enum ('pending', 'active', 'suspended', 'declined');
create type text_size as enum ('small', 'default', 'large', 'extra_large');
create type product_status as enum ('draft', 'published', 'archived');
create type order_status as enum ('pending_payment', 'paid', 'cancelled', 'refunded');
create type vendor_order_status as enum ('new', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned');
create type payment_method as enum ('card', 'mobile_wallet', 'fawry', 'cod');
create type payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type shipping_method as enum ('standard', 'express');
create type funding_status as enum ('draft', 'submitted', 'under_review', 'info_requested', 'approved', 'rejected', 'disbursed', 'repaying', 'repaid', 'defaulted');
create type installment_status as enum ('scheduled', 'paid', 'late', 'waived');
create type lesson_topic as enum ('quality', 'pricing', 'marketing');
create type lesson_type as enum ('video', 'article');
create type lesson_status as enum ('draft', 'published');

-- ---------- users & access ----------
create table users (
  id            uuid primary key default gen_random_uuid(),
  role          user_role not null,
  full_name     text not null,
  email         citext unique,
  phone         text unique,
  password_hash text,
  avatar_url    text,
  status        account_status not null default 'active',
  is_verified   boolean not null default false,
  verified_at   timestamptz,
  verified_by   uuid references users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint users_contact check (email is not null or phone is not null)
);

-- BR-01: 15% for artisans and productive families, 10% for people of determination.
create table maker_profiles (
  user_id          uuid primary key references users(id) on delete cascade,
  maker_type       maker_type not null,
  craft            text not null,
  city             text not null,
  governorate      text,
  story            text,
  story_audio_url  text,
  service_fee_rate numeric(4,3) generated always as (case maker_type when 'person_of_determination' then 0.10 else 0.15 end) stored,
  payout_method    text,
  created_at       timestamptz not null default now()
);

create table funder_profiles (
  user_id      uuid primary key references users(id) on delete cascade,
  organization text,
  created_at   timestamptz not null default now()
);

create table accessibility_settings (
  user_id             uuid primary key references users(id) on delete cascade,
  text_size           text_size not null default 'default',
  high_contrast       boolean not null default false,
  read_aloud          boolean not null default false,
  reading_speed       numeric(3,2) not null default 1.00,
  voice_commands      boolean not null default false,
  keyboard_navigation boolean not null default false,
  onboarding_support  boolean not null default false,
  updated_at          timestamptz not null default now()
);

create table addresses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  full_name   text not null,
  phone       text not null,
  street      text not null,
  city        text not null,
  governorate text not null,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- UC-48 / BR-13: a 6-digit code sent by SMS or email. Only hashes are stored: token_hash ties the request to the
-- browser that asked for it, code_hash is the code itself. Five wrong tries lock the code.
create table password_resets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  code_hash  text,
  channel    text,
  attempts   integer not null default 0,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create table contact_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references users(id) on delete set null,
  name       text not null,
  email      citext not null,
  message    text not null,
  status     text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now()
);

-- ---------- catalogue ----------
create table categories (
  id          smallserial primary key,
  name        text not null unique,
  slug        text not null unique,
  description text,
  image_url   text,
  sort_order  smallint not null default 0
);

create table products (
  id                 uuid primary key default gen_random_uuid(),
  maker_id           uuid not null references users(id),
  category_id        smallint not null references categories(id),
  name               text not null,
  description        text,
  materials          text,
  dimensions         text,
  weight_kg          numeric(6,2),
  stock_quantity     integer not null default 0 check (stock_quantity >= 0),
  status             product_status not null default 'draft',
  maker_price        numeric(10,2) not null check (maker_price > 0),
  service_fee_rate   numeric(4,3) not null default 0.15,
  service_fee_amount numeric(10,2) generated always as (round(maker_price * service_fee_rate)) stored,
  buyer_price        numeric(10,2) generated always as (maker_price + round(maker_price * service_fee_rate)) stored,
  pricing_materials  numeric(10,2),
  pricing_hours      numeric(6,2),
  pricing_hour_rate  numeric(10,2),
  pricing_packaging  numeric(10,2),
  pricing_margin     numeric(4,3),
  ar_enabled         boolean not null default false,
  ar_model_url       text,
  in_exhibition      boolean not null default false,
  has_maker_story    boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint ar_needs_model check (not ar_enabled or ar_model_url is not null)   -- BR-09
);
create index products_maker_idx on products(maker_id);
create index products_category_idx on products(category_id, status);

-- BR-02: the fee rate is taken from the maker's type, never from the form.
create function products_fee_rate() returns trigger language plpgsql as $$
begin
  select mp.service_fee_rate into new.service_fee_rate from maker_profiles mp where mp.user_id = new.maker_id;
  if new.service_fee_rate is null then raise exception 'Products can only be added by makers'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger products_fee_rate before insert or update on products for each row execute function products_fee_rate();

-- BR-02: when a maker's type changes, all their products are re-priced.
create function maker_type_changed() returns trigger language plpgsql as $$
begin
  update products set updated_at = now() where maker_id = new.user_id;
  return new;
end $$;
create trigger maker_type_changed after update of maker_type on maker_profiles for each row execute function maker_type_changed();

create table product_media (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  url        text not null,
  media_type text not null check (media_type in ('image', 'video')),
  alt_text   text,
  sort_order smallint not null default 0
);

create table favorites (
  user_id    uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table cart_items (
  user_id    uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  quantity   integer not null check (quantity > 0),
  added_at   timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------- orders, payments & payouts ----------
create table shipping_rates (
  method   shipping_method primary key,
  price    numeric(10,2) not null,
  eta_text text not null
);

create table promo_codes (
  id               uuid primary key default gen_random_uuid(),
  code             citext not null unique,
  description      text,
  percent_off      numeric(4,1),
  amount_off       numeric(10,2),
  min_order        numeric(10,2) not null default 0,
  starts_at        timestamptz,
  ends_at          timestamptz,
  max_uses         integer,
  used_count       integer not null default 0,
  is_active        boolean not null default true,
  first_order_only boolean not null default false,
  created_at       timestamptz not null default now(),
  constraint promo_one_kind check ((percent_off is null) <> (amount_off is null))
);

create table orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique,
  buyer_id         uuid not null references users(id),
  shipping_address jsonb not null,
  shipping_method  shipping_method not null,
  items_total      numeric(12,2) not null default 0,
  shipping_fee     numeric(10,2) not null default 0,
  promo_code_id    uuid references promo_codes(id),
  discount_amount  numeric(12,2) not null default 0,
  grand_total      numeric(12,2) generated always as (items_total + shipping_fee - discount_amount) stored,
  status           order_status not null default 'pending_payment',
  placed_at        timestamptz not null default now(),
  cancelled_at     timestamptz,
  cancel_reason    text
);
create index orders_buyer_idx on orders(buyer_id);

create table vendor_orders (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references orders(id) on delete cascade,
  maker_id          uuid not null references users(id),
  status            vendor_order_status not null default 'new',
  maker_total       numeric(12,2) not null default 0,
  service_fee_total numeric(12,2) not null default 0,
  buyer_total       numeric(12,2) not null default 0,
  courier           text,
  tracking_number   text,
  shipped_at        timestamptz,
  delivered_at      timestamptz
);
create index vendor_orders_maker_idx on vendor_orders(maker_id);

-- BR-03 / BR-22: each line keeps a snapshot of the name, maker price and fee rate at checkout.
create table order_items (
  id               uuid primary key default gen_random_uuid(),
  vendor_order_id  uuid not null references vendor_orders(id) on delete cascade,
  product_id       uuid not null references products(id),
  product_name     text not null,
  quantity         integer not null check (quantity > 0),
  unit_maker_price numeric(10,2) not null,
  service_fee_rate numeric(4,3) not null,
  unit_service_fee numeric(10,2) generated always as (round(unit_maker_price * service_fee_rate)) stored,
  unit_buyer_price numeric(10,2) generated always as (unit_maker_price + round(unit_maker_price * service_fee_rate)) stored,
  line_maker_total numeric(12,2) generated always as (unit_maker_price * quantity) stored,
  line_service_fee numeric(12,2) generated always as (round(unit_maker_price * service_fee_rate) * quantity) stored,
  line_buyer_total numeric(12,2) generated always as ((unit_maker_price + round(unit_maker_price * service_fee_rate)) * quantity) stored
);

-- The parcel totals always equal the sum of its lines.
create function vendor_order_totals() returns trigger language plpgsql as $$
declare vo uuid := coalesce(new.vendor_order_id, old.vendor_order_id);
begin
  update vendor_orders v set
    maker_total = coalesce((select sum(line_maker_total) from order_items where vendor_order_id = vo), 0),
    service_fee_total = coalesce((select sum(line_service_fee) from order_items where vendor_order_id = vo), 0),
    buyer_total = coalesce((select sum(line_buyer_total) from order_items where vendor_order_id = vo), 0)
  where v.id = vo;
  return null;
end $$;
create trigger order_items_totals after insert or update or delete on order_items for each row execute function vendor_order_totals();

-- BR-10: card numbers are never stored; only the wallet phone for wallet payments.
create table payments (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references orders(id) on delete cascade,
  method             payment_method not null,
  provider           text not null,
  provider_reference text,
  wallet_phone       text,
  amount             numeric(12,2) not null,
  status             payment_status not null default 'pending',
  paid_at            timestamptz,
  created_at         timestamptz not null default now()
);

create table maker_payouts (
  id                    uuid primary key default gen_random_uuid(),
  maker_id              uuid not null references users(id),
  vendor_order_id       uuid not null unique references vendor_orders(id),
  gross_amount          numeric(12,2) not null,
  installment_deduction numeric(12,2) not null default 0,
  net_amount            numeric(12,2) generated always as (gross_amount - installment_deduction) stored,
  paid_at               timestamptz
);

create table product_reviews (
  id            uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references order_items(id) on delete cascade,   -- BR-12: once per item
  product_id    uuid not null references products(id) on delete cascade,
  buyer_id      uuid not null references users(id) on delete cascade,
  rating        smallint not null check (rating between 1 and 5),
  comment       text,
  created_at    timestamptz not null default now()
);

-- ---------- micro-funding ----------
create table funding_requests (
  id                     uuid primary key default gen_random_uuid(),
  request_number         text not null unique,
  maker_id               uuid not null references users(id),
  funder_id              uuid references users(id),
  purpose                text not null,
  description            text,
  voice_note_url         text,
  amount                 numeric(12,2) not null check (amount between 2000 and 50000),          -- BR-05
  repayment_months       smallint not null check (repayment_months between 1 and 36),
  return_rate            numeric(4,3) not null default 0.10,
  total_repayable        numeric(12,2) generated always as (round(amount * (1 + return_rate), 2)) stored,
  installment_amount     numeric(12,2) generated always as (round(round(amount * (1 + return_rate), 2) / repayment_months)) stored,
  cost_breakdown         text,
  monthly_sales_now      numeric(12,2),
  monthly_sales_expected numeric(12,2),
  expected_margin        numeric(4,3),
  status                 funding_status not null default 'submitted',
  decision_note          text,
  maker_reply            text,
  submitted_at           timestamptz,
  decided_at             timestamptz,
  disbursed_at           timestamptz,
  created_at             timestamptz not null default now()
);
-- BR-20: one open request per maker.
create unique index funding_one_open_request on funding_requests(maker_id)
  where status in ('draft', 'submitted', 'under_review', 'info_requested', 'approved', 'disbursed', 'repaying');

create table funding_documents (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references funding_requests(id) on delete cascade,
  file_url    text not null,
  file_name   text not null,
  uploaded_at timestamptz not null default now()
);

create table funding_installments (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null references funding_requests(id) on delete cascade,
  installment_no smallint not null,
  due_date       date not null,
  amount         numeric(12,2) not null,
  status         installment_status not null default 'scheduled',
  paid_at        timestamptz,
  payout_id      uuid references maker_payouts(id),
  unique (request_id, installment_no)
);

-- ---------- business incubator ----------
create table incubator_lessons (
  id               uuid primary key default gen_random_uuid(),
  title            text not null,
  summary          text,
  topic            lesson_topic not null,
  lesson_type      lesson_type not null,
  content          text,
  video_url        text,
  duration_minutes smallint,
  cover_image_url  text,
  is_featured      boolean not null default false,
  status           lesson_status not null default 'draft',
  author_id        uuid references users(id),
  published_at     timestamptz,
  created_at       timestamptz not null default now()
);

create table lesson_progress (
  user_id      uuid not null references users(id) on delete cascade,
  lesson_id    uuid not null references incubator_lessons(id) on delete cascade,
  progress_pct smallint not null default 0 check (progress_pct between 0 and 100),
  completed_at timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
