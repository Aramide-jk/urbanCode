-- Remove a suspended person from the visible roster while retaining historical
-- membership references and audit records.
alter table public.organization_memberships
  add column if not exists removed_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organization_memberships'::regclass
      and conname = 'organization_memberships_removed_is_suspended'
  ) then
    alter table public.organization_memberships
      add constraint organization_memberships_removed_is_suspended
      check (removed_at is null or status = 'suspended');
  end if;
end;
$$;

create or replace function public.remove_team_member(_membership_id uuid)
returns public.organization_memberships
language plpgsql security definer set search_path = '' as $$
declare
  target public.organization_memberships;
  actor uuid;
begin
  select * into target from public.organization_memberships
  where id = _membership_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Membership not found';
  end if;

  select id into actor from public.organization_memberships
  where organization_id = target.organization_id
    and user_id = auth.uid() and role = 'super_admin' and status = 'active'
    and removed_at is null;
  if actor is null then
    raise exception using errcode = '42501', message = 'Only a Super Admin may remove a team member';
  end if;
  if target.id = actor then
    raise exception using errcode = '42501', message = 'You cannot remove your own account';
  end if;
  if target.removed_at is not null then
    raise exception using errcode = '55000', message = 'This team member has already been removed';
  end if;
  if target.status <> 'suspended' then
    raise exception using errcode = '22023', message = 'Suspend this team member before removing them';
  end if;

  delete from public.project_members where membership_id = target.id;
  update public.organization_memberships set removed_at = now()
  where id = target.id returning * into target;

  insert into public.audit_events(
    organization_id, actor_membership_id, entity_type, entity_id, action, after_data
  ) values (
    target.organization_id, actor, 'organization_membership', target.id,
    'removed_from_team', jsonb_build_object('role', target.role, 'removed_at', target.removed_at)
  );
  return target;
end;
$$;

revoke execute on function public.remove_team_member(uuid) from public, anon, authenticated;
grant execute on function public.remove_team_member(uuid) to authenticated;
