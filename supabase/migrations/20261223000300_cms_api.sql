-- =====================================================================
-- Rupantorsoft CMS: the API (public.cms_* functions)
--
-- These are the only way in from the browser. Each one runs as its owner
-- and starts by checking the caller's role with cms.authorize.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Signing in
-- ---------------------------------------------------------------------

-- Who am I? Also turns an invitation into a membership on the first visit.
create or replace function public.cms_me() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member cms.members;
  v_settings cms.settings;
begin
  if auth.uid() is null then
    perform cms.fail('not_member', '42501');
  end if;

  -- Only a confirmed email proves that this account belongs to the invited person.
  update cms.members m
     set user_id = u.id, status = 'active', updated_at = now()
    from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null
     and m.email = lower(u.email) and m.user_id is null and m.status in ('invited', 'active')
     and not exists (select 1 from cms.members x where x.user_id = u.id)
  returning m.* into v_member;
  if found then
    perform cms.log(v_member, 'user.join', 'user', v_member.id::text, v_member.name);
  end if;

  v_member := cms.actor();
  if v_member.id is null then
    return jsonb_build_object('member', null, 'inactive',
      exists (select 1 from cms.members m where m.user_id = auth.uid() and m.status = 'inactive'));
  end if;
  update cms.members set last_seen_at = now() where id = v_member.id;
  select * into v_settings from cms.settings;

  return jsonb_build_object(
    'member', jsonb_build_object('id', v_member.id, 'name', v_member.name, 'email', v_member.email, 'role', v_member.role),
    'permissions', (select jsonb_agg(jsonb_build_object('resource', p.resource, 'action', p.action, 'scope', p.scope))
                      from cms.role_permissions p where p.role = v_member.role),
    'settings', jsonb_build_object('publishing_enabled', v_settings.publishing_enabled,
      'client_access_enabled', v_settings.client_access_enabled, 'usd_to_bdt', v_settings.usd_to_bdt)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------

create or replace function public.cms_content_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
begin
  return (
    select coalesce(jsonb_agg(cms.content_json(c, v_actor, false) order by c.updated_at desc, c.id), '[]')
      from cms.content c
     where cms.allowed(v_actor, 'content', 'read', c.author_id)
       and (c.deleted_at is null or cms.allowed(v_actor, 'content', 'delete', c.author_id))
  );
end;
$$;

-- Locks and returns an item the caller may read. Unknown and unreadable look the same.
create or replace function cms.find_content(p_id uuid, p_actor cms.members) returns cms.content
language plpgsql set search_path = '' as $$
declare
  v_item cms.content;
begin
  select * into v_item from cms.content where id = p_id for update;
  if not found or not cms.allowed(p_actor, 'content', 'read', v_item.author_id)
     or (v_item.deleted_at is not null and not cms.allowed(p_actor, 'content', 'delete', v_item.author_id)) then
    perform cms.fail('not_found', 'P0002');
  end if;
  return v_item;
end;
$$;

create or replace function public.cms_content_get(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
begin
  return cms.content_json(cms.find_content(p_id, v_actor), v_actor, true);
end;
$$;

-- Creates an item (p_id null) or saves the working copy. p_revision is the revision the
-- editor was opened with: if someone saved in between, the call fails instead of overwriting.
create or replace function public.cms_content_save(p_id uuid, p_item jsonb, p_revision integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', case when p_id is null then 'create' else 'update' end);
  v_old cms.content;
  v_new cms.content;
  v_terms uuid[];
begin
  if p_item is null or jsonb_typeof(p_item) <> 'object' then
    perform cms.fail('invalid_field');
  end if;

  if p_id is null then
    v_new.id := gen_random_uuid();
    v_new.type := p_item ->> 'type';
    v_new.status := 'draft';
    v_new.author_id := v_actor.id;
    v_new.revision := 1;
    if v_new.type is null or v_new.type not in ('page', 'post', 'case_study', 'pricing') then
      perform cms.fail('invalid_field');
    end if;
  else
    v_old := cms.find_content(p_id, v_actor);
    perform cms.authorize('content', 'update', v_old.author_id);
    if not (cms.can(v_old, v_actor) ->> 'edit')::boolean then
      perform cms.fail('wrong_status');
    end if;
    if p_revision is distinct from v_old.revision then
      perform cms.fail('conflict');
    end if;
    v_new := v_old;
  end if;

  v_new.title := trim(coalesce(p_item ->> 'title', ''));
  v_new.slug := trim(coalesce(p_item ->> 'slug', ''));
  v_new.excerpt := trim(coalesce(p_item ->> 'excerpt', ''));
  v_new.body := coalesce(p_item ->> 'body', '');
  v_new.visibility := coalesce(p_item ->> 'visibility', 'public');
  v_new.data := cms.clean_data(v_new.type, coalesce(p_item -> 'data', '{}'));

  if v_new.title = '' or char_length(v_new.title) > 200 then
    perform cms.fail('invalid_title');
  elsif v_new.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_new.slug) > 100 then
    perform cms.fail('invalid_slug');
  elsif char_length(v_new.excerpt) > 500 or char_length(v_new.body) > 100000 then
    perform cms.fail('too_long');
  elsif v_new.visibility not in ('public', 'authenticated', 'client') then
    perform cms.fail('invalid_field');
  elsif v_old.published_at is not null and v_new.slug <> v_old.slug then
    perform cms.fail('slug_locked');
  end if;

  if jsonb_typeof(coalesce(p_item -> 'term_ids', '[]')) <> 'array' then
    perform cms.fail('invalid_field');
  end if;
  select coalesce(array_agg(t.id order by t.id), '{}') into v_terms
    from cms.terms t where t.id::text in (select jsonb_array_elements_text(coalesce(p_item -> 'term_ids', '[]')));
  v_new.term_ids := v_terms;

  -- Nothing changed: no new version and no log entry.
  if p_id is not null and (v_new.title, v_new.slug, v_new.excerpt, v_new.body, v_new.visibility, v_new.data, v_new.term_ids)
     = (v_old.title, v_old.slug, v_old.excerpt, v_old.body, v_old.visibility, v_old.data, v_old.term_ids) then
    return cms.content_json(v_old, v_actor, true);
  end if;

  begin
    if p_id is null then
      insert into cms.content (id, type, slug, title, excerpt, body, data, visibility, term_ids, author_id, updated_by)
      values (v_new.id, v_new.type, v_new.slug, v_new.title, v_new.excerpt, v_new.body, v_new.data, v_new.visibility,
              v_new.term_ids, v_actor.id, v_actor.id)
      returning * into v_new;
    else
      -- Editing a published item starts a new draft; the live version stays up until the next approval.
      update cms.content
         set slug = v_new.slug, title = v_new.title, excerpt = v_new.excerpt, body = v_new.body, data = v_new.data,
             visibility = v_new.visibility, term_ids = v_new.term_ids, updated_by = v_actor.id, updated_at = now(),
             revision = revision + 1, status = case when status = 'published' then 'draft' else status end
       where id = p_id
      returning * into v_new;
    end if;
  exception when unique_violation then
    perform cms.fail('slug_taken');
  end;

  perform cms.snapshot(v_new, v_actor, 'save', false);
  perform cms.log(v_actor, case when p_id is null then 'content.create' else 'content.update' end, v_new.type, v_new.id::text, v_new.title);
  return cms.content_json(v_new, v_actor, true);
end;
$$;

-- Moves an item through the workflow: submit, withdraw, request_changes, publish, unpublish,
-- share_preview, unshare_preview, delete, restore.
create or replace function public.cms_content_action(p_id uuid, p_action text, p_revision integer, p_note text default '') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
  v_item cms.content;
  v_note text := left(trim(coalesce(p_note, '')), 1000);
  v_needs text;
  v_version integer;
begin
  v_needs := case
    when p_action in ('submit', 'withdraw') then 'update'
    when p_action in ('request_changes', 'publish', 'unpublish', 'share_preview', 'unshare_preview') then 'publish'
    when p_action in ('delete', 'restore') then 'delete' end;
  if v_needs is null then
    perform cms.fail('invalid_field');
  end if;

  v_item := cms.find_content(p_id, v_actor);
  perform cms.authorize('content', v_needs, v_item.author_id);
  if p_revision is distinct from v_item.revision then
    perform cms.fail('conflict');
  end if;
  if not (cms.can(v_item, v_actor) ->> p_action)::boolean then
    perform cms.fail('wrong_status');
  end if;
  if p_action = 'request_changes' and v_note = '' then
    perform cms.fail('note_required');
  end if;

  if p_action = 'publish' then
    if not (select s.publishing_enabled from cms.settings s) then
      perform cms.fail('publishing_paused');
    end if;
    v_version := cms.snapshot(v_item, v_actor, 'publish', true);
  end if;

  begin
    update cms.content c set
      status = case p_action
        when 'submit' then 'review'
        when 'publish' then 'published'
        when 'withdraw' then 'draft'
        when 'request_changes' then 'draft'
        when 'delete' then 'draft'
        when 'unpublish' then case when c.status = 'published' then 'draft' else c.status end
        else c.status end,
      review_note = case when p_action = 'request_changes' then v_note
        when p_action in ('submit', 'publish') then '' else c.review_note end,
      live_version = case when p_action = 'publish' then v_version
        when p_action in ('unpublish', 'delete') then null else c.live_version end,
      published_at = case when p_action = 'publish' then now() else c.published_at end,
      preview_shared = case when p_action = 'share_preview' then true
        when p_action in ('unshare_preview', 'delete') then false else c.preview_shared end,
      deleted_at = case when p_action = 'delete' then now() when p_action = 'restore' then null else c.deleted_at end,
      revision = c.revision + 1,
      updated_at = now(),
      updated_by = v_actor.id
    where c.id = p_id
    returning * into v_item;
  exception when unique_violation then
    perform cms.fail('slug_taken');
  end;

  perform cms.log(v_actor, 'content.' || p_action, v_item.type, v_item.id::text, v_item.title,
    jsonb_build_object('note', nullif(v_note, ''), 'version', v_version));
  return cms.content_json(v_item, v_actor, true);
end;
$$;

create or replace function public.cms_versions(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'read');
  v_item cms.content := cms.find_content(p_id, v_actor);
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'version_no', v.version_no, 'kind', v.kind, 'approved', v.approved, 'live', v.version_no = v_item.live_version,
        'title', v.title, 'excerpt', v.excerpt, 'body', v.body, 'visibility', v.visibility,
        'created_by', m.name, 'created_at', v.created_at) order by v.version_no desc), '[]')
      from cms.versions v join cms.members m on m.id = v.created_by
     where v.content_id = p_id
  );
