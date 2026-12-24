-- Stores are numbered 1, 2, 3 … by the database: app.stores.id becomes an integer.
-- Existing stores are numbered in the order they were added, and everything that points at a store
-- moves with it. Nothing is deleted. The API still sends the id as text ("1").

-- These views read the id, so they are made again at the end, unchanged.
drop view app.shopkeepers;
drop view app.listings;
drop view app.store_status;

alter table app.products drop constraint products_owner_store_id_fkey;
alter table app.store_products drop constraint store_products_store_id_fkey;
alter table app.cart_items drop constraint cart_items_user_id_store_id_fkey;
alter table app.carts drop constraint carts_store_id_fkey;
alter table app.favourite_stores drop constraint favourite_stores_store_id_fkey;
alter table app.orders drop constraint orders_store_id_fkey;
alter table app.store_applications drop constraint store_applications_store_id_fkey;
alter table app.range_requests drop constraint range_requests_store_id_fkey;
alter table app.reviews drop constraint reviews_store_id_fkey;

create temporary table store_numbers on commit drop as
select id as old_id, row_number() over (order by created_at, id)::text as new_id from app.stores;

update app.products x set owner_store_id = n.new_id from store_numbers n where x.owner_store_id = n.old_id;
update app.store_products x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.cart_items x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.carts x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.favourite_stores x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.orders x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.store_applications x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.range_requests x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
update app.reviews x set store_id = n.new_id from store_numbers n where x.store_id = n.old_id;
-- The admin log keeps ids as text; its store entries must still lead to the right store.
update app.admin_audit_log x set target_id = n.new_id from store_numbers n where x.target_type = 'store' and x.target_id = n.old_id;
update app.admin_audit_log x set details = jsonb_set(x.details, '{storeId}', to_jsonb(n.new_id)) from store_numbers n where x.details ->> 'storeId' = n.old_id;
update app.stores x set id = n.new_id from store_numbers n where x.id = n.old_id;

alter table app.stores alter column id type integer using id::integer;
alter table app.products alter column owner_store_id type integer using owner_store_id::integer;
alter table app.store_products alter column store_id type integer using store_id::integer;
alter table app.cart_items alter column store_id type integer using store_id::integer;
alter table app.carts alter column store_id type integer using store_id::integer;
alter table app.favourite_stores alter column store_id type integer using store_id::integer;
alter table app.orders alter column store_id type integer using store_id::integer;
alter table app.store_applications alter column store_id type integer using store_id::integer;
alter table app.range_requests alter column store_id type integer using store_id::integer;
alter table app.reviews alter column store_id type integer using store_id::integer;

-- The database gives out the numbers; an id typed by hand is refused.
alter table app.stores alter column id add generated always as identity;
select setval(pg_get_serial_sequence('app.stores', 'id'), (select coalesce(max(id), 0) + 1 from app.stores), false);
drop sequence app.store_number_seq;

alter table app.products add constraint products_owner_store_id_fkey foreign key (owner_store_id) references app.stores (id) on delete cascade;
alter table app.store_products add constraint store_products_store_id_fkey foreign key (store_id) references app.stores (id) on delete cascade;
alter table app.carts add constraint carts_store_id_fkey foreign key (store_id) references app.stores (id) on delete cascade;
alter table app.cart_items add constraint cart_items_user_id_store_id_fkey foreign key (user_id, store_id) references app.carts (user_id, store_id) on delete cascade;
alter table app.favourite_stores add constraint favourite_stores_store_id_fkey foreign key (store_id) references app.stores (id) on delete cascade;
alter table app.orders add constraint orders_store_id_fkey foreign key (store_id) references app.stores (id);
alter table app.store_applications add constraint store_applications_store_id_fkey foreign key (store_id) references app.stores (id) on delete set null;
alter table app.range_requests add constraint range_requests_store_id_fkey foreign key (store_id) references app.stores (id) on delete cascade;
alter table app.reviews add constraint reviews_store_id_fkey foreign key (store_id) references app.stores (id) on delete cascade;

create view app.store_status with (security_invoker = true) as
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

create view app.listings with (security_invoker = true) as
select sp.id, sp.store_id, sp.product_id, sp.price, coalesce(sp.mrp, p.mrp) as mrp, sp.stock, sp.low_stock_threshold,
       sp.is_active, sp.deleted_at, sp.created_at,
       p.name, p.brand, p.unit_label, p.description, p.subcategory, p.image_url, p.category_id,
       c.name as category_name, c.sort_order as category_order,
       p.owner_store_id is not null as is_custom,
       p.blocked_at is not null as is_blocked,
       (sp.deleted_at is not null or p.deleted_at is not null) as is_removed,
       (sp.is_active and sp.deleted_at is null and p.blocked_at is null and p.deleted_at is null and c.is_active) as is_sellable,
       p.variant_group_id, p.variant_position,
       coalesce(p.variant_group_id, p.id) as family_id -- the same for every size of one product
from app.store_products sp
join app.products p on p.id = sp.product_id
join app.categories c on c.id = p.category_id;

create view app.shopkeepers with (security_invoker = true) as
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
comment on view app.shopkeepers is 'Shopkeepers only (from app.users), with their store. Read-only list.';

revoke all on app.store_status, app.listings, app.shopkeepers from public;
