-- Disposable local PostgreSQL fixture. All data is rolled back.
begin;
do $$
declare
  org uuid; admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid(); outsider_user uuid:=gen_random_uuid();
  engineer_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid();
  admin_id uuid; pm_id uuid; engineer_id uuid; client_id uuid; project_a uuid; project_b uuid; report_id uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'milestone-admin@example.invalid',now()),(pm_user,'milestone-pm@example.invalid',now()),
    (outsider_user,'milestone-outsider@example.invalid',now()),(engineer_user,'milestone-engineer@example.invalid',now()),
    (client_user,'milestone-client@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,admin_user,'super_admin','active') returning id into admin_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,pm_user,'project_manager','active') returning id into pm_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,outsider_user,'project_manager','active');
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,engineer_user,'site_engineer','active') returning id into engineer_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,client_user,'client','active') returning id into client_id;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Milestone A','Residential','Zaria',2026,admin_id,'urban_code_development') returning id into project_a;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Milestone B','Residential','Kaduna',2026,admin_id,'urban_code_development') returning id into project_b;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project_a,pm_id,org,'employee',admin_id),(project_a,engineer_id,org,'employee',admin_id),
    (project_a,client_id,org,'client',admin_id);
  insert into public.daily_reports(organization_id,project_id,author_membership_id,report_date,idempotency_key,activities)
    values(org,project_a,engineer_id,current_date,gen_random_uuid(),'Completed foundation') returning id into report_id;
  perform set_config('test.milestone.admin',admin_user::text,true);
  perform set_config('test.milestone.pm',pm_user::text,true);
  perform set_config('test.milestone.outsider',outsider_user::text,true);
  perform set_config('test.milestone.client',client_user::text,true);
  perform set_config('test.milestone.engineer',engineer_user::text,true);
  perform set_config('test.milestone.project_a',project_a::text,true);
  perform set_config('test.milestone.project_b',project_b::text,true);
  perform set_config('test.milestone.report',report_id::text,true);
end;$$;
set local role authenticated;
do $$
declare
  p uuid:=current_setting('test.milestone.project_a')::uuid;
  p_other uuid:=current_setting('test.milestone.project_b')::uuid;
  report_id uuid:=current_setting('test.milestone.report')::uuid;
  m public.project_milestones;
  updated public.project_milestones;
  denied boolean;
  audit_count integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.admin'),true);
  m:=public.save_project_milestone(p,null,'Foundation','Substructure',date '2026-11-01',date '2026-12-01',null);
  if m.status<>'upcoming' or m.sequence<>1 then raise exception 'New milestone status or sequence wrong'; end if;
  denied:=false;
  begin perform public.complete_project_milestone(p,m.id,report_id,m.updated_at);
  exception when check_violation then denied:=true; end;
  if not denied then raise exception 'Draft report completed a milestone'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.pm'),true);
  updated:=public.save_project_milestone(p,m.id,'Foundation works','Substructure revised',date '2026-11-01',date '2026-12-02',m.updated_at);
  if updated.title<>'Foundation works' then raise exception 'Assigned PM could not edit'; end if;
  denied:=false;
  begin perform public.save_project_milestone(p,m.id,'Stale','',null,null,m.updated_at);
  exception when serialization_failure then denied:=true; end;
  if not denied then raise exception 'Stale edit accepted'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.outsider'),true);
  denied:=false;
  begin perform public.save_project_milestone(p,null,'Unauthorized','',null,null,null);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Unassigned PM created a milestone'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.client'),true);
  if not exists(select 1 from public.project_milestones where id=m.id) then raise exception 'Linked client cannot see timeline'; end if;
  denied:=false;
  begin perform public.save_project_milestone(p,null,'Client milestone','',null,null,null);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Client created a milestone'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.admin'),true);
  denied:=false;
  begin perform public.complete_project_milestone(p_other,m.id,report_id,updated.updated_at);
  exception when others then denied:=true; end;
  if not denied then raise exception 'Cross-project completion succeeded'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.engineer'),true);
  perform public.submit_daily_report(report_id);
  perform set_config('request.jwt.claim.sub',current_setting('test.milestone.admin'),true);
  perform public.decide_daily_report(report_id,'approved','Verified construction');
  m:=public.complete_project_milestone(p,m.id,report_id,updated.updated_at);
  if m.status<>'completed' or m.evidence_report_id<>report_id or m.completed_at is null then raise exception 'Verified completion failed'; end if;
  select count(*) into audit_count from public.audit_events where entity_type='project_milestone' and entity_id=m.id;
  if audit_count<>3 then raise exception 'Milestone audit history incomplete: %',audit_count; end if;
  raise notice 'PASS: milestone planning, role access, conflict, verified completion, audit';
end;$$;
rollback;