end;
$$;

-- Restores an old version as a new one. When the item is live and the old version had been
-- approved before, the restored version goes live at once; otherwise it becomes a draft.
create or replace function public.cms_rollback(p_id uuid, p_version integer, p_revision integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('content', 'update');
  v_item cms.content := cms.find_content(p_id, v_actor);
  v_old cms.versions;
  v_live boolean;
  v_version integer;
begin
  perform cms.authorize('content', 'update', v_item.author_id);
  if p_revision is distinct from v_item.revision then
    perform cms.fail('conflict');
  end if;
  if not (cms.can(v_item, v_actor) ->> 'rollback')::boolean then
    perform cms.fail('wrong_status');
  end if;
  select * into v_old from cms.versions where content_id = p_id and version_no = p_version;
  if not found then
    perform cms.fail('not_found', 'P0002');
  end if;

  v_live := v_old.approved and v_item.live_version is not null and cms.allowed(v_actor, 'content', 'publish', v_item.author_id);
  if v_live and not (select s.publishing_enabled from cms.settings s) then
    perform cms.fail('publishing_paused');
  end if;

  update cms.content
     set title = v_old.title, excerpt = v_old.excerpt, body = v_old.body, data = v_old.data, visibility = v_old.visibility,
         term_ids = v_old.term_ids, status = case when v_live then 'published' else 'draft' end,
         updated_by = v_actor.id, updated_at = now(), revision = revision + 1
   where id = p_id
  returning * into v_item;
  v_version := cms.snapshot(v_item, v_actor, 'rollback', v_live);
  if v_live then
    update cms.content set live_version = v_version, published_at = now() where id = p_id returning * into v_item;
  end if;

  perform cms.log(v_actor, 'content.rollback', v_item.type, v_item.id::text, v_item.title,
    jsonb_build_object('from_version', p_version, 'version', v_version, 'live', v_live));
  return cms.content_json(v_item, v_actor, true);
end;
$$;

-- ---------------------------------------------------------------------
-- Media library and taxonomy
-- ---------------------------------------------------------------------

create or replace function public.cms_library() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cms.authorize('media', 'read');
  perform cms.authorize('taxonomy', 'read');
  return jsonb_build_object(
    'media', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'url', m.url, 'name', m.name, 'alt', m.alt)
                order by m.created_at desc, m.name), '[]') from cms.media m),
    'terms', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'name', t.name,
                'uses', (select count(*) from cms.content c where t.id = any (c.term_ids) and c.deleted_at is null))
                order by t.kind, lower(t.name)), '[]') from cms.terms t)
  );
