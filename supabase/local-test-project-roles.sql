-- Run only against a disposable local Supabase database after migration 033.
-- Transaction rollback leaves the fixture out of the database.
begin;
do $$
declare
  org uuid;
  other_org uuid := gen_random_uuid();
  admin_user uuid := gen_random_uuid();
  worker_user uuid := gen_random_uuid();
  client_user uuid := gen_random_uuid();
  outsider_user uuid := gen_random_uuid();
  admin_member uuid;
  worker_member uuid;
  client_member uuid;
  outsider_member uuid;
  project_a uuid;
  project_b uuid;
  foreign_project uuid;
begin
  select id into strict org from public.organizations where slug = 'urban-code';
  insert into public.organizations (id, name, slug)
    values (other_org, 'Other project-role org', 'other-project-role-test');
  insert into auth.users (id, email, email_confirmed_at) values
    (admin_user, 'project-role-admin@example.invalid', now()),
    (worker_user, 'project-role-worker@example.invalid', now()),
    (client_user, 'project-role-client@example.invalid', now()),
    (outsider_user, 'project-role-outsider@example.invalid', now());
  insert into public.organization_memberships (organization_id, user_id, role, status)
    values (org, admin_user, 'super_admin', 'active') returning id into admin_member;
  insert into public.organization_memberships (organization_id, user_id, role, status)
    values (org, worker_user, 'architect', 'active') returning id into worker_member;
  insert into public.organization_memberships (organization_id, user_id, role, status)
    values (org, client_user, 'client', 'active') returning id into client_member;
  insert into public.organization_memberships (organization_id, user_id, role, status)
    values (other_org, outsider_user, 'site_engineer', 'active') returning id into outsider_member;
  perform set_config('request.jwt.claim.sub', admin_user::text, true);
  insert into public.projects (organization_id, title, category, location, year, created_by, project_type)
    values (org, 'Project role A', 'Residential', 'Test', 2026, admin_member, 'urban_code_development')
    returning id into project_a;
  insert into public.projects (organization_id, title, category, location, year, created_by, project_type)
    values (org, 'Project role B', 'Residential', 'Test', 2026, admin_member, 'urban_code_development')
    returning id into project_b;
  insert into public.projects (organization_id, title, category, location, year, created_by, project_type)
    values (other_org, 'Foreign project role', 'Residential', 'Test', 2026, outsider_member, 'urban_code_development')
    returning id into foreign_project;
  insert into public.project_members (project_id, membership_id, organization_id, access_kind, assigned_by)
    values (project_a, worker_member, org, 'employee', admin_member),
      (project_a, client_member, org, 'client', admin_member);
  perform set_config('test.role_admin_user', admin_user::text, true);
  perform set_config('test.role_worker_user', worker_user::text, true);
  perform set_config('test.role_client_user', client_user::text, true);
  perform set_config('test.role_outsider_user', outsider_user::text, true);
  perform set_config('test.role_worker_member', worker_member::text, true);
  perform set_config('test.role_client_member', client_member::text, true);
  perform set_config('test.role_outsider_member', outsider_member::text, true);
  perform set_config('test.role_a', project_a::text, true);
  perform set_config('test.role_b', project_b::text, true);
  perform set_config('test.role_foreign_project', foreign_project::text, true);
end;
$$;

set local role authenticated;
do $$
declare
  a uuid := current_setting('test.role_a')::uuid;
  b uuid := current_setting('test.role_b')::uuid;
  foreign_project uuid := current_setting('test.role_foreign_project')::uuid;
  worker uuid := current_setting('test.role_worker_member')::uuid;
  client_member uuid := current_setting('test.role_client_member')::uuid;
  outsider_member uuid := current_setting('test.role_outsider_member')::uuid;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub', current_setting('test.role_worker_user'), true);
  if not public.has_project_role(a, array['architect']) then
    raise exception 'Primary architect role lost';
  end if;
  if public.has_project_role(a, array['site_engineer']) then
    raise exception 'Unassigned secondary role granted';
  end if;
  begin
    perform public.set_project_member_roles(a, worker, array['site_engineer'], '{}'::text[]);
    raise exception 'Non-admin assigned roles';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('test.role_admin_user'), true);
  begin
    insert into public.project_member_roles
      (project_id, membership_id, organization_id, role, assigned_by)
      select a, worker, organization_id, 'site_manager', assigned_by
      from public.project_members where project_id = a and membership_id = worker;
    raise exception 'Direct project role write accepted';
  exception when sqlstate '42501' then null;
  end;
  result := public.set_project_member_roles(a, worker, array['site_engineer', 'storekeeper'], '{}'::text[]);
  if result->'roles' <> '["site_engineer","storekeeper"]'::jsonb then
    raise exception 'Combined project roles were not persisted';
  end if;
  begin
    perform public.set_project_member_roles(a, worker, array['site_manager'], '{}'::text[]);
    raise exception 'Stale role write accepted';
  exception when sqlstate '40001' then null;
  end;
  begin
    perform public.set_project_member_roles(a, worker, array['architect'], array['site_engineer','storekeeper']);
    raise exception 'Primary role duplicate accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.set_project_member_roles(a, worker, array['project_manager'], array['site_engineer','storekeeper']);
    raise exception 'Project manager secondary role accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.set_project_member_roles(b, worker, array['site_engineer'], '{}'::text[]);
    raise exception 'Unassigned project role accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.set_project_member_roles(a, client_member, array['site_engineer'], '{}'::text[]);
    raise exception 'Client extra role accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.set_project_member_roles(foreign_project, outsider_member, array['architect'], '{}'::text[]);
    raise exception 'Cross-organization grant accepted';
  exception when sqlstate '42501' then null;
  end;

  perform set_config('request.jwt.claim.sub', current_setting('test.role_worker_user'), true);
  if not public.has_project_role(a, array['architect'])
    or not public.has_project_role(a, array['site_engineer'])
    or not public.has_project_role(a, array['storekeeper'])
    or public.has_project_role(b, array['site_engineer'])
    or public.has_project_role(foreign_project, array['site_engineer']) then
    raise exception 'Role union or project isolation failed';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('test.role_client_user'), true);
  if public.has_project_role(a, array['site_engineer']) then
    raise exception 'Client inherited staff project role';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('test.role_admin_user'), true);
  perform public.set_team_member_access(worker, 'architect', 'suspended', '{}'::uuid[]);
  perform set_config('request.jwt.claim.sub', current_setting('test.role_worker_user'), true);
  if public.has_project_role(a, array['architect', 'site_engineer']) then
    raise exception 'Suspended member retained project role';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('test.role_admin_user'), true);
  perform public.set_team_member_access(worker, 'architect', 'active', array[a]);
  if exists (select 1 from public.project_member_roles where project_id = a and membership_id = worker) then
    raise exception 'Suspension retained extra role rows';
  end if;
  perform public.set_project_member_roles(a, worker, array['site_engineer'], '{}'::text[]);
  perform public.set_team_member_access(worker, 'architect', 'active', array[b]);
  if exists (select 1 from public.project_member_roles where project_id = a and membership_id = worker) then
    raise exception 'Removing project access retained extra role rows';
  end if;
end;
$$;
rollback;
