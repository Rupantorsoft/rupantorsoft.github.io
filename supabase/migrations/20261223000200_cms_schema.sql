-- =====================================================================
-- Rupantorsoft CMS: tables, role permissions and internal helpers
--
-- Everything lives in the "cms" schema, which the Supabase API does not
-- expose. The browser can only reach it through the public.cms_* functions
-- in the next migration, and each of those checks the caller's role here.
-- =====================================================================

create schema if not exists cms;

-- ---------------------------------------------------------------------
-- People and permissions
-- ---------------------------------------------------------------------

-- A member is a Rupantorsoft account (auth.users) with a CMS role. An invited
-- person has no user_id until they sign in with the same, confirmed email.
create table cms.members (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references auth.users (id) on delete set null,
  email        text not null unique check (email = lower(trim(email)) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  name         text not null check (char_length(name) between 1 and 120),
  role         text not null check (role in ('super_admin', 'editor', 'author', 'client')),
  status       text not null default 'invited' check (status in ('invited', 'active', 'inactive')),
  invited_by   uuid references cms.members (id),
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- The permission matrix. Both the checks below and the matrix shown in /admin/ read this table.
-- scope: any = every item, own = only items the member wrote, published = live items they may see.
create table cms.role_permissions (
  role     text not null check (role in ('super_admin', 'editor', 'author', 'client')),
  resource text not null check (resource in ('content', 'media', 'taxonomy', 'users', 'settings', 'audit')),
  action   text not null check (action in ('create', 'read', 'update', 'delete', 'publish')),
  scope    text not null default 'any' check (scope in ('any', 'own', 'published')),
  primary key (role, resource, action)
);

insert into cms.role_permissions (role, resource, action, scope) values
  ('super_admin', 'content',  'create',  'any'),
  ('super_admin', 'content',  'read',    'any'),
  ('super_admin', 'content',  'update',  'any'),
  ('super_admin', 'content',  'delete',  'any'),
  ('super_admin', 'content',  'publish', 'any'),
  ('super_admin', 'media',    'create',  'any'),
  ('super_admin', 'media',    'read',    'any'),
  ('super_admin', 'media',    'update',  'any'),
  ('super_admin', 'media',    'delete',  'any'),
  ('super_admin', 'taxonomy', 'create',  'any'),
  ('super_admin', 'taxonomy', 'read',    'any'),
  ('super_admin', 'taxonomy', 'update',  'any'),
  ('super_admin', 'taxonomy', 'delete',  'any'),
  ('super_admin', 'users',    'create',  'any'),
  ('super_admin', 'users',    'read',    'any'),
  ('super_admin', 'users',    'update',  'any'),
  ('super_admin', 'users',    'delete',  'any'),
  ('super_admin', 'settings', 'read',    'any'),
  ('super_admin', 'settings', 'update',  'any'),
  ('super_admin', 'audit',    'read',    'any'),
  ('editor',      'content',  'create',  'any'),
  ('editor',      'content',  'read',    'any'),
  ('editor',      'content',  'update',  'any'),
  ('editor',      'content',  'publish', 'any'),
  ('editor',      'media',    'create',  'any'),
  ('editor',      'media',    'read',    'any'),
  ('editor',      'media',    'update',  'any'),
  ('editor',      'media',    'delete',  'any'),
  ('editor',      'taxonomy', 'create',  'any'),
  ('editor',      'taxonomy', 'read',    'any'),
  ('editor',      'taxonomy', 'update',  'any'),
  ('editor',      'taxonomy', 'delete',  'any'),
  ('author',      'content',  'create',  'own'),
  ('author',      'content',  'read',    'own'),
  ('author',      'content',  'update',  'own'),
  ('author',      'media',    'read',    'any'),
  ('author',      'taxonomy', 'read',    'any'),
  ('client',      'content',  'read',    'published');

-- Single-row settings table (id is always true).
create table cms.settings (
  id                    boolean primary key default true check (id),
  publishing_enabled    boolean not null default true,
  client_access_enabled boolean not null default true,
  usd_to_bdt            numeric(10, 4) not null default 125 check (usd_to_bdt > 0 and usd_to_bdt < 100000),
  updated_at            timestamptz not null default now()
);
insert into cms.settings default values;

-- ---------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------

create table cms.terms (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('category', 'tag')),
  name       text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index terms_kind_name on cms.terms (kind, lower(name));

create table cms.media (
  id         uuid primary key default gen_random_uuid(),
  -- A path on this site or an https address, so a javascript: link can never get in.
  url        text not null unique check (char_length(url) <= 1000 and url ~ '^(https://[^\s]+|/[^/\\\s][^\s]*)$'),
  name       text not null check (char_length(name) between 1 and 120),
  alt        text not null default '' check (char_length(alt) <= 300),
  created_by uuid references cms.members (id),
  created_at timestamptz not null default now()
);

-- The working copy. Visitors never see it: they get the snapshot in live_version.
create table cms.content (
  id             uuid primary key default gen_random_uuid(),
  type           text not null check (type in ('page', 'post', 'case_study', 'pricing')),
  slug           text not null check (char_length(slug) <= 100 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title          text not null check (char_length(title) between 1 and 200),
  excerpt        text not null default '' check (char_length(excerpt) <= 500),
  body           text not null default '' check (char_length(body) <= 100000),
  data           jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  visibility     text not null default 'public' check (visibility in ('public', 'authenticated', 'client')),
  term_ids       uuid[] not null default '{}',
  status         text not null default 'draft' check (status in ('draft', 'review', 'published')),
  review_note    text not null default '',
  -- Lets clients read the working copy before it is published (staging preview).
  preview_shared boolean not null default false,
  author_id      uuid not null references cms.members (id),
  updated_by     uuid not null references cms.members (id),
  revision       integer not null default 1,
  live_version   integer,
  published_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create unique index content_type_slug on cms.content (type, slug) where deleted_at is null;
create index content_author on cms.content (author_id);

create table cms.versions (
  content_id uuid not null references cms.content (id) on delete cascade,
  version_no integer not null,
  kind       text not null check (kind in ('save', 'publish', 'rollback')),
  -- True when an approver put exactly this version live. Rolling back to it needs no second review.
  approved   boolean not null default false,
  title      text not null,
  excerpt    text not null,
  body       text not null,
  data       jsonb not null,
  visibility text not null,
  term_ids   uuid[] not null,
  created_by uuid not null references cms.members (id),
  created_at timestamptz not null default now(),
  primary key (content_id, version_no)
);
alter table cms.content add constraint content_live_version
  foreign key (id, live_version) references cms.versions (content_id, version_no);

-- ---------------------------------------------------------------------
-- Audit log (append only)
-- ---------------------------------------------------------------------

create table cms.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  -- Name and role as they were at the time, so later changes do not rewrite history.
  actor_id   uuid not null,
  actor_name text not null,
  actor_role text not null,
  action     text not null,
  entity     text not null,
  entity_id  text not null,
  label      text not null,
  details    jsonb not null default '{}'
);

create or replace function cms.audit_is_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'audit_append_only' using errcode = '42501';
end;
$$;
create trigger audit_append_only before update or delete or truncate on cms.audit_log
  for each statement execute function cms.audit_is_append_only();

-- Second line of defence: even if the schema were exposed one day, no row is readable.
alter table cms.members          enable row level security;
alter table cms.role_permissions enable row level security;
alter table cms.settings         enable row level security;
alter table cms.terms            enable row level security;
alter table cms.media            enable row level security;
alter table cms.content          enable row level security;
alter table cms.versions         enable row level security;
alter table cms.audit_log        enable row level security;

-- ---------------------------------------------------------------------
-- Internal helpers. Errors carry a short key (for example "forbidden")
-- that assets/js/cms/api.js turns into a message.
-- ---------------------------------------------------------------------

create or replace function cms.fail(p_key text, p_code text default 'P0001') returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_key using errcode = p_code;
end;
$$;

-- The caller's active membership, or null.
create or replace function cms.actor() returns cms.members
language sql stable set search_path = '' as $$
  select m from cms.members m where m.user_id = auth.uid() and m.status = 'active';
$$;

create or replace function cms.allowed(p_member cms.members, p_resource text, p_action text, p_owner uuid default null)
returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from cms.role_permissions p
     where p.role = (p_member).role and p.resource = p_resource and p.action = p_action
       and (p.scope = 'any' or (p.scope = 'own' and (p_owner is null or p_owner = (p_member).id)))
  );
$$;

-- Returns the caller, or raises when their role does not allow the action.
create or replace function cms.authorize(p_resource text, p_action text, p_owner uuid default null)
returns cms.members
language plpgsql stable set search_path = '' as $$
declare
  v_member cms.members := cms.actor();
begin
  if v_member.id is null then
    perform cms.fail('not_member', '42501');
  end if;
  if not cms.allowed(v_member, p_resource, p_action, p_owner) then
    perform cms.fail('forbidden', '42501');
  end if;
  return v_member;
end;
$$;

create or replace function cms.log(p_actor cms.members, p_action text, p_entity text, p_id text, p_label text, p_details jsonb default '{}')
returns void
language sql set search_path = '' as $$
  insert into cms.audit_log (actor_id, actor_name, actor_role, action, entity, entity_id, label, details)
  values ((p_actor).id, (p_actor).name, (p_actor).role, p_action, p_entity, p_id, p_label, jsonb_strip_nulls(p_details));
$$;

-- What this member can do with this item right now (role and workflow state together).
-- The API enforces it and the dashboard uses the same answer to show or hide buttons.
create or replace function cms.can(p_item cms.content, p_member cms.members) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_here    boolean := p_item.deleted_at is null;
  v_update  boolean := cms.allowed(p_member, 'content', 'update', p_item.author_id);
  v_publish boolean := cms.allowed(p_member, 'content', 'publish', p_item.author_id);
  v_delete  boolean := cms.allowed(p_member, 'content', 'delete', p_item.author_id);
  -- Without the right to publish, an item can only be edited while it is a draft.
  v_edit    boolean := v_here and v_update and (v_publish or p_item.status = 'draft');
begin
  return jsonb_build_object(
    'edit',            v_edit,
    'submit',          v_here and v_update and p_item.status = 'draft',
    'withdraw',        v_here and v_update and p_item.status = 'review',
    'request_changes', v_here and v_publish and p_item.status = 'review',
    'publish',         v_here and v_publish and p_item.status = 'review',
    'unpublish',       v_here and v_publish and p_item.live_version is not null,
    'share_preview',   v_here and v_publish and not p_item.preview_shared,
    'unshare_preview', v_here and v_publish and p_item.preview_shared,
    'rollback',        v_edit,
    'delete',          v_here and v_delete,
    'restore',         not v_here and v_delete
  );
end;
$$;

create or replace function cms.content_json(p_item cms.content, p_member cms.members, p_full boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', (p_item).id, 'type', (p_item).type, 'slug', (p_item).slug, 'title', (p_item).title,
    'status', (p_item).status, 'visibility', (p_item).visibility, 'review_note', (p_item).review_note,
    'preview_shared', (p_item).preview_shared, 'live_version', (p_item).live_version,
    'published_at', (p_item).published_at, 'updated_at', (p_item).updated_at, 'deleted_at', (p_item).deleted_at,
    'author', (select a.name from cms.members a where a.id = (p_item).author_id),
    'author_id', (p_item).author_id,
    'updated_by', (select u.name from cms.members u where u.id = (p_item).updated_by),
    'revision', (p_item).revision,
    'can', cms.can(p_item, p_member)
  ) || case when p_full then jsonb_build_object(
    'excerpt', (p_item).excerpt, 'body', (p_item).body, 'data', (p_item).data, 'term_ids', to_jsonb((p_item).term_ids)
  ) else '{}'::jsonb end;
$$;

-- Keeps only the fields a content type has, and checks each value.
create or replace function cms.clean_data(p_type text, p_data jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_keys text[] := array['cover_url', 'seo_description'] || case p_type
    when 'case_study' then array['client', 'industry', 'services', 'result', 'live_url']
    when 'pricing' then array['price_usd', 'price_bdt', 'billing', 'features', 'cta_label', 'cta_url', 'highlighted', 'sort_order']
    else array[]::text[] end;
  v_out jsonb := '{}';
  v_key text;
  v_value jsonb;
  v_text text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    perform cms.fail('invalid_field');
  end if;
  foreach v_key in array v_keys loop
    v_value := p_data -> v_key;
    continue when v_value is null or v_value in ('null'::jsonb, '""'::jsonb);
    v_text := p_data ->> v_key;
    if v_key in ('price_usd', 'price_bdt', 'sort_order') then
      if jsonb_typeof(v_value) <> 'number' or v_text::numeric < 0 or v_text::numeric > 1000000000 then
        perform cms.fail('invalid_price');
      end if;
    elsif v_key = 'highlighted' then
      if jsonb_typeof(v_value) <> 'boolean' then
        perform cms.fail('invalid_field');
      end if;
    elsif jsonb_typeof(v_value) <> 'string' or char_length(v_text) > 5000 then
      perform cms.fail('invalid_field');
    elsif v_key = 'billing' and v_text not in ('one_time', 'monthly', 'yearly', 'custom') then
      perform cms.fail('invalid_field');
    elsif v_key in ('cover_url', 'live_url', 'cta_url') and v_text !~ '^(https://[^\s]+|/([^/\\\s][^\s]*)?)$' then
      perform cms.fail('invalid_url');
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_value);
  end loop;
  return v_out;
end;
$$;

-- Copies the working copy into the version history and returns the new version number.
create or replace function cms.snapshot(p_item cms.content, p_actor cms.members, p_kind text, p_approved boolean)
returns integer
language sql set search_path = '' as $$
  insert into cms.versions (content_id, version_no, kind, approved, title, excerpt, body, data, visibility, term_ids, created_by)
  select (p_item).id, coalesce(max(v.version_no), 0) + 1, p_kind, p_approved, (p_item).title, (p_item).excerpt, (p_item).body,
         (p_item).data, (p_item).visibility, (p_item).term_ids, (p_actor).id
    from cms.versions v where v.content_id = (p_item).id
  returning version_no;
$$;

revoke all on schema cms from public;
revoke all on all tables in schema cms from public;
revoke all on all functions in schema cms from public;