end;
$$;

create or replace function public.cms_media_save(p_id uuid, p_url text, p_name text, p_alt text default '') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('media', case when p_id is null then 'create' else 'update' end);
  v_id uuid;
begin
  if coalesce(p_url, '') !~ '^(https://[^\s]+|/[^/\\\s][^\s]*)$' or char_length(p_url) > 1000 then
    perform cms.fail('invalid_url');
  elsif char_length(trim(coalesce(p_name, ''))) not between 1 and 120 or char_length(coalesce(p_alt, '')) > 300 then
    perform cms.fail('invalid_name');
  end if;
  begin
    if p_id is null then
      insert into cms.media (url, name, alt, created_by) values (p_url, trim(p_name), trim(coalesce(p_alt, '')), v_actor.id)
      returning id into v_id;
    else
      -- The address stays: content already points at it.
      update cms.media set name = trim(p_name), alt = trim(coalesce(p_alt, '')) where id = p_id returning id into v_id;
    end if;
  exception when unique_violation then
    perform cms.fail('media_exists');
  end;
  if v_id is null then
    perform cms.fail('not_found', 'P0002');
  end if;
  perform cms.log(v_actor, case when p_id is null then 'media.create' else 'media.update' end, 'media', v_id::text, trim(p_name));
end;
$$;

