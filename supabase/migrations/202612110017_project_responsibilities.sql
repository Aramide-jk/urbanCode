-- Expand primary roles without rewriting existing memberships or invitations.
-- Rollback order, if needed: reassign new primary roles to existing roles; restore
-- the original invitation/access RPC definitions from migration 005; drop the
-- responsibility RPCs, trigger and table; restore the original role CHECKs;
-- then drop the extended CHECKs. Audit events remain immutable.
alter table public.organization_memberships add constraint organization_memberships_role_extended
  check(role in ('super_admin','project_manager','site_manager','site_engineer','storekeeper',
    'architect','structural_engineer','quantity_surveyor','procurement_officer','accountant','client','consultant')) not valid;
alter table public.organization_memberships validate constraint organization_memberships_role_extended;
alter table public.organization_memberships drop constraint organization_memberships_role_check;
alter table public.team_invitations add constraint team_invitations_role_extended
  check(role in ('super_admin','project_manager','site_manager','site_engineer','storekeeper',
    'architect','structural_engineer','quantity_surveyor','procurement_officer','accountant','client','consultant')) not valid;
alter table public.team_invitations validate constraint team_invitations_role_extended;
alter table public.team_invitations drop constraint team_invitations_role_check;

create table public.project_member_responsibilities (
  project_id uuid not null,
  membership_id uuid not null,
  organization_id uuid not null,
  responsibility text not null check(responsibility in ('procurement','accounting','storekeeping','site_reporting')),
  assigned_by uuid not null,
  assigned_at timestamptz not null default now(),
  primary key(project_id,membership_id,responsibility),
  foreign key(project_id,membership_id) references public.project_members(project_id,membership_id) on delete cascade,
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(assigned_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create or replace function public.guard_project_member_responsibility()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.project_members pm
    join public.organization_memberships m on m.id=pm.membership_id and m.organization_id=pm.organization_id
    where pm.project_id=new.project_id and pm.membership_id=new.membership_id
      and pm.organization_id=new.organization_id and pm.access_kind='employee' and m.status='active'
      and m.role not in ('client','consultant')) then
    raise exception using errcode='23514',message='Responsibility requires an active employee project assignment'; end if;
  return new;
end;$$;
create trigger project_member_responsibility_guard before insert or update on public.project_member_responsibilities
  for each row execute function public.guard_project_member_responsibility();

create or replace function public.has_project_responsibility(_project_id uuid,_responsibility text)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.projects p
    join public.organization_memberships m on m.organization_id=p.organization_id
    where p.id=_project_id and p.archived_at is null and m.user_id=auth.uid() and m.status='active'
      and _responsibility in ('procurement','accounting','storekeeping','site_reporting')
      and (m.role='super_admin' or (m.role not in ('client','consultant') and exists(select 1 from public.project_member_responsibilities r
        join public.project_members pm on pm.project_id=r.project_id and pm.membership_id=r.membership_id
        where r.project_id=p.id and r.membership_id=m.id and r.responsibility=_responsibility
          and pm.access_kind='employee'))));
$$;

drop function if exists public.assigned_operational_project_summaries();
create or replace function public.assigned_operational_project_summaries(_responsibility text)
returns setof jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if _responsibility is null or _responsibility not in ('procurement','accounting') then
    raise exception using errcode='22023',message='Unsupported operational responsibility'; end if;
  return query select jsonb_build_object('id',p.id,'title',p.title,'location',p.location,
    'category',p.category,'status',p.status,'services_delivered',p.services_delivered)
  from public.projects p
  join public.project_members pm on pm.project_id=p.id and pm.organization_id=p.organization_id
    and pm.access_kind='employee'
  join public.organization_memberships m on m.id=pm.membership_id and m.organization_id=p.organization_id
  where m.user_id=auth.uid() and m.status='active' and m.role not in ('client','consultant')
    and p.archived_at is null
    and ((_responsibility='procurement' and m.role='procurement_officer') or
      (_responsibility='accounting' and m.role='accountant') or exists(
      select 1 from public.project_member_responsibilities r where r.project_id=p.id and r.membership_id=m.id
        and r.responsibility=_responsibility))
  order by p.created_at desc,p.id;
end;$$;

drop function if exists public.set_project_responsibilities(uuid,uuid,text[]);
create or replace function public.set_project_responsibilities(_project_id uuid,_membership_id uuid,
  _responsibilities text[],_expected_responsibilities text[])
