-- =============================================================================
-- BazarOS · Product photo storage verification (migration 011): who can add, list and delete photos, tenant
-- isolation, file names and the plan lock. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_product_photos.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-0000000000a1', 'p11-owner@test.local',   'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000a2', 'p11-other@test.local',   'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000a3', 'p11-manager@test.local', 'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000a4', 'p11-cashier@test.local', 'authenticated', 'authenticated', now(), '{}');
select bz_test.put('owner', 'f0000000-0000-4000-8000-0000000000a1');
select bz_test.put('other', 'f0000000-0000-4000-8000-0000000000a2');
select bz_test.put('manager', 'f0000000-0000-4000-8000-0000000000a3');
select bz_test.put('cashier', 'f0000000-0000-4000-8000-0000000000a4');

select bz_test.login(bz_test.id('owner'));
select bz_test.put('biz', (public.create_business_workspace('P11 Shop', 'retail') ->> 'business_id')::uuid);
select bz_test.login(bz_test.id('other'));
select bz_test.put('biz2', (public.create_business_workspace('P11 Other', 'retail') ->> 'business_id')::uuid);

select bz_test.as_admin();
update app_private.plan_lock set enabled_at = null;
select bz_test.add_member(bz_test.id('biz'), bz_test.id('manager'), 'manager');
select bz_test.add_member(bz_test.id('biz'), bz_test.id('cashier'), 'cashier');
insert into storage.buckets (id, name) values ('p11-other-bucket', 'p11-other-bucket');

-- An upload as text, so throws() can run it
create function bz_test.put_file(p_folder text, p_file text, p_bucket text default 'bazaros-products') returns text language sql as $$
  select format('insert into storage.objects (bucket_id, name) values (%L, %L)', p_bucket, p_folder || '/' || p_file) $$;
create function bz_test.photos() returns bigint language sql as $$
  select count(*) from storage.objects where bucket_id = 'bazaros-products' $$;
grant execute on all functions in schema bz_test to authenticated, anon;

select bz_test.ok((select public and file_size_limit = 1048576 and allowed_mime_types = array['image/webp', 'image/jpeg']
  from storage.buckets where id = 'bazaros-products'), 'the bucket is public to read, 1 MB, WebP or JPEG only');

-- 1. Adding
select bz_test.login(bz_test.id('owner'));
do $$ begin execute bz_test.put_file(bz_test.id('biz')::text, '11111111-1111-4111-8111-111111111111.webp'); end $$;
select bz_test.login(bz_test.id('manager'));
do $$ begin execute bz_test.put_file(bz_test.id('biz')::text, '22222222-2222-4222-8222-222222222222.jpg'); end $$;
select bz_test.eq(bz_test.photos(), 2, 'the owner and a manager can add photos');
select bz_test.login(bz_test.id('cashier'));
select bz_test.throws(bz_test.put_file(bz_test.id('biz')::text, '33333333-3333-4333-8333-333333333333.webp'), 'row-level security', 'a cashier cannot add a photo');
select bz_test.login(bz_test.id('other'));
select bz_test.throws(bz_test.put_file(bz_test.id('biz')::text, '33333333-3333-4333-8333-333333333333.webp'), 'row-level security', 'another shop''s owner cannot add a photo here');
select bz_test.login(bz_test.id('owner'));
select bz_test.throws(bz_test.put_file(bz_test.id('biz')::text, 'photo.svg'), 'row-level security', 'other file names are refused');
select bz_test.throws(bz_test.put_file('not-a-shop', '33333333-3333-4333-8333-333333333333.webp'), 'row-level security', 'a folder that is not a shop is refused, without a cast error');
select bz_test.throws(bz_test.put_file(bz_test.id('biz')::text, '33333333-3333-4333-8333-333333333333.webp', 'p11-other-bucket'), 'row-level security', 'these policies open no other bucket');

-- 2. Listing and deleting
select bz_test.login(bz_test.id('cashier'));
select bz_test.eq(bz_test.photos(), 2, 'a cashier can list the shop''s photos');
select bz_test.login(bz_test.id('other'));
select bz_test.eq(bz_test.photos(), 0, 'another shop cannot list them');
select bz_test.as_admin();
create function bz_test.wipe() returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('storage.allow_delete_query', 'true', true);   -- Supabase blocks direct SQL deletes otherwise
  delete from storage.objects where bucket_id = 'bazaros-products';
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function bz_test.wipe() to authenticated;
select bz_test.login(bz_test.id('other'));
select bz_test.eq(bz_test.wipe(), 0, 'another shop cannot delete them');
select bz_test.login(bz_test.id('cashier'));
select bz_test.eq(bz_test.wipe(), 0, 'a cashier cannot delete them');

-- 3. Plan lock
select bz_test.as_admin();
update app_private.plan_lock set enabled_at = now() - interval '30 days';
update public.subscriptions set status = 'trialing', trial_ends_at = now() - interval '20 days', current_period_end = null
  where business_id = bz_test.id('biz');
select bz_test.login(bz_test.id('owner'));
select bz_test.throws(bz_test.put_file(bz_test.id('biz')::text, '33333333-3333-4333-8333-333333333333.webp'), 'row-level security', 'a locked shop cannot add a photo');
select bz_test.eq(bz_test.wipe(), 0, 'a locked shop cannot delete a photo');
select bz_test.eq(bz_test.photos(), 2, 'a locked shop still sees its photos');
select bz_test.as_admin();
update app_private.plan_lock set enabled_at = null;
select bz_test.login(bz_test.id('manager'));
select bz_test.eq(bz_test.wipe(), 2, 'a manager can delete photos');

select bz_test.as_admin();
rollback;
