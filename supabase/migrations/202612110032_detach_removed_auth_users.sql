-- Keep project and audit references after an already-removed team member's
-- Supabase Auth account is deleted. Active memberships still block deletion.
alter table public.organization_memberships
  drop constraint if exists organization_memberships_user_id_fkey;

alter table public.organization_memberships
  alter column user_id drop not null;

alter table public.organization_memberships
  add constraint organization_memberships_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.organization_memberships'::regclass
      and conname = 'organization_memberships_detached_is_removed'
  ) then
    alter table public.organization_memberships
      add constraint organization_memberships_detached_is_removed
      check (user_id is not null or (removed_at is not null and status = 'suspended'));
  end if;
end;
$$;
