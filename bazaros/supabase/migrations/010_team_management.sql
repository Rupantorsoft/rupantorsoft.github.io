-- =============================================================================
-- BazarOS · 010 · Team management: the shop's owner (shown as "Admin") manages members and their roles
-- =============================================================================
-- Uses the existing public.member_role; no new roles. What changes:
--   1. business_invites: an email + role waiting for that person. No email is sent and no account is made:
--      the person joins when they next sign in (or sign up) with that CONFIRMED email.
--   2. bazaros_team / _invite_member / _set_member_role / _remove_member / _accept_invites.
--   3. Clients can no longer write business_members directly. The old owner policies let the browser
--      add another owner, skip the plan lock and leave nothing in the audit log.
--
-- Rules, checked here and not only in the app:
--   * only an owner of THIS business can add, change or remove; owners and managers can read the list
--   * owners can't be added, changed or removed through these functions, so an owner can't lock
--     themself out (keep_one_owner() from 001 still guards the last one)
--   * writes start with require_role(), so a shop locked by its plan can't change its team
--
-- Names are prefixed bazaros_ because the production database is shared with Post Pilot and ReachFlow.
-- =============================================================================

create table public.business_invites (
  id          uuid primary key default gen_random_uuid(),   -- becomes the member's id when they join
  business_id uuid not null references public.businesses(id) on delete cascade,
  email       text not null check (email = lower(trim(email)) and length(email) between 3 and 254),
  role        public.member_role not null check (role <> 'owner'),
  invited_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (business_id, email)
);
create index business_invites_email on public.business_invites (email);
create trigger business_invites_touch before update on public.business_invites
  for each row execute function app_private.touch_updated_at();
create trigger business_invites_lock_tenant before update on public.business_invites
  for each row execute function app_private.lock_tenant_columns();

alter table public.business_invites enable row level security;   -- no policies: only the functions below
revoke all on table public.business_invites from anon, authenticated;
grant all on table public.business_invites to service_role;

-- Members are written by the functions only (reading stays as it was).
drop policy if exists business_members_insert on public.business_members;
drop policy if exists business_members_update on public.business_members;
drop policy if exists business_members_delete on public.business_members;
revoke insert, update, delete on public.business_members from authenticated;
revoke update (role, branch_id, display_name, is_active) on public.business_members from authenticated;