create or replace function public.cms_media_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('media', 'delete');
  v_media cms.media;
begin
  select * into v_media from cms.media where id = p_id for update;
  if not found then
    perform cms.fail('not_found', 'P0002');
  end if;
  if exists (select 1 from cms.content c left join cms.versions v on v.content_id = c.id and v.version_no = c.live_version
              where c.deleted_at is null and (v_media.url in (c.data ->> 'cover_url', v.data ->> 'cover_url')
                 or strpos(c.body, v_media.url) > 0 or strpos(v.body, v_media.url) > 0)) then
    perform cms.fail('media_in_use');
  end if;
  delete from cms.media where id = p_id;
  perform cms.log(v_actor, 'media.delete', 'media', p_id::text, v_media.name);
end;
$$;

create or replace function public.cms_term_save(p_id uuid, p_kind text, p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('taxonomy', case when p_id is null then 'create' else 'update' end);
  v_name text := trim(coalesce(p_name, ''));
  v_id uuid;
begin
  if char_length(v_name) not between 1 and 60 then
    perform cms.fail('invalid_name');
  elsif p_id is null and coalesce(p_kind, '') not in ('category', 'tag') then
    perform cms.fail('invalid_field');
  end if;
  begin
    if p_id is null then
      insert into cms.terms (kind, name) values (p_kind, v_name) returning id into v_id;
    else
      update cms.terms set name = v_name where id = p_id returning id into v_id;
    end if;
  exception when unique_violation then
    perform cms.fail('term_exists');
  end;
  if v_id is null then
    perform cms.fail('not_found', 'P0002');
  end if;
  perform cms.log(v_actor, case when p_id is null then 'term.create' else 'term.update' end, 'term', v_id::text, v_name);
end;
$$;

create or replace function public.cms_term_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('taxonomy', 'delete');
  v_name text;
begin
  delete from cms.terms where id = p_id returning name into v_name;
  if v_name is null then
    perform cms.fail('not_found', 'P0002');
  end if;
  update cms.content set term_ids = array_remove(term_ids, p_id) where p_id = any (term_ids);
  perform cms.log(v_actor, 'term.delete', 'term', p_id::text, v_name);
end;
$$;

-- ---------------------------------------------------------------------
-- Users, roles and settings (Super Admin)
-- ---------------------------------------------------------------------

create or replace function public.cms_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cms.authorize('users', 'read');
  return jsonb_build_object(
    'members', (
      select jsonb_agg(jsonb_build_object('id', m.id, 'email', m.email, 'name', m.name, 'role', m.role, 'status', m.status,
               'last_seen_at', m.last_seen_at, 'created_at', m.created_at,
               'invited_by', (select i.name from cms.members i where i.id = m.invited_by),
               'sessions', (select count(*) from auth.sessions s
                             where s.user_id = m.user_id and (s.not_after is null or s.not_after > now())))
             order by array_position(array['super_admin', 'editor', 'author', 'client'], m.role), m.name)
        from cms.members m),
    'matrix', (
      select jsonb_agg(jsonb_build_object('role', p.role, 'resource', p.resource, 'action', p.action, 'scope', p.scope))
        from cms.role_permissions p)
  );
end;
$$;

-- Signed-in devices of one member, across every Rupantorsoft product (they share one login).
create or replace function public.cms_user_sessions(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cms.authorize('users', 'read');
  return (
    select coalesce(jsonb_agg(jsonb_build_object('user_agent', s.user_agent, 'ip', host(s.ip), 'created_at', s.created_at,
             'last_active_at', coalesce(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at))
             order by coalesce(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at) desc), '[]')
      from auth.sessions s join cms.members m on m.user_id = s.user_id
     where m.id = p_id and (s.not_after is null or s.not_after > now())
  );
end;
$$;

create or replace function public.cms_user_invite(p_email text, p_name text, p_role text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('users', 'create');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_member cms.members;
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    perform cms.fail('invalid_email');
  elsif char_length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    perform cms.fail('invalid_name');
  elsif coalesce(p_role, '') not in ('super_admin', 'editor', 'author', 'client') then
    perform cms.fail('invalid_field');
  end if;
  begin
    insert into cms.members (email, name, role, invited_by) values (v_email, trim(p_name), p_role, v_actor.id) returning * into v_member;
  exception when unique_violation then
    perform cms.fail('member_exists');
  end;
  perform cms.log(v_actor, 'user.invite', 'user', v_member.id::text, v_member.name, jsonb_build_object('role', p_role));
end;
$$;

-- Changes a role, or activates / deactivates an account. Takes effect on the member's next request.
create or replace function public.cms_user_update(p_id uuid, p_role text default null, p_active boolean default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members;
  v_member cms.members;
begin
  -- One change at a time, and check the caller after the wait: two Super Admins demoting each
  -- other at the same moment must not leave the CMS without one.
  perform pg_advisory_xact_lock(hashtext('cms.members'));
  v_actor := cms.authorize('users', 'update');
  if p_active is false then
    perform cms.authorize('users', 'delete');
  end if;

  select * into v_member from cms.members where id = p_id for update;
  if not found then
    perform cms.fail('not_found', 'P0002');
  elsif v_member.id = v_actor.id then
    perform cms.fail('own_account', '42501');
  elsif p_role is not null and p_role not in ('super_admin', 'editor', 'author', 'client') then
    perform cms.fail('invalid_field');
  end if;

  if p_role is not null and p_role <> v_member.role then
    update cms.members set role = p_role, updated_at = now() where id = p_id;
    perform cms.log(v_actor, 'user.role', 'user', p_id::text, v_member.name, jsonb_build_object('from', v_member.role, 'to', p_role));
  end if;
  if p_active is not null and p_active <> (v_member.status <> 'inactive') then
    update cms.members
       set status = case when not p_active then 'inactive' when user_id is null then 'invited' else 'active' end, updated_at = now()
     where id = p_id;
    perform cms.log(v_actor, case when p_active then 'user.activate' else 'user.deactivate' end, 'user', p_id::text, v_member.name);
  end if;
end;
$$;

create or replace function public.cms_settings_save(p_settings jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor cms.members := cms.authorize('settings', 'update');
  v_old cms.settings;
  v_new cms.settings;
begin
  if jsonb_typeof(p_settings -> 'publishing_enabled') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'client_access_enabled') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'usd_to_bdt') is distinct from 'number'
     or (p_settings ->> 'usd_to_bdt')::numeric not between 0.01 and 99999 then
    perform cms.fail('invalid_field');
  end if;
  select * into v_old from cms.settings for update;
  update cms.settings
     set publishing_enabled = (p_settings ->> 'publishing_enabled')::boolean,
         client_access_enabled = (p_settings ->> 'client_access_enabled')::boolean,
         usd_to_bdt = (p_settings ->> 'usd_to_bdt')::numeric,
         updated_at = now()
  returning * into v_new;
  if (v_old.publishing_enabled, v_old.client_access_enabled, v_old.usd_to_bdt)
     is distinct from (v_new.publishing_enabled, v_new.client_access_enabled, v_new.usd_to_bdt) then
    perform cms.log(v_actor, 'settings.update', 'settings', 'settings', 'settings',
      jsonb_build_object('publishing_enabled', v_new.publishing_enabled, 'client_access_enabled', v_new.client_access_enabled,
        'usd_to_bdt', v_new.usd_to_bdt));
  end if;
end;
$$;

create or replace function public.cms_audit(p_before bigint default null, p_group text default null, p_search text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  perform cms.authorize('audit', 'read');
  return (
    select coalesce(jsonb_agg(to_jsonb(a) order by a.id desc), '[]') from (
      select l.id, l.at, l.actor_name, l.actor_role, l.action, l.entity, l.label, l.details
        from cms.audit_log l
       where (p_before is null or l.id < p_before)
         and (p_group is null or split_part(l.action, '.', 1) = p_group)
         and (v_search = '' or strpos(lower(l.label), v_search) > 0 or strpos(lower(l.actor_name), v_search) > 0)
       order by l.id desc
       limit 50) a
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Reading published content (/content/ and the client portal)
-- ---------------------------------------------------------------------

-- The caller as a reader: null when they are not a member, or a client while client access is off.
create or replace function cms.reader() returns cms.members
language sql stable set search_path = '' as $$
  select m from cms.members m
   where m.id = (cms.actor()).id
     and (m.role <> 'client' or (select s.client_access_enabled from cms.settings s));
$$;

create or replace function cms.may_view(p_visibility text, p_reader cms.members) returns boolean
language sql stable set search_path = '' as $$
  select case p_visibility
    when 'public' then true
    when 'authenticated' then auth.uid() is not null
    when 'client' then (p_reader).id is not null
    else false end;
$$;

-- Fills in the BDT price from the exchange rate when a tier only has a USD price.
create or replace function cms.priced(p_data jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when p_data ? 'price_usd' and not p_data ? 'price_bdt'
    then p_data || jsonb_build_object('price_bdt', round((p_data ->> 'price_usd')::numeric * (select s.usd_to_bdt from cms.settings s)))
    else p_data end;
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
         where v.content_id = c.id and v.version_no = c.live_version and cms.may_view(v.visibility, v_reader)
        union all
        select c.title, c.excerpt, c.visibility, c.data, true, c.updated_at
         where c.preview_shared and c.status <> 'published' and v_reader.id is not null
      ) x
     where c.deleted_at is null
  );
end;
$$;

-- One item. A gated one answers { gate: 'login' | 'client' } and nothing about its content.
create or replace function public.cms_read(p_type text, p_slug text, p_preview boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_reader cms.members := cms.reader();
  v_item cms.content;
  v_version cms.versions;
begin
  select * into v_item from cms.content where type = p_type and slug = p_slug and deleted_at is null;

  if p_preview then
    -- Staff who can read the draft, or any member once an approver shared it. Others learn nothing.
    if v_item.id is null or v_reader.id is null
       or not (v_item.preview_shared or cms.allowed(v_reader, 'content', 'read', v_item.author_id)) then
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
    elsif not cms.may_view(v_version.visibility, v_reader) then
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

-- ---------------------------------------------------------------------
-- Grants: signed-in accounts may call the API, visitors only the two readers.
-- ---------------------------------------------------------------------

revoke all on all functions in schema cms from public;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'cms\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
grant execute on function public.cms_read_list() to anon;
grant execute on function public.cms_read(text, text, boolean) to anon;

-- Make the new functions visible to the API right away.
notify pgrst, 'reload schema';