returns jsonb language plpgsql security definer set search_path=''
as $$
declare project_row public.projects; target public.organization_memberships; actor public.organization_memberships;
  wanted text[]; expected text[]; existing text[]; result jsonb;
begin
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  select * into target from public.organization_memberships where id=_membership_id for update;
  if not found or target.organization_id<>project_row.organization_id then
    raise exception using errcode='22023',message='Member must belong to this organization'; end if;
  select * into actor from public.organization_memberships where organization_id=project_row.organization_id
    and user_id=auth.uid() and status='active' and role='super_admin';
  if not found then raise exception using errcode='42501',message='Only a Super Admin may assign responsibilities'; end if;
  select coalesce(array_agg(distinct responsibility order by responsibility),'{}'::text[]) into wanted
    from unnest(coalesce(_responsibilities,'{}'::text[])) as r(responsibility);
  if _expected_responsibilities is null then
    raise exception using errcode='22023',message='Expected responsibilities are required'; end if;
  select coalesce(array_agg(distinct responsibility order by responsibility),'{}'::text[]) into expected
    from unnest(_expected_responsibilities) as r(responsibility);
  if exists(select 1 from unnest(wanted) as r(value)
    where value not in ('procurement','accounting','storekeeping','site_reporting') or value is null) then
    raise exception using errcode='22023',message='Unsupported project responsibility'; end if;
  perform 1 from public.project_members where project_id=_project_id and membership_id=_membership_id
    and organization_id=project_row.organization_id and access_kind='employee' for update;
  if not found or target.status<>'active' or target.role in ('client','consultant') then
    raise exception using errcode='22023',message='Assign an active employee to the project first'; end if;
  select coalesce(array_agg(responsibility order by responsibility),'{}'::text[]) into existing
    from public.project_member_responsibilities where project_id=_project_id and membership_id=_membership_id;
  result:=jsonb_build_object('project_id',_project_id,'membership_id',_membership_id,'responsibilities',to_jsonb(wanted));
  if existing=wanted then return result; end if;
  if existing<>expected then
    raise exception using errcode='40001',message='Responsibilities changed; reload before saving'; end if;
  delete from public.project_member_responsibilities where project_id=_project_id and membership_id=_membership_id;
  insert into public.project_member_responsibilities(project_id,membership_id,organization_id,responsibility,assigned_by)
    select _project_id,_membership_id,project_row.organization_id,value,actor.id from unnest(wanted) as r(value);
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(project_row.organization_id,_project_id,actor.id,'project_responsibilities',_membership_id,'replaced',
      jsonb_build_object('responsibilities',to_jsonb(existing)),jsonb_build_object('responsibilities',to_jsonb(wanted)));
  return result;
end;$$;

alter table public.project_member_responsibilities enable row level security;
create policy project_member_responsibilities_read on public.project_member_responsibilities for select to authenticated using(
  public.has_org_role(organization_id,array['super_admin']) or
  exists(select 1 from public.organization_memberships m where m.id=membership_id and m.user_id=auth.uid() and m.status='active'));
grant select on public.project_member_responsibilities to authenticated;
revoke all on function public.guard_project_member_responsibility(),
  public.has_project_responsibility(uuid,text),public.assigned_operational_project_summaries(text),
  public.set_project_responsibilities(uuid,uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.has_project_responsibility(uuid,text),
  public.assigned_operational_project_summaries(text),
  public.set_project_responsibilities(uuid,uuid,text[],text[]) to authenticated;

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
    'architect', 'structural_engineer', 'quantity_surveyor', 'procurement_officer', 'accountant', 'client', 'consultant') then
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
    'architect', 'structural_engineer', 'quantity_surveyor', 'procurement_officer', 'accountant', 'client', 'consultant')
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
  kind := case when _role = 'client' then 'client' when _role = 'consultant' then 'consultant' else 'employee' end;
  delete from public.project_members pm where pm.membership_id = target.id
    and (_status <> 'active' or access_kind <> kind
      or not (pm.project_id = any(coalesce(_project_ids, '{}'::uuid[]))));
  if _status = 'active' then
    for project_id in select distinct unnest(coalesce(_project_ids, '{}'::uuid[])) loop
      insert into public.project_members(project_id, membership_id, organization_id, access_kind, assigned_by)
      values(project_id, target.id, target.organization_id, kind, actor)
      on conflict on constraint project_members_pkey do nothing;
    end loop;
  end if;
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(target.organization_id, actor, 'organization_membership', target.id, 'access_changed',
    before_access,
    jsonb_build_object('role', _role, 'status', _status, 'project_ids', _project_ids));
  return target;
end;
$$;

