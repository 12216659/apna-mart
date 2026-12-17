-- Customer account features: profile changes, account deletion, support requests, store ratings and
-- abuse limits. Same access model as the core schema: private schema, RLS on, no policies, so the only
-- way in is the `api` function.

-- ---------------------------------------------------------------- accounts
alter table app.users
  add column username_changed_at timestamptz,
  add column deleted_at timestamptz; -- the person asked for deletion: personal details are gone, orders stay for the shop's books

-- ---------------------------------------------------------------- how to reach support (null = not decided yet)
alter table app.platform_settings
  add column support_phone text,
  add column support_email text,
  add column support_hours text;

create table app.support_requests (
  id text primary key,
  reference text not null unique,
  user_id text not null references app.users (id) on delete cascade,
  order_id text references app.orders (id) on delete set null,
  topic text not null check (topic in ('order', 'payment', 'account', 'feedback', 'other')),
  message text not null check (length(message) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  reply text,
  replied_at timestamptz,
  replied_by text references app.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index support_requests_user_idx on app.support_requests (user_id, created_at desc);
create index support_requests_status_idx on app.support_requests (status, created_at);
create index support_requests_order_idx on app.support_requests (order_id) where order_id is not null;
create index support_requests_replied_by_idx on app.support_requests (replied_by) where replied_by is not null;

-- ---------------------------------------------------------------- store ratings: one per finished order
create table app.reviews (
  order_id text primary key references app.orders (id) on delete cascade,
  store_id text not null references app.stores (id) on delete cascade,
  user_id text not null references app.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_store_idx on app.reviews (store_id) include (rating);
create index reviews_user_idx on app.reviews (user_id);

create or replace view app.store_status with (security_invoker = true) as
select s.*,
       least(s.service_radius_metres, p.max_service_radius_metres) as radius_metres,
       (s.is_active and coalesce(u.status = 'active', true)) as is_live,
       u.status as owner_status,
       r.rating,
       r.rating_count
from app.stores s
cross join app.platform_settings p
left join app.users u on u.id = s.owner_id
left join lateral (select round(avg(v.rating), 1)::float8 as rating, count(*)::int as rating_count from app.reviews v where v.store_id = s.id) r on true;

-- ---------------------------------------------------------------- abuse limits (fixed windows)
create table app.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);
create index rate_limits_window_idx on app.rate_limits (window_start);

-- ---------------------------------------------------------------- lock-down
alter table app.support_requests enable row level security;
alter table app.reviews enable row level security;
alter table app.rate_limits enable row level security;
revoke all on app.support_requests, app.reviews, app.rate_limits from public;
