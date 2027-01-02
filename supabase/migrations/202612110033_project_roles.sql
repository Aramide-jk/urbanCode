-- Additional staff roles are scoped to an existing employee project assignment.
-- Rollback (after dropping dependent later migrations): drop the RPC and helper,
-- then the trigger/function and table. Existing primary roles are unchanged.
create table public.project_member_roles (
  project_id uuid not null,
  membership_id uuid not null,
  organization_id uuid not null,
  role text not null check (role in (
    'site_manager', 'site_engineer', 'storekeeper',
    'architect', 'structural_engineer', 'quantity_surveyor',
    'procurement_officer', 'accountant'
  )),
  assigned_by uuid not null,
  assigned_at timestamptz not null default now(),
  primary key (project_id, membership_id, role),
  foreign key (project_id, membership_id)
    references public.project_members (project_id, membership_id) on delete cascade,
  foreign key (project_id, organization_id)
    references public.projects (id, organization_id) on delete cascade,
  foreign key (membership_id, organization_id)
    references public.organization_memberships (id, organization_id) on delete cascade,
  foreign key (assigned_by, organization_id)
    references public.organization_memberships (id, organization_id) on delete restrict
);

create or replace function public.guard_project_member_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.project_members pm
    join public.organization_memberships m
      on m.id = pm.membership_id and m.organization_id = pm.organization_id
    join public.projects p
      on p.id = pm.project_id and p.organization_id = pm.organization_id
    where pm.project_id = new.project_id and pm.membership_id = new.membership_id
      and pm.organization_id = new.organization_id and pm.access_kind = 'employee'
      and m.status = 'active' and m.removed_at is null
      and m.role not in ('client', 'consultant', 'super_admin')
      and p.archived_at is null
  ) then
    raise exception using errcode = '23514',
      message = 'An additional role requires an active employee project assignment';
  end if;
  return new;
end;
$$;
create trigger project_member_role_guard
  before insert or update on public.project_member_roles
  for each row execute function public.guard_project_member_role();

-- This helper is intentionally project-scoped. Callers must not use a project
-- role to authorize organization-wide administration.
create or replace function public.has_project_role(_project_id uuid, _roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    where p.id = _project_id and p.archived_at is null
      and m.user_id = auth.uid() and m.status = 'active' and m.removed_at is null
      and (
        m.role = 'super_admin'
        or (
          m.role not in ('client', 'consultant')
          and exists (
            select 1 from public.project_members pm
            where pm.project_id = p.id and pm.membership_id = m.id
              and pm.organization_id = p.organization_id and pm.access_kind = 'employee'
          )
          and (
            m.role = any (_roles)
            or exists (
              select 1 from public.project_member_roles pr
              where pr.project_id = p.id and pr.membership_id = m.id
                and pr.organization_id = p.organization_id and pr.role = any (_roles)
            )
          )
        )
      )
  );
$$;

create or replace function public.set_project_member_roles(
  _project_id uuid, _membership_id uuid, _roles text[], _expected_roles text[]
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  project_row public.projects;
  target public.organization_memberships;
  actor public.organization_memberships;
  existing text[];
  wanted text[];
  expected text[];
begin
  select * into project_row from public.projects
  where id = _project_id and archived_at is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'Project unavailable';
  end if;
  select * into actor from public.organization_memberships
  where organization_id = project_row.organization_id and user_id = auth.uid()
    and role = 'super_admin' and status = 'active' and removed_at is null;
  if not found then
    raise exception using errcode = '42501', message = 'Only a Super Admin may assign project roles';
  end if;
  select * into target from public.organization_memberships
  where id = _membership_id and organization_id = project_row.organization_id for update;
  if not found or target.status <> 'active' or target.removed_at is not null
    or target.role in ('client', 'consultant', 'super_admin') then
    raise exception using errcode = '22023', message = 'Assign an active employee first';
  end if;
  perform 1 from public.project_members pm
  where pm.project_id = _project_id and pm.membership_id = _membership_id
    and pm.organization_id = project_row.organization_id and pm.access_kind = 'employee'
  for update;
  if not found then
    raise exception using errcode = '22023', message = 'Employee is not assigned to this project';
  end if;
  if _roles is null or _expected_roles is null then
    raise exception using errcode = '22023', message = 'Roles and expected roles are required';
  end if;
  if exists (select 1 from unnest(_roles) as r(value)
    where value is null or value not in (
      'site_manager', 'site_engineer', 'storekeeper',
      'architect', 'structural_engineer', 'quantity_surveyor',
      'procurement_officer', 'accountant'
    )) or exists (select 1 from unnest(_expected_roles) as r(value)
    where value is null or value not in (
      'site_manager', 'site_engineer', 'storekeeper',
      'architect', 'structural_engineer', 'quantity_surveyor',
      'procurement_officer', 'accountant'
    )) then
    raise exception using errcode = '22023', message = 'Unsupported additional role';
  end if;
  if cardinality(_roles) <> (select count(distinct value) from unnest(_roles) as r(value))
    or cardinality(_expected_roles) <> (select count(distinct value) from unnest(_expected_roles) as r(value)) then
    raise exception using errcode = '22023', message = 'Duplicate role';
  end if;
  if target.role = any (_roles) or target.role = any (_expected_roles) then
    raise exception using errcode = '22023', message = 'Primary role must not be repeated';
  end if;
  select coalesce(array_agg(role order by role), '{}'::text[]) into existing
    from public.project_member_roles
    where project_id = _project_id and membership_id = _membership_id;
  select coalesce(array_agg(value order by value), '{}'::text[]) into wanted
    from unnest(_roles) as r(value);
  select coalesce(array_agg(value order by value), '{}'::text[]) into expected
    from unnest(_expected_roles) as r(value);
  if existing <> expected then
    raise exception using errcode = '40001', message = 'Project roles changed; reload before saving';
  end if;
  if existing <> wanted then
    delete from public.project_member_roles
    where project_id = _project_id and membership_id = _membership_id;
    insert into public.project_member_roles
      (project_id, membership_id, organization_id, role, assigned_by)
      select _project_id, _membership_id, project_row.organization_id, value, actor.id
      from unnest(wanted) as r(value);
    insert into public.audit_events
      (organization_id, project_id, actor_membership_id, entity_type, entity_id,
       action, before_data, after_data)
      values (project_row.organization_id, _project_id, actor.id,
        'project_member_roles', _membership_id, 'replaced',
        jsonb_build_object('roles', to_jsonb(existing)),
        jsonb_build_object('roles', to_jsonb(wanted)));
  end if;
  return jsonb_build_object('project_id', _project_id,
    'membership_id', _membership_id, 'roles', to_jsonb(wanted));
end;
$$;

alter table public.project_member_roles enable row level security;
create policy project_member_roles_read on public.project_member_roles
  for select to authenticated using (
    public.has_org_role(organization_id, array['super_admin'])
    or exists (
      select 1 from public.organization_memberships m
      where m.id = membership_id and m.user_id = auth.uid()
        and m.status = 'active' and m.removed_at is null
    )
  );
revoke all on public.project_member_roles from public, anon, authenticated;
grant select on public.project_member_roles to authenticated;
revoke execute on function public.guard_project_member_role(),
  public.has_project_role(uuid, text[]),
  public.set_project_member_roles(uuid, uuid, text[], text[])
  from public, anon, authenticated;
grant execute on function public.has_project_role(uuid, text[]),
  public.set_project_member_roles(uuid, uuid, text[], text[])
  to authenticated;
