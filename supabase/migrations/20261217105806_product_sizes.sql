-- Products sold in several sizes (1 kg / 5 kg / 10 kg). Every size stays a product of its own, with its
-- own price and stock, so carts, orders, stock history and refunds work per size without changes.
-- The sizes of one product share a group: the id of the size that was added first.
alter table app.products
  add column variant_group_id text references app.products (id) on delete cascade,
  add column variant_position smallint not null default 0,
  add constraint products_sizes_shop_only check (variant_group_id is null or owner_store_id is not null); -- the shared catalogue has no groups

-- Two sizes of one product can't have the same name. Also finds a product's sizes.
create unique index products_variant_group_idx on app.products (variant_group_id, lower(unit_label)) where variant_group_id is not null and deleted_at is null;
-- For the foreign key: covers removed sizes too.
create index products_variant_group_fk_idx on app.products (variant_group_id) where variant_group_id is not null;

create or replace view app.listings with (security_invoker = true) as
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
