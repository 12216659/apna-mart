-- hosted-only
-- Public bucket for product, category and banner pictures. Anyone may view a picture by its address;
-- there are no storage policies, so only the API (service key) can upload, replace or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
