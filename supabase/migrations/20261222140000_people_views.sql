-- Separate lists of customers, shopkeepers and admins, for reading in the Supabase Table Editor.
-- Everyone still has one row in app.users (one login, one unique phone and username); these views
-- only filter it by role, so they are always up to date and nothing is copied. Passwords, codes and
-- lock-out counters are left out. Read-only: changes go through the app and the admin panel.

create or replace view app.customers with (security_invoker = true) as
select
  u.id,
  u.full_name,
  u.username,
  u.phone,
  u.phone_verified,
  u.email,
  u.status,
  u.status_reason,
  (select count(*) from app.orders o where o.user_id = u.id)::int as orders,
  (select count(*) from app.addresses a where a.user_id = u.id)::int as saved_addresses,
  u.last_login_at,
  u.created_at as joined_at
from app.users u
where u.role = 'customer';

create or replace view app.shopkeepers with (security_invoker = true) as
select
  u.id,
  u.full_name,
  u.username,
  u.phone,
  u.email,
  u.status,
  u.status_reason,
  u.must_change_password as temporary_password_not_changed,
  s.id as store_id,
  s.name as store_name,
  s.category as store_type,
  s.city as store_city,
  s.availability as store_open_status,
  s.is_active as store_active,
  u.last_login_at,
  u.created_at as joined_at
from app.users u
left join app.stores s on s.owner_id = u.id
where u.role = 'shopkeeper';

create or replace view app.admins with (security_invoker = true) as
select
  u.id,
  u.full_name,
  u.username,
  u.phone,
  u.email,
  u.status,
  u.last_login_at,
  u.created_at as joined_at
from app.users u
where u.role = 'admin';

comment on view app.customers is 'Customers only (from app.users). Read-only list; change people through the app or admin panel.';
comment on view app.shopkeepers is 'Shopkeepers only (from app.users), with their store. Read-only list.';
comment on view app.admins is 'Admins only (from app.users). Read-only list.';

revoke all on app.customers, app.shopkeepers, app.admins from public;
