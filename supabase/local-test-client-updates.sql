-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); engineer_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid();
  admin_member uuid; engineer_member uuid; client_member uuid; client_record uuid; project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'updates-admin@example.invalid',now()),(engineer_user,'updates-engineer@example.invalid',now()),(client_user,'updates-client@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,engineer_user,'site_engineer','active') returning id into engineer_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,client_user,'client','active') returning id into client_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.clients(organization_id,client_type,name,created_by)
    values(org,'individual','Updates test client',admin_member) returning id into client_record;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type,client_id)
    values(org,'Updates test project','Residential','Test',2026,admin_member,'construction_only',client_record) returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project,engineer_member,org,'employee',admin_member),(project,client_member,org,'client',admin_member);
  perform set_config('test.admin',admin_user::text,true);perform set_config('test.engineer',engineer_user::text,true);
  perform set_config('test.client',client_user::text,true);perform set_config('test.project',project::text,true);
end;$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.project')::uuid; report public.daily_reports; count_rows integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  report:=public.save_daily_report_draft(_project_id=>project,_report_date=>current_date,
    _idempotency_key=>gen_random_uuid(),_activities=>'Completed test blockwork',_reported_phase=>'Blockwork',_reported_progress_percentage=>31);
  perform public.submit_daily_report(report.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  if exists(select 1 from public.daily_reports where id=report.id) then raise exception 'Client can read raw report'; end if;
  select count(*) into count_rows from public.client_project_updates(project);
  if count_rows<>0 then raise exception 'Unapproved report shared'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  perform public.decide_daily_report(report.id,'approved','Verified site work');
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  select count(*) into count_rows from public.client_project_updates(project);
  if count_rows<>0 then raise exception 'Approved but unpublished report shared'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  perform public.set_report_client_visibility(report.id,true);
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  select count(*) into count_rows from public.client_project_updates(project);
  if count_rows<>1 then raise exception 'Published report not visible'; end if;
  if exists(select 1 from public.daily_reports where id=report.id) then raise exception 'Client can read raw report after sharing'; end if;
  raise notice 'PASS: client sees only approved and explicitly shared updates';
end;$$;
rollback;
