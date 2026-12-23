-- =====================================================================
-- Rupantorsoft CMS: per-client access
--
-- A client / partner now opens only the client-only pages and staging
-- previews assigned to them. Until someone assigns a client, no client can
-- open the page. Staff keep the access they had. Runs on top of the two
-- earlier CMS migrations.
-- =====================================================================

create table if not exists cms.client_access (
  content_id uuid not null references cms.content (id) on delete cascade,
  member_id  uuid not null references cms.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (content_id, member_id)
);
create index if not exists client_access_member on cms.client_access (member_id);
alter table cms.client_access enable row level security;
revoke all on cms.client_access from public;

-- Staff: always. A client: only when the item is assigned to them.
create or replace function cms.has_client_access(p_item uuid, p_reader cms.members) returns boolean
language sql stable set search_path = '' as $$
  select (p_reader).id is not null and ((p_reader).role <> 'client' or exists (
    select 1 from cms.client_access a where a.content_id = p_item and a.member_id = (p_reader).id));
$$;

create or replace function cms.may_view(p_item uuid, p_visibility text, p_reader cms.members) returns boolean
language sql stable set search_path = '' as $$
  select case p_visibility
    when 'public' then true
    when 'authenticated' then auth.uid() is not null
    when 'client' then cms.has_client_access(p_item, p_reader)
    else false end;
$$;

-- A shared preview is an unpublished draft, so a client needs the assignment whatever its visibility.
create or replace function cms.may_preview(p_item cms.content, p_reader cms.members) returns boolean
language sql stable set search_path = '' as $$
  select cms.has_client_access((p_item).id, p_reader);
$$;

create or replace function public.cms_read_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_reader cms.members := cms.reader();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object('type', c.type, 'slug', c.slug, 'title', x.title, 'excerpt', x.excerpt,
             'visibility', x.visibility, 'data', cms.priced(x.data), 'preview', x.preview, 'date', x.date)
             order by x.preview, x.date desc), '[]')
      from cms.content c
      cross join lateral (
        select v.title, v.excerpt, v.visibility, v.data, false as preview, c.published_at as date
          from cms.versions v
         where v.content_id = c.id and v.version_no = c.live_version and cms.may_view(c.id, v.visibility, v_reader)
        union all
        select c.title, c.excerpt, c.visibility, c.data, true, c.updated_at
         where c.preview_shared and c.status <> 'published' and cms.may_preview(c, v_reader)
      ) x
     where c.deleted_at is null
  );
end;
$$;

create or replace function public.cms_read(p_type text, p_slug text, p_preview boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_reader cms.members := cms.reader();
  v_item cms.content;
  v_version cms.versions;
begin
  select * into v_item from cms.content where type = p_type and slug = p_slug and deleted_at is null;

  if p_preview then
    -- Staff who can read the draft, and whoever an approver shared it with. Others learn nothing.
    if v_item.id is null or v_reader.id is null
       or not (cms.allowed(v_reader, 'content', 'read', v_item.author_id)
               or (v_item.preview_shared and cms.may_preview(v_item, v_reader))) then
      return jsonb_build_object('gate', 'not_found');
    end if;
    v_version.title := v_item.title;
    v_version.excerpt := v_item.excerpt;
    v_version.body := v_item.body;
    v_version.data := v_item.data;
    v_version.visibility := v_item.visibility;
    v_version.term_ids := v_item.term_ids;
  else
    select * into v_version from cms.versions where content_id = v_item.id and version_no = v_item.live_version;
    if not found then
      return jsonb_build_object('gate', 'not_found');
    elsif not cms.may_view(v_item.id, v_version.visibility, v_reader) then
      return jsonb_build_object('gate', case when auth.uid() is null then 'login' else 'client' end);
    end if;
  end if;

  return jsonb_build_object('item', jsonb_build_object(
    'type', v_item.type, 'slug', v_item.slug, 'title', v_version.title, 'excerpt', v_version.excerpt, 'body', v_version.body,
    'data', cms.priced(v_version.data), 'visibility', v_version.visibility, 'preview', p_preview,
    'author', (select m.name from cms.members m where m.id = v_item.author_id),
    'date', case when p_preview then v_item.updated_at else v_item.published_at end,
    'terms', (select coalesce(jsonb_agg(t.name order by t.kind, lower(t.name)), '[]') from cms.terms t where t.id = any (v_version.term_ids))
  ));
end;
$$;

-- The old rule let every client in. Nothing calls it any more.
drop function if exists cms.may_view(text, cms.members);

-- Every client, and whether they may open this item. For the people who approve content.
create or replace function public.cms_client_access(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
  v_item cms.content := cms.find_content(p_id, v_actor);
begin
  perform cms.authorize('content', 'publish', v_item.author_id);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'email', m.email, 'status', m.status,
             'assigned', a.member_id is not null) order by lower(m.name), m.email), '[]')
      from cms.members m
      left join cms.client_access a on a.member_id = m.id and a.content_id = p_id
     where m.role = 'client' and (m.status <> 'inactive' or a.member_id is not null)
  );
end;
$$;

-- Replaces the list of clients who may open an item. Takes effect at once, without a new version.
create or replace function public.cms_client_access_save(p_id uuid, p_members uuid[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
  v_item cms.content := cms.find_content(p_id, v_actor);
  v_added text;
  v_removed text;
begin
  perform cms.authorize('content', 'publish', v_item.author_id);
  if p_members is null or exists (
    select 1 from unnest(p_members) x (id) left join cms.members m on m.id = x.id and m.role = 'client' where m.id is null
  ) then
    perform cms.fail('invalid_field');
  end if;

  with gone as (
    delete from cms.client_access a using cms.members m
     where a.content_id = p_id and m.id = a.member_id and m.role = 'client' and a.member_id <> all (p_members)
    returning m.name
  ) select string_agg(name, ', ' order by name) into v_removed from gone;
  with fresh as (
    insert into cms.client_access (content_id, member_id) select distinct p_id, x from unnest(p_members) x
    on conflict do nothing returning member_id
  ) select string_agg(m.name, ', ' order by m.name) into v_added from fresh f join cms.members m on m.id = f.member_id;

  if v_added is not null or v_removed is not null then
    perform cms.log(v_actor, 'content.access', v_item.type, v_item.id::text, v_item.title,
      jsonb_build_object('added', v_added, 'removed', v_removed));
  end if;
end;
$$;

-- What one client has been given, for the user directory.
create or replace function public.cms_client_pages(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cms.authorize('users', 'read');
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'type', c.type, 'title', c.title, 'status', c.status,
             'live', c.live_version is not null, 'preview_shared', c.preview_shared) order by lower(c.title)), '[]')
      from cms.client_access a join cms.content c on c.id = a.content_id
     where a.member_id = p_member and c.deleted_at is null
  );
end;
$$;

revoke all on all functions in schema cms from public;
revoke all on function public.cms_client_access(uuid), public.cms_client_access_save(uuid, uuid[]), public.cms_client_pages(uuid) from public, anon;
grant execute on function public.cms_client_access(uuid), public.cms_client_access_save(uuid, uuid[]), public.cms_client_pages(uuid) to authenticated;

notify pgrst, 'reload schema';
