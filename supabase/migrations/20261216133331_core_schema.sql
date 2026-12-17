-- Apna Mart core schema.
-- Everything lives in the private schema `app`, which the Supabase Data API does not expose: the only
-- way in is the `api` Edge Function, which checks the caller's session and role on every request.
-- RLS is also enabled on every table with no policies, so anon/authenticated could read nothing even if
-- the schema were exposed by mistake.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create schema if not exists app;
revoke all on schema app from public;

-- ---------------------------------------------------------------- settings (one row)
create table app.platform_settings (
  id boolean primary key default true check (id),
  commission_rate numeric(5,4) not null default 0.05 check (commission_rate between 0 and 0.3),
  partner_pay int not null default 25 check (partner_pay between 0 and 200),
  cod_enabled boolean not null default true,
  max_service_radius_metres int not null default 1000 check (max_service_radius_metres between 100 and 5000),
  -- Development switches. Both must be false in production.
  test_payments boolean not null default false, -- lets the app confirm an online payment without a gateway
  log_sms boolean not null default false,       -- writes SMS texts (login codes) to the function log: no SMS gateway yet
  updated_at timestamptz not null default now()
);
insert into app.platform_settings default values;

-- ---------------------------------------------------------------- accounts
create table app.users (
  id text primary key,
  role text not null check (role in ('customer', 'shopkeeper', 'delivery', 'admin')),
  status text not null default 'active' check (status in ('pending', 'active', 'suspended', 'rejected')),
  status_reason text,
  status_changed_at timestamptz,
  full_name text not null,
  username text unique,
  phone text not null unique,
  phone_verified boolean not null default false,
  email text,
  avatar_url text,
  password_hash text,
  must_change_password boolean not null default false,
  temp_password_expires_at timestamptz,
  failed_logins int not null default 0,
  locked_until timestamptz,
  accepted_terms_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
create index users_role_status_created_idx on app.users (role, status, created_at desc);
create index users_full_name_trgm_idx on app.users using gin (full_name extensions.gin_trgm_ops);
create index users_username_trgm_idx on app.users using gin (username extensions.gin_trgm_ops);
create index users_phone_trgm_idx on app.users using gin (phone extensions.gin_trgm_ops);

create table app.account_status_history (
  id bigint generated always as identity primary key,
  user_id text not null references app.users (id) on delete cascade,
  from_status text not null,
  to_status text not null,
  reason text,
  changed_by text references app.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index account_status_history_user_idx on app.account_status_history (user_id, id desc);
create index account_status_history_changed_by_idx on app.account_status_history (changed_by);

-- What an administrator did, to what, and when.
create table app.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_id text references app.users (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_audit_log_target_idx on app.admin_audit_log (target_type, target_id, id desc);
create index admin_audit_log_admin_idx on app.admin_audit_log (admin_id);

-- Only hashes of tokens are stored. Deleting a row ends that session at once.
create table app.sessions (
  id bigint generated always as identity primary key,
  user_id text not null references app.users (id) on delete cascade,
  access_hash text not null unique,
  access_expires_at timestamptz not null,
  refresh_hash text not null unique,
  refresh_expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index sessions_user_idx on app.sessions (user_id);

create table app.verifications (
  id text primary key,
  user_id text references app.users (id) on delete cascade,
  application_id text,
  phone text not null,
  purpose text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  resend_at timestamptz not null,
  attempts_left int not null,
  created_at timestamptz not null default now()
);
create index verifications_phone_purpose_idx on app.verifications (phone, purpose);
create index verifications_user_idx on app.verifications (user_id);
create index verifications_expires_idx on app.verifications (expires_at);

-- Short-lived single-purpose tokens (password reset, shop application status).
create table app.one_time_tokens (
  token_hash text primary key,
  kind text not null check (kind in ('password_reset', 'application_status')),
  subject_id text not null,
  expires_at timestamptz not null
);

-- ---------------------------------------------------------------- stores and catalogue
create sequence app.store_number_seq start 101;
create table app.stores (
  id text primary key,
  owner_id text unique references app.users (id) on delete set null,
  name text not null,
  category text not null,
  address text not null,
  state text,
  city text,
  pincode text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  phone text,
  logo_url text,
  cover_url text,
  is_active boolean not null default true,
  deactivate_reason text,
  availability text not null default 'closed' check (availability in ('open', 'closed', 'temporarily_unavailable')),
  service_radius_metres int not null default 500 check (service_radius_metres between 100 and 5000),
  min_order_amount int not null default 0 check (min_order_amount >= 0),
  hours jsonb not null default '[]',
  delivery_available boolean not null default false,
  delivery_fee int not null default 0 check (delivery_fee >= 0),
  delivery_description text not null default '',
  pickup_available boolean not null default true,
  pickup_instructions text not null default '',
  created_at timestamptz not null default now()
);
create index stores_position_idx on app.stores (latitude, longitude) where is_active;

create table app.categories (
  id text primary key,
  slug text not null,
  name text not null,
  image_url text,
  is_new boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0
);
create unique index categories_name_idx on app.categories (lower(name));

create table app.products (
  id text primary key,
  category_id text not null references app.categories (id),
  name text not null,
  brand text,
  unit_label text not null,
  mrp numeric(10,2) not null check (mrp > 0),
  description text not null default '',
  subcategory text,
  image_url text,
  owner_store_id text references app.stores (id) on delete cascade, -- set = added by that shop; null = shared catalogue
  blocked_at timestamptz,
  blocked_reason text,
  blocked_by text references app.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index products_category_idx on app.products (category_id);
create index products_owner_store_idx on app.products (owner_store_id);
create index products_blocked_by_idx on app.products (blocked_by) where blocked_by is not null;
create index products_name_trgm_idx on app.products using gin (name extensions.gin_trgm_ops);

-- One store's price and stock for a product.
create table app.store_products (
  id text primary key,
  store_id text not null references app.stores (id) on delete cascade,
  product_id text not null references app.products (id) on delete cascade,
  price numeric(10,2) not null check (price > 0),
  mrp numeric(10,2) check (mrp > 0),
  stock int not null default 0 check (stock >= 0),
  low_stock_threshold int not null default 5 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (store_id, product_id)
);
create index store_products_product_idx on app.store_products (product_id);

create table app.stock_history (
  id bigint generated always as identity primary key,
  store_product_id text not null references app.store_products (id) on delete cascade,
  change int not null,
  reason text not null,
  note text,
  order_number text,
  balance int not null,
  created_at timestamptz not null default now()
);
create index stock_history_item_idx on app.stock_history (store_product_id, id desc);

create table app.banners (
  id text primary key,
  title text not null,
  description text not null default '',
  promo_label text,
  image_url text,
  tone text not null default 'green' check (tone in ('green', 'orange')),
  target_type text not null default 'none' check (target_type in ('none', 'category', 'store')),
  target_id text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((target_type = 'none') = (target_id is null)),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index banners_active_order_idx on app.banners (sort_order) where is_active;

-- ---------------------------------------------------------------- customers
create table app.addresses (
  id text primary key,
  user_id text not null references app.users (id) on delete cascade,
  type text not null check (type in ('home', 'work', 'other')),
  house text not null,
  street text not null default '',
  area text not null,
  city text not null,
  state text not null,
  postal_code text not null,
  landmark text not null default '',
  latitude double precision not null,
  longitude double precision not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index addresses_user_idx on app.addresses (user_id);
create unique index addresses_one_default_idx on app.addresses (user_id) where is_default;

create table app.carts (
  seq bigint generated always as identity,
  user_id text not null references app.users (id) on delete cascade,
  store_id text not null references app.stores (id) on delete cascade,
  fulfilment text not null check (fulfilment in ('delivery', 'pickup')),
  primary key (user_id, store_id)
);
create index carts_store_idx on app.carts (store_id);
create table app.cart_items (
  seq bigint generated always as identity,
  user_id text not null,
  store_id text not null,
  store_product_id text not null references app.store_products (id) on delete cascade,
  quantity int not null check (quantity between 1 and 10),
  primary key (user_id, store_id, store_product_id),
  foreign key (user_id, store_id) references app.carts (user_id, store_id) on delete cascade
);
create index cart_items_store_product_idx on app.cart_items (store_product_id);

create table app.favourite_stores (
  user_id text not null references app.users (id) on delete cascade,
  store_id text not null references app.stores (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
create index favourite_stores_store_idx on app.favourite_stores (store_id);
create table app.favourite_products (
  user_id text not null references app.users (id) on delete cascade,
  store_product_id text not null references app.store_products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, store_product_id)
);
create index favourite_products_item_idx on app.favourite_products (store_product_id);

-- ---------------------------------------------------------------- orders
create sequence app.order_number_seq start 1001;
create table app.orders (
  id text primary key,
  order_number text not null unique,
  user_id text not null references app.users (id),
  store_id text not null references app.stores (id),
  status text not null check (status in ('pending_payment', 'placed', 'confirmed', 'preparing', 'ready', 'ready_for_pickup',
    'assigned', 'picked_up', 'out_for_delivery', 'delivered', 'collected', 'cancelled', 'rejected')),
  fulfilment text not null check (fulfilment in ('delivery', 'pickup')),
  unpaid boolean not null default false, -- prepaid order whose payment never succeeded: the shop must not see it
  store_name text not null,
  store_address text not null,
  item_count int not null,
  total numeric(10,2) not null check (total >= 0),
  price_lines jsonb not null,
  payment jsonb not null,
  payment_expires_at timestamptz,
  address jsonb,
  pickup jsonb,
  pickup_slot jsonb,
  instructions text,
  cancel_reason text,
  cancelled_by text,
  reject_reason text,
  arrived_at timestamptz,
  pickup_verified_at timestamptz,
  pickup_verified_by text references app.users (id),
  partner_id text references app.users (id),
  partner_name text,
  partner_earning int,
  assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  otp_verified_at timestamptz,
  cash_collected numeric(10,2),
  last_location jsonb,
  placed_at timestamptz not null default now(),
  completed_at timestamptz
);
create index orders_user_idx on app.orders (user_id, placed_at desc);
create index orders_store_status_idx on app.orders (store_id, status, placed_at desc);
create index orders_partner_idx on app.orders (partner_id, delivered_at desc) where partner_id is not null;
create index orders_pickup_verified_by_idx on app.orders (pickup_verified_by) where pickup_verified_by is not null;
create index orders_completed_idx on app.orders (completed_at) where completed_at is not null;
create index orders_placed_idx on app.orders (placed_at);
create index orders_waiting_payment_idx on app.orders (payment_expires_at) where status = 'pending_payment';
create index orders_offers_idx on app.orders (placed_at) where status = 'ready' and partner_id is null;
-- A partner can hold one delivery at a time, whatever two simultaneous requests try.
create unique index orders_one_active_delivery_idx on app.orders (partner_id) where status in ('assigned', 'picked_up', 'out_for_delivery');

create table app.order_items (
  order_id text not null references app.orders (id) on delete cascade,
  line_no int not null,
  store_product_id text not null references app.store_products (id),
  product_id text not null,
  name text not null,
  unit_label text not null,
  image_url text,
  price numeric(10,2) not null,
  quantity int not null check (quantity > 0),
  primary key (order_id, line_no)
);
create index order_items_store_product_idx on app.order_items (store_product_id);

create table app.order_status_history (
  id bigint generated always as identity primary key,
  order_id text not null references app.orders (id) on delete cascade,
  status text not null,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on app.order_status_history (order_id, id);

create table app.idempotency_keys (
  user_id text not null references app.users (id) on delete cascade,
  key text not null,
  request jsonb not null,
  order_id text not null references app.orders (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index idempotency_keys_order_idx on app.idempotency_keys (order_id);

-- Delivery and pickup codes: salted hash for checking, AES-GCM copy only the customer's app can read.
create table app.order_otps (
  order_id text not null references app.orders (id) on delete cascade,
  kind text not null check (kind in ('delivery', 'pickup')),
  hash text not null,
  salt text not null,
  sealed text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts int not null default 0,
  regenerations int not null default 0,
  verified_at timestamptz,
  verified_by text references app.users (id),
  primary key (order_id, kind)
);
create index order_otps_verified_by_idx on app.order_otps (verified_by) where verified_by is not null;

-- ---------------------------------------------------------------- delivery partners
create table app.partners (
  user_id text primary key references app.users (id) on delete cascade,
  online boolean not null default false,
  latitude double precision,
  longitude double precision,
  accuracy double precision,
  location_at timestamptz,
  vehicle_type text,
  vehicle_number text
);
create index partners_online_idx on app.partners (user_id) where online;
create table app.partner_applications (
  id text primary key,
  user_id text not null references app.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  vehicle_type text,
  vehicle_number text,
  reason text,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text references app.users (id) on delete set null
);
create index partner_applications_status_idx on app.partner_applications (status, submitted_at desc);
create index partner_applications_user_idx on app.partner_applications (user_id);
create index partner_applications_decided_by_idx on app.partner_applications (decided_by);
create table app.declined_offers (
  user_id text not null references app.users (id) on delete cascade,
  order_id text not null references app.orders (id) on delete cascade,
  primary key (user_id, order_id)
);
create index declined_offers_order_idx on app.declined_offers (order_id);

-- ---------------------------------------------------------------- shop applications and range requests
create table app.store_applications (
  id text primary key,
  reference text not null unique,
  status text not null default 'unverified' check (status in ('unverified', 'pending', 'under_review', 'approved', 'rejected')),
  user_id text references app.users (id) on delete set null,
  store_id text references app.stores (id) on delete set null,
  applicant_name text not null,
  applicant_phone text not null,
  applicant_email text,
  store jsonb not null,
  business jsonb not null default '{}',
  reason text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  viewed_at timestamptz,
  review_started_at timestamptz,
  decided_at timestamptz,
  decided_by text references app.users (id) on delete set null,
  credentials_sent_at timestamptz
);
create index store_applications_status_idx on app.store_applications (status, submitted_at desc);
create index store_applications_phone_idx on app.store_applications (applicant_phone);
create unique index store_applications_one_open_idx on app.store_applications (applicant_phone) where status in ('pending', 'under_review');
create index store_applications_user_idx on app.store_applications (user_id);
create index store_applications_store_idx on app.store_applications (store_id);
create index store_applications_decided_by_idx on app.store_applications (decided_by);
create table app.application_info_requests (
  id text primary key,
  application_id text not null references app.store_applications (id) on delete cascade,
  message text not null,
  requested_by text references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  response text,
  responded_at timestamptz
);
create index application_info_requests_app_idx on app.application_info_requests (application_id, created_at);
create index application_info_requests_by_idx on app.application_info_requests (requested_by);

create table app.range_requests (
  id text primary key,
  store_id text not null references app.stores (id) on delete cascade,
  user_id text not null references app.users (id) on delete cascade,
  from_metres int not null,
  requested_metres int not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text references app.users (id) on delete set null,
  decision_reason text
);
create unique index range_requests_one_pending_idx on app.range_requests (store_id) where status = 'pending';
create index range_requests_store_idx on app.range_requests (store_id, requested_at desc);
create index range_requests_status_idx on app.range_requests (status, requested_at desc);
create index range_requests_user_idx on app.range_requests (user_id);
create index range_requests_decided_by_idx on app.range_requests (decided_by);

-- ---------------------------------------------------------------- notifications
create table app.notifications (
  seq bigint generated always as identity primary key,
  id text not null unique,
  user_id text not null references app.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  params jsonb not null default '{}',
  data jsonb not null default '{}',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on app.notifications (user_id, seq desc);
create index notifications_unread_idx on app.notifications (user_id) where not read;
create table app.notification_prefs (
  user_id text primary key references app.users (id) on delete cascade,
  prefs jsonb not null default '{}'
);
create table app.devices (
  token text primary key,
  user_id text not null references app.users (id) on delete cascade,
  platform text not null default 'unknown',
  created_at timestamptz not null default now()
);
create index devices_user_idx on app.devices (user_id);

-- ---------------------------------------------------------------- shared rules
-- Great-circle distance in metres. Kept in one place so every range check agrees.
create function app.distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable parallel safe set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- `is_live` is the single answer to "may customers see and buy from this store?": the store itself is
-- active AND its owner's account is. Suspending a shopkeeper therefore closes the store everywhere at once.
create view app.store_status with (security_invoker = true) as
select s.*,
       least(s.service_radius_metres, p.max_service_radius_metres) as radius_metres,
       (s.is_active and coalesce(u.status = 'active', true)) as is_live,
       u.status as owner_status
from app.stores s
cross join app.platform_settings p
left join app.users u on u.id = s.owner_id;

-- A store's product with its catalogue details. `is_sellable` covers the shop's own switch, admin
-- blocking / removal and hidden categories; the store's own state is separate (store_status.is_live).
create view app.listings with (security_invoker = true) as
select sp.id, sp.store_id, sp.product_id, sp.price, coalesce(sp.mrp, p.mrp) as mrp, sp.stock, sp.low_stock_threshold,
       sp.is_active, sp.deleted_at, sp.created_at,
       p.name, p.brand, p.unit_label, p.description, p.subcategory, p.image_url, p.category_id,
       c.name as category_name, c.sort_order as category_order,
       p.owner_store_id is not null as is_custom,
       p.blocked_at is not null as is_blocked,
       (sp.deleted_at is not null or p.deleted_at is not null) as is_removed,
       (sp.is_active and sp.deleted_at is null and p.blocked_at is null and p.deleted_at is null and c.is_active) as is_sellable
from app.store_products sp
join app.products p on p.id = sp.product_id
join app.categories c on c.id = p.category_id;

-- ---------------------------------------------------------------- lock-down
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
  end loop;
end $$;
revoke all on all tables in schema app from public;
revoke all on all sequences in schema app from public;
revoke all on all functions in schema app from public;
alter default privileges in schema app revoke execute on functions from public;
