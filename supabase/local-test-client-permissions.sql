-- Isolated PostgreSQL fixture only. Tests execute as authenticated, not postgres.
begin;
do $$
declare org uuid; admin_user uuid := gen_random_uuid(); client_user uuid := gen_random_uuid();
  admin_member uuid; client_member uuid; client_record uuid; project uuid; unrelated uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'privacy-admin@example.invalid',now()),(client_user,'privacy-client@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,client_user,'client','active') returning id into client_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.clients(organization_id,client_type,name,created_by)
    values(org,'individual','Privacy test client',admin_member) returning id into client_record;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type,client_id,budget_ngn)
    values(org,'Assigned privacy project','Residential','Test',2026,admin_member,'construction_only',client_record,500000)
    returning id into project;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Unrelated private project','Residential','Test',2026,admin_member,'urban_code_development') returning id into unrelated;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project,client_member,org,'client',admin_member),(project,admin_member,org,'employee',admin_member);
  perform set_config('test.client_member',client_member::text,true);
  perform set_config('test.project',project::text,true);
  perform set_config('request.jwt.claim.sub',client_user::text,true);
end;
$$;
set local role authenticated;
do $$
declare summary jsonb; total integer;
begin
  if exists(select 1 from public.projects) then raise exception 'Client can read internal project rows'; end if;
  if exists(select 1 from public.clients) then raise exception 'Client can read private client directory'; end if;
  if exists(select 1 from public.project_members where membership_id<>current_setting('test.client_member')::uuid) then
    raise exception 'Client can read other project members';
  end if;
  select count(*) into total from public.client_project_summaries();
  if total<>1 then raise exception 'Expected one assigned project summary, got %',total; end if;
  select * into summary from public.client_project_summaries();
  if summary->>'id'<>current_setting('test.project') then raise exception 'Wrong project exposed'; end if;
  if summary ? 'budget_ngn' or summary ? 'created_by' or summary ? 'client_id' then
    raise exception 'Internal columns leaked into portal summary';
  end if;
  begin
    perform public.issue_team_invitation('forbidden@example.invalid','super_admin','{}');
    raise exception 'Client could issue an admin invitation';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: assigned client projection, internal row isolation, team privacy and invitation denial';
end;
$$;
rollback;
