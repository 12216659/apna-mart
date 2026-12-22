-- hosted-only
-- Photos may now be up to 5 MB (was 1 MB). Matches MAX_IMAGE_BYTES in functions/api/lib.js.
update storage.buckets
set file_size_limit = 5242880
where id = 'images';
