-- Run once in the UrbanCode Supabase SQL Editor after this Auth user exists.
-- This grants workspace access; it does not create or set an Auth password.
do $$
declare
  admin_user_id uuid;
  urban_code_org_id uuid;
begin
  select id into strict admin_user_id
  from auth.users
  where lower(email) = 'aramidejkolawole@gmail.com';

  select id into strict urban_code_org_id
  from public.organizations
  where slug = 'urban-code';

  insert into public.profiles (id)
  values (admin_user_id)
  on conflict (id) do nothing;

  insert into public.organization_memberships
    (organization_id, user_id, role, status, joined_at)
  values
    (urban_code_org_id, admin_user_id, 'super_admin', 'active', now())
  on conflict (organization_id, user_id) do update
    set role = 'super_admin',
        status = 'active',
        joined_at = coalesce(public.organization_memberships.joined_at, now());
end;
$$;
