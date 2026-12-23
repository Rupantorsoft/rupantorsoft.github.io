-- =============================================================================
-- BazarOS · 011 · Product photos: one photo per product, shared by its variants
-- =============================================================================
-- public.products.image_url exists since 001 and was never used. It now holds the photo's PATH inside the
-- bucket below ("<business_id>/<random uuid>.webp"), never a full address, so the app only ever shows photos
-- from this bucket. products already lets only the shop's owner and managers write (002), with the plan lock (009).
--
-- The bucket is public to READ: anyone who has a photo's exact address can open it, which lets the browser
-- keep photos and show them at the counter quickly. The addresses are random, and listing files is allowed only
-- to the shop's members. Writing follows the products table: owner or manager of the shop named by the first
-- folder, and not while the shop is locked by its plan.
--
-- A new photo always gets a new name and is never overwritten (no update policy), so a kept copy is never stale.
--
-- Bucket and policy names start with bazaros because the production project is shared with Post Pilot and ReachFlow.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bazaros-products', 'bazaros-products', true, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- CASE, not AND: Postgres may evaluate AND in any order, and other buckets' names are not uuids.
create policy bazaros_products_select on storage.objects
  for select to authenticated
  using (case when bucket_id = 'bazaros-products' and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/'
              then public.is_business_member(split_part(name, '/', 1)::uuid) else false end);

create policy bazaros_products_insert on storage.objects
  for insert to authenticated
  with check (case when bucket_id = 'bazaros-products'
                    and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(webp|jpg)$'
                   then public.has_business_role(split_part(name, '/', 1)::uuid, '{owner,manager}')
                        and not public.bazaros_is_locked(split_part(name, '/', 1)::uuid) else false end);

create policy bazaros_products_delete on storage.objects
  for delete to authenticated
  using (case when bucket_id = 'bazaros-products' and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/'
              then public.has_business_role(split_part(name, '/', 1)::uuid, '{owner,manager}')
                   and not public.bazaros_is_locked(split_part(name, '/', 1)::uuid) else false end);