-- -----------------------------------------------------------------------------
-- Read: active members, then people who haven't joined yet
-- -----------------------------------------------------------------------------
create or replace function public.bazaros_team(p_business_id uuid)
returns table (id uuid, email text, role public.member_role, pending boolean, is_self boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_member_role(p_business_id, '{owner,manager}');
begin
  return query
    select x.id, x.email, x.role, x.pending, x.is_self
    from (
      select m.id, coalesce(u.email::text, m.display_name, '') as email, m.role, false as pending,
             m.user_id = v_uid as is_self, m.created_at
      from public.business_members m join auth.users u on u.id = m.user_id
      where m.business_id = p_business_id and m.is_active
      union all
      select i.id, i.email, i.role, true, false, i.created_at
      from public.business_invites i where i.business_id = p_business_id
    ) x
    order by x.role <> 'owner', x.pending, x.created_at, x.id;
end $$;

-- -----------------------------------------------------------------------------
-- Writes (owner only, audited)
-- -----------------------------------------------------------------------------

-- Always a pending invite, even if the email already has an account: the answer is then the same either
-- way, so a shop can't use this form to find out who is registered.
create or replace function public.bazaros_invite_member(p_business_id uuid, p_email text, p_role public.member_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := app_private.require_role(p_business_id, '{owner}');
  v_email text := lower(trim(p_email));
  v_id    uuid;
begin
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid_input: email' using errcode = '22023';
  end if;
  if p_role is null or p_role = 'owner' then
    raise exception 'invalid_input: role' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.business_members m join auth.users u on u.id = m.user_id
    where m.business_id = p_business_id and m.is_active and lower(u.email) = v_email
  ) then
    raise exception 'already_member: this email is already in the team' using errcode = 'P0001';
  end if;

  insert into public.business_invites (business_id, email, role, invited_by)
  values (p_business_id, v_email, p_role, v_uid)
  on conflict (business_id, email) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'already_member: this email is already in the team' using errcode = 'P0001';
  end if;

  perform app_private.audit(p_business_id, v_uid, 'team.invited', 'business_member', v_id::text, null,
    jsonb_build_object('email', v_email, 'role', p_role), null);
  return v_id;
end $$;

-- p_id is a member's or a pending invite's id, from bazaros_team(). It is only ever looked up inside
-- p_business_id, so another shop's id is "not found".
create or replace function public.bazaros_set_member_role(p_business_id uuid, p_id uuid, p_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := app_private.require_role(p_business_id, '{owner}');
  v_old   public.member_role;
  v_email text;
begin
  if p_role is null or p_role = 'owner' then
    raise exception 'invalid_input: role' using errcode = '22023';
  end if;

  -- The invite first: if the person joins at this moment, its row is gone and the member has the same id.
  select i.role, i.email into v_old, v_email
  from public.business_invites i where i.id = p_id and i.business_id = p_business_id for update;
  if found then
    update public.business_invites set role = p_role where id = p_id;
  else
    select m.role, u.email into v_old, v_email
    from public.business_members m join auth.users u on u.id = m.user_id
    where m.id = p_id and m.business_id = p_business_id and m.is_active for update of m;
    if not found then
      raise exception 'not_found: member' using errcode = 'P0002';
    end if;
    if v_old = 'owner' then
      raise exception 'protected_member: the owner cannot be changed' using errcode = '42501';
    end if;
    update public.business_members set role = p_role where id = p_id;
  end if;

  if v_old <> p_role then
    perform app_private.audit(p_business_id, v_uid, 'team.role_changed', 'business_member', p_id::text,
      jsonb_build_object('email', v_email, 'role', v_old), jsonb_build_object('email', v_email, 'role', p_role), null);
  end if;
end $$;

-- Access ends at once: every policy and RPC looks the membership up on each call. Their past work stays.
create or replace function public.bazaros_remove_member(p_business_id uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := app_private.require_role(p_business_id, '{owner}');
  v_role  public.member_role;
  v_email text;
begin
  delete from public.business_invites i where i.id = p_id and i.business_id = p_business_id
  returning i.role, i.email into v_role, v_email;
  if not found then
    select m.role, u.email into v_role, v_email
    from public.business_members m join auth.users u on u.id = m.user_id
    where m.id = p_id and m.business_id = p_business_id and m.is_active for update of m;
    if not found then
      raise exception 'not_found: member' using errcode = 'P0002';
    end if;
    if v_role = 'owner' then
      raise exception 'protected_member: the owner cannot be removed' using errcode = '42501';
    end if;
    delete from public.business_members where id = p_id;
  end if;

  perform app_private.audit(p_business_id, v_uid, 'team.removed', 'business_member', p_id::text,
    jsonb_build_object('email', v_email, 'role', v_role), null, null);
end $$;

-- -----------------------------------------------------------------------------
-- Joining: turns the caller's own invites into memberships and returns how many
-- -----------------------------------------------------------------------------
-- Only for a confirmed email: otherwise anyone could sign up with an invited address and walk in.
-- Works while the shop is locked: the owner approved it earlier, and a member of a locked shop can't write.
create or replace function public.bazaros_accept_invites()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_name  text;
  v_n     int := 0;
  v_id    uuid;
  r       public.business_invites;
begin
  select lower(u.email), left(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), 120)
    into v_email, v_name
  from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;

  for r in delete from public.business_invites i where i.email = v_email returning i.* loop
    v_id := null;
    insert into public.business_members as m (id, business_id, user_id, role, display_name)
    values (r.id, r.business_id, v_uid, r.role, v_name)
    on conflict (business_id, user_id) do update set role = excluded.role, is_active = true
      where not m.is_active                      -- never touches someone who is already in
    returning m.id into v_id;
    if v_id is not null then
      v_n := v_n + 1;
      perform app_private.audit(r.business_id, v_uid, 'team.joined', 'business_member', v_id::text, null,
        jsonb_build_object('email', v_email, 'role', r.role), null);
    end if;
  end loop;
  return v_n;
end $$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke all on function
  public.bazaros_team(uuid),
  public.bazaros_invite_member(uuid, text, public.member_role),
  public.bazaros_set_member_role(uuid, uuid, public.member_role),
  public.bazaros_remove_member(uuid, uuid),
  public.bazaros_accept_invites()
from public, anon;
grant execute on function
  public.bazaros_team(uuid),
  public.bazaros_invite_member(uuid, text, public.member_role),
  public.bazaros_set_member_role(uuid, uuid, public.member_role),
  public.bazaros_remove_member(uuid, uuid),
  public.bazaros_accept_invites()
to authenticated;
