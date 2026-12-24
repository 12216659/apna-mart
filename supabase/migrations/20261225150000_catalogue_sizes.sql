-- A shop can sell a product of the shared catalogue in several sizes too. The catalogue product itself stays
-- as it is (no group: every shop shares it); the sizes a shop adds are products of that shop whose group is
-- the catalogue product. So they show up in that shop only, and Apna Mart's edits and blocks cover them.
drop index app.products_variant_group_idx;
-- Two sizes of one product can't have the same name in one shop; different shops may add the same size.
create unique index products_variant_group_idx on app.products (variant_group_id, owner_store_id, lower(unit_label)) where variant_group_id is not null and deleted_at is null;

create or replace view app.listings with (security_invoker = true) as
select sp.id, sp.store_id, sp.product_id, sp.price, coalesce(sp.mrp, p.mrp) as mrp, sp.stock, sp.low_stock_threshold,
       sp.is_active, sp.deleted_at, sp.created_at,
       p.name, p.brand, p.unit_label, p.description, p.subcategory, p.image_url, p.category_id,
       c.name as category_name, c.sort_order as category_order,
       (p.owner_store_id is not null and (p.variant_group_id is null or g.owner_store_id is not null)) as is_custom, -- false for a shop's size of a catalogue product
       p.blocked_at is not null as is_blocked,
       (sp.deleted_at is not null or p.deleted_at is not null) as is_removed,
       (sp.is_active and sp.deleted_at is null and p.blocked_at is null and p.deleted_at is null and c.is_active) as is_sellable,
       p.variant_group_id, p.variant_position,
       coalesce(p.variant_group_id, p.id) as family_id -- the same for every size of one product
from app.store_products sp
join app.products p on p.id = sp.product_id
join app.categories c on c.id = p.category_id
left join app.products g on g.id = p.variant_group_id;
