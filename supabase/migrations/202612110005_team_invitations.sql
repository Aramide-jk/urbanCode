-- One-time, email-bound team invitations. The token is returned only when issued;
-- its SHA-256 digest is the only token material retained in the database.

create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  email text not null check (email = lower(trim(email)) and length(email) between 3 and 320),
  role text not null check (role in (
    'super_admin', 'project_manager', 'site_manager', 'site_engineer', 'storekeeper',
    'architect', 'structural_engineer', 'quantity_surveyor', 'client', 'consultant'
  )),
  project_ids uuid[] not null default '{}',
  token_hash text not null unique,
  created_by uuid not null references public.organization_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.organization_memberships(id) on delete restrict,
  revoked_at timestamptz,
  check (expires_at > created_at),
  check (accepted_at is null or revoked_at is null)
);

create index if not exists team_invitations_org_idx on public.team_invitations(organization_id, created_at desc);
create index if not exists team_invitations_email_idx on public.team_invitations(organization_id, email);

create or replace function public.invitation_token_hash(_token text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare extension_schema text; result text;
begin
  select n.nspname into extension_schema from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto';
  if extension_schema is null then raise exception using errcode = '55000', message = 'pgcrypto is required for invitations'; end if;
  execute format('select encode(%I.digest($1, ''sha256''), ''hex'')', extension_schema)
    into result using _token;
  return result;
end;
$$;

create or replace function public.issue_team_invitation(_email text, _role text, _project_ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.organization_memberships; invitation public.team_invitations; raw_token text; project_id uuid;
begin
  select * into actor from public.organization_memberships
  where user_id = auth.uid() and status = 'active' and role = 'super_admin';
  if not found then raise exception using errcode = '42501', message = 'Only a Super Admin may invite team members'; end if;
  if _email is null or length(trim(_email)) < 3 or position('@' in _email) < 2 then
    raise exception using errcode = '22023', message = 'A valid email is required';
  end if;
  if _role not in ('super_admin', 'project_manager', 'site_manager', 'site_engineer', 'storekeeper',
    'architect', 'structural_engineer', 'quantity_surveyor', 'client', 'consultant') then
    raise exception using errcode = '22023', message = 'Unsupported team role';
  end if;
  if exists (select 1 from public.organization_memberships m join auth.users u on u.id = m.user_id
    where m.organization_id = actor.organization_id and lower(u.email) = lower(trim(_email))) then
    raise exception using errcode = '23505', message = 'This email already belongs to the organization';
  end if;
  if _role not in ('super_admin', 'project_manager') and coalesce(cardinality(_project_ids), 0) = 0 then
    raise exception using errcode = '22023', message = 'Assign at least one project for this role';
  end if;
  for project_id in select distinct unnest(coalesce(_project_ids, '{}'::uuid[])) loop
    if not exists (select 1 from public.projects p where p.id = project_id
      and p.organization_id = actor.organization_id and p.archived_at is null) then
      raise exception using errcode = '22023', message = 'Each assigned project must be active in this organization';
    end if;
  end loop;
  raw_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.team_invitations(organization_id, email, role, project_ids, token_hash, created_by, expires_at)
  values(actor.organization_id, lower(trim(_email)), _role, coalesce(_project_ids, '{}'::uuid[]),
    public.invitation_token_hash(raw_token), actor.id, now() + interval '7 days')
  returning * into invitation;
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(actor.organization_id, actor.id, 'team_invitation', invitation.id, 'issued',
    jsonb_build_object('email', invitation.email, 'role', invitation.role, 'project_ids', invitation.project_ids));
  return jsonb_build_object('id', invitation.id, 'token', raw_token, 'expires_at', invitation.expires_at);
end;
$$;

create or replace function public.claim_team_invitation(_token text)
returns public.organization_memberships language plpgsql security definer set search_path = '' as $$
declare invitation public.team_invitations; new_member public.organization_memberships; user_email text; confirmed_at timestamptz; project_id uuid; kind text;
begin
  if auth.uid() is null or _token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '42501', message = 'Sign in using a valid invitation';
  end if;
  select email, email_confirmed_at into user_email, confirmed_at from auth.users where id = auth.uid();
  if confirmed_at is null then raise exception using errcode = '42501', message = 'Verify your email before accepting'; end if;
  select * into invitation from public.team_invitations
  where token_hash = public.invitation_token_hash(_token) for update;
  if not found or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception using errcode = '55000', message = 'Invitation expired, revoked, or already used';
  end if;
  if lower(user_email) <> invitation.email then
    raise exception using errcode = '42501', message = 'Sign in with the invited email address';
  end if;
  if exists (select 1 from public.organization_memberships where organization_id = invitation.organization_id and user_id = auth.uid()) then
    raise exception using errcode = '23505', message = 'Account already has an organization membership';
  end if;
  insert into public.profiles(id) values(auth.uid()) on conflict(id) do nothing;
  insert into public.organization_memberships(organization_id, user_id, role, status, invited_at, joined_at)
  values(invitation.organization_id, auth.uid(), invitation.role, 'active', invitation.created_at, now())
  returning * into new_member;
  kind := case when invitation.role = 'client' then 'client' when invitation.role = 'consultant' then 'consultant' else 'employee' end;
  for project_id in select distinct unnest(invitation.project_ids) loop
    if not exists (select 1 from public.projects where id = project_id and organization_id = invitation.organization_id and archived_at is null) then
      raise exception using errcode = '55000', message = 'An assigned project is no longer available';
    end if;
    insert into public.project_members(project_id, membership_id, organization_id, access_kind, assigned_by)
    values(project_id, new_member.id, invitation.organization_id, kind, invitation.created_by);
  end loop;
  update public.team_invitations set accepted_at = now(), accepted_by = new_member.id where id = invitation.id;
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(invitation.organization_id, new_member.id, 'team_invitation', invitation.id, 'accepted',
    jsonb_build_object('role', invitation.role, 'project_ids', invitation.project_ids));
  return new_member;
end;
$$;

create or replace function public.revoke_team_invitation(_invitation_id uuid)
returns public.team_invitations language plpgsql security definer set search_path = '' as $$
declare invitation public.team_invitations; actor uuid;
begin
  select * into invitation from public.team_invitations where id = _invitation_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Invitation not found'; end if;
  select id into actor from public.organization_memberships where organization_id = invitation.organization_id
    and user_id = auth.uid() and role = 'super_admin' and status = 'active';
  if actor is null then raise exception using errcode = '42501', message = 'Only a Super Admin may revoke invitations'; end if;
  if invitation.accepted_at is not null then raise exception using errcode = '55000', message = 'Accepted invitations cannot be revoked'; end if;
  update public.team_invitations set revoked_at = coalesce(revoked_at, now()) where id = invitation.id returning * into invitation;
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action)
  values(invitation.organization_id, actor, 'team_invitation', invitation.id, 'revoked');
  return invitation;
end;
$$;

create or replace function public.set_team_member_access(
  _membership_id uuid, _role text, _status text, _project_ids uuid[] default '{}'
)
returns public.organization_memberships language plpgsql security definer set search_path = '' as $$
declare target public.organization_memberships; actor uuid; project_id uuid; kind text; before_access jsonb;
begin
  select * into target from public.organization_memberships where id = _membership_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Membership not found'; end if;
  perform 1 from public.organizations where id = target.organization_id for update;
  select id into actor from public.organization_memberships where organization_id = target.organization_id
    and user_id = auth.uid() and role = 'super_admin' and status = 'active';
  if actor is null then raise exception using errcode = '42501', message = 'Only a Super Admin may change access'; end if;
  if _role not in ('super_admin', 'project_manager', 'site_manager', 'site_engineer', 'storekeeper',
    'architect', 'structural_engineer', 'quantity_surveyor', 'client', 'consultant')
    or _status not in ('active', 'suspended') then
    raise exception using errcode = '22023', message = 'Unsupported role or status';
  end if;
  if target.id = actor and (_role <> 'super_admin' or _status <> 'active') then
    raise exception using errcode = '42501', message = 'A Super Admin cannot remove their own authority';
  end if;
  if target.role = 'super_admin' and target.status = 'active' and (_role <> 'super_admin' or _status <> 'active') and not exists (
    select 1 from public.organization_memberships m where m.organization_id = target.organization_id
      and m.id <> target.id and m.role = 'super_admin' and m.status = 'active'
  ) then raise exception using errcode = '55000', message = 'At least one active Super Admin is required'; end if;
  if _status = 'active' and _role not in ('super_admin', 'project_manager') and coalesce(cardinality(_project_ids), 0) = 0 then
    raise exception using errcode = '22023', message = 'Assign at least one project for this role';
  end if;
  for project_id in select distinct unnest(coalesce(_project_ids, '{}'::uuid[])) loop
    if not exists (select 1 from public.projects p where p.id = project_id and p.organization_id = target.organization_id and p.archived_at is null) then
      raise exception using errcode = '22023', message = 'Each assigned project must be active in this organization';
    end if;
  end loop;
  before_access := jsonb_build_object('role', target.role, 'status', target.status,
    'project_ids', (select coalesce(jsonb_agg(pm.project_id), '[]'::jsonb) from public.project_members pm where pm.membership_id = target.id));
  update public.organization_memberships set role = _role, status = _status where id = target.id returning * into target;
  delete from public.project_members where membership_id = target.id;
  kind := case when _role = 'client' then 'client' when _role = 'consultant' then 'consultant' else 'employee' end;
  if _status = 'active' then
    for project_id in select distinct unnest(coalesce(_project_ids, '{}'::uuid[])) loop
      insert into public.project_members(project_id, membership_id, organization_id, access_kind, assigned_by)
      values(project_id, target.id, target.organization_id, kind, actor);
    end loop;
  end if;
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(target.organization_id, actor, 'organization_membership', target.id, 'access_changed',
    before_access,
    jsonb_build_object('role', _role, 'status', _status, 'project_ids', _project_ids));
  return target;
end;
$$;

alter table public.team_invitations enable row level security;
create policy team_invitations_admin_read on public.team_invitations for select to authenticated
  using (public.has_org_role(organization_id, array['super_admin']));
revoke all on public.team_invitations from anon, authenticated;
grant select(id, organization_id, email, role, project_ids, created_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  on public.team_invitations to authenticated;
revoke execute on function public.invitation_token_hash(text), public.issue_team_invitation(text, text, uuid[]),
  public.claim_team_invitation(text), public.revoke_team_invitation(uuid),
  public.set_team_member_access(uuid, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.issue_team_invitation(text, text, uuid[]),
  public.claim_team_invitation(text), public.revoke_team_invitation(uuid),
  public.set_team_member_access(uuid, text, text, uuid[]) to authenticated;
