-- Disposable local Supabase/Postgres fixture. All test rows are rolled back.
begin;
do $$
declare
  org_id uuid; other_org_id uuid;
  admin_user uuid:=gen_random_uuid(); other_admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid();
  eng1_user uuid:=gen_random_uuid(); eng2_user uuid:=gen_random_uuid(); eng3_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid();
  admin_id uuid; other_admin_id uuid; pm_id uuid; eng1_id uuid; eng2_id uuid; eng3_id uuid; client_id uuid;
  project_a uuid:=gen_random_uuid(); project_b uuid:=gen_random_uuid(); project_hold uuid:=gen_random_uuid();
  report_old uuid:=gen_random_uuid(); report_latest uuid:=gen_random_uuid(); report_pending_a uuid:=gen_random_uuid();
  report_approved_b uuid:=gen_random_uuid(); report_pending_b uuid:=gen_random_uuid();
  material_id uuid:=gen_random_uuid(); inactive_material_id uuid:=gen_random_uuid(); today_local date:=(now() at time zone 'Africa/Lagos')::date;
begin
  select id into org_id from public.organizations where slug='urban-code';
  if org_id is null then raise exception 'Expected local urban-code bootstrap organization'; end if;
  insert into public.organizations(name,slug) values('Overview Isolation','overview-test-isolation') returning id into other_org_id;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
    (admin_user,'overview-admin@example.invalid',now(),'{"full_name":"Overview Admin"}'),
    (other_admin_user,'overview-other-admin@example.invalid',now(),'{"full_name":"Other Admin"}'),
    (pm_user,'overview-pm@example.invalid',now(),'{"full_name":"Overview PM"}'),
    (eng1_user,'overview-eng1@example.invalid',now(),'{"full_name":"Engineer First"}'),
    (eng2_user,'overview-eng2@example.invalid',now(),'{"full_name":"Engineer Second"}'),
    (eng3_user,'overview-eng3@example.invalid',now(),'{"full_name":"Engineer Third"}'),
    (client_user,'overview-client@example.invalid',now(),'{"full_name":"Overview Client"}');
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,admin_user,'super_admin','active') returning id into admin_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(other_org_id,other_admin_user,'super_admin','active') returning id into other_admin_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,pm_user,'project_manager','active') returning id into pm_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,eng1_user,'site_engineer','active') returning id into eng1_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,eng2_user,'site_engineer','active') returning id into eng2_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,eng3_user,'site_engineer','active') returning id into eng3_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org_id,client_user,'client','active') returning id into client_id;

  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  perform set_config('test.overview.org',org_id::text,true);
  perform set_config('test.overview.other_org',other_org_id::text,true);
  perform set_config('test.overview.admin',admin_user::text,true);
  perform set_config('test.overview.other_admin',other_admin_user::text,true);
  perform set_config('test.overview.pm',pm_user::text,true);
  perform set_config('test.overview.client',client_user::text,true);
  -- Capture the organization's initial snapshot so assertions test this fixture
  -- even when other local test data already exists.
  perform set_config('test.overview.baseline',public.executive_operations_overview()::text,true);

  insert into public.projects(id,organization_id,code,title,category,location,year,status,contract_ref,created_by,project_type)
    values
      (project_a,org_id,'OVERVIEW-A','Overview Active A','Commercial','A Zaria, Kaduna State',2026,'in_construction','OV/TEST/A',admin_id,'urban_code_development'),
      (project_b,org_id,'OVERVIEW-B','Overview Active B','Healthcare','B Kaduna, Kaduna State',2026,'in_construction','OV/TEST/B',admin_id,'urban_code_development'),
      (project_hold,org_id,'OVERVIEW-H','Overview On Hold','Residential','Abuja, FCT',2026,'on_hold','OV/TEST/H',admin_id,'urban_code_development');
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by,assigned_at) values
    (project_a,eng1_id,org_id,'employee',admin_id,now()-interval '1 day'),
    (project_a,eng2_id,org_id,'employee',admin_id,now()-interval '12 hours'),
    (project_a,eng3_id,org_id,'employee',admin_id,now()-interval '6 hours'),
    (project_b,eng3_id,org_id,'employee',admin_id,now()-interval '1 day'),
    (project_b,eng1_id,org_id,'employee',admin_id,now()-interval '12 hours'),
    (project_a,client_id,org_id,'client',admin_id,now());

  insert into public.daily_reports(id,organization_id,project_id,author_membership_id,report_date,idempotency_key,status,activities,submitted_at,reviewed_at,reviewed_by,shared_at,shared_by)
    values
      (report_old,org_id,project_a,eng1_id,today_local,gen_random_uuid(),'approved','Earlier verified report',now()-interval '2 days',now()-interval '1 hour',admin_id,null,null),
      (report_latest,org_id,project_a,eng2_id,today_local,gen_random_uuid(),'approved','Latest verified report',now()-interval '1 day',now(),admin_id,now(),admin_id),
      (report_pending_a,org_id,project_a,eng3_id,today_local,gen_random_uuid(),'pending_review','Awaiting review',now(),null,null,null,null),
      (report_approved_b,org_id,project_b,eng3_id,today_local,gen_random_uuid(),'approved','Project B verified report',now()-interval '1 day',now()-interval '30 minutes',admin_id,null,null),
      (report_pending_b,org_id,project_b,eng1_id,today_local,gen_random_uuid(),'pending_review','Project B awaiting review',now(),null,null,null,null);
  insert into public.daily_report_workforce(report_id,trade_name,headcount) values
    (report_old,'Masons',4),(report_latest,'Masons',7),(report_approved_b,'Carpenters',3);

  insert into public.material_catalog(id,organization_id,name,unit,reorder_level,active,created_by)
    values(material_id,org_id,'Overview Cement','bag',100,true,admin_id),
          (inactive_material_id,org_id,'Inactive Overview Steel','tonne',100,false,admin_id);
  insert into public.inventory_balances(project_id,material_id,organization_id,quantity) values
    (project_a,material_id,org_id,0),(project_b,material_id,org_id,1),(project_a,inactive_material_id,org_id,0);

  insert into public.project_issues(id,organization_id,project_id,description,urgency,status,reported_by)
    values(gen_random_uuid(),org_id,project_a,'Critical fixture issue','critical','open',eng1_id),
          (gen_random_uuid(),org_id,project_b,'High fixture issue','high','in_progress',eng3_id),
          (gen_random_uuid(),org_id,project_a,'Normal fixture issue','normal','open',eng2_id);

  perform set_config('test.overview.projects',jsonb_build_array(project_a,project_b,project_hold)::text,true);
  perform set_config('test.overview.material',material_id::text,true);
end;$$;

set local role authenticated;
do $$
declare result jsonb; baseline jsonb:=current_setting('test.overview.baseline')::jsonb; project_rows jsonb; project_a uuid;
begin
  project_a:=(current_setting('test.overview.projects')::jsonb->>0)::uuid;
  perform set_config('request.jwt.claim.sub',current_setting('test.overview.admin'),true);
  result:=public.executive_operations_overview();
  if (result->>'active_sites_count')::integer<>(baseline->>'active_sites_count')::integer+2 then raise exception 'Active site count did not increase by two'; end if;
  if not (result->'active_locations' ? 'A Zaria') or not (result->'active_locations' ? 'B Kaduna') then raise exception 'City-prefix locations missing'; end if;
  if (result->>'pending_updates_count')::integer<>(baseline->>'pending_updates_count')::integer+3 then raise exception 'Pending updates must include two pending reports and only the linked-client unshared approved report'; end if;
  if (result->>'verified_workers_today')::bigint<>(baseline->>'verified_workers_today')::bigint+10 then raise exception 'Latest verified report headcounts were not selected once per active project'; end if;
  if (result->>'unverified_reports_today')::integer<>(baseline->>'unverified_reports_today')::integer+2 then raise exception 'Today pending-review report count mismatch'; end if;
  if (result->>'low_stock_count')::integer<>(baseline->>'low_stock_count')::integer+2 then raise exception 'Low stock count should include only active catalog entries on active sites'; end if;
  if (result->>'open_critical_issues')::integer<>(baseline->>'open_critical_issues')::integer+2 then raise exception 'High/critical open issue count mismatch'; end if;
  select value into project_rows from jsonb_array_elements(result->'projects') where value->>'id'=project_a::text;
  if project_rows is null or project_rows->>'client_name'<>'Overview Client' or project_rows->>'site_engineer_name'<>'Engineer First'
    or project_rows->>'portal_active'<>'true' then raise exception 'Client, earliest engineer, or portal project fields mismatch'; end if;
  if jsonb_array_length(result->'projects')<>(jsonb_array_length(baseline->'projects')+3) then raise exception 'Project list should add two active projects and one on-hold project'; end if;

  perform set_config('request.jwt.claim.sub',current_setting('test.overview.pm'),true);
  begin perform public.executive_operations_overview(); raise exception 'Expected project manager denial';
    exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',current_setting('test.overview.other_admin'),true);
  result:=public.executive_operations_overview();
  if (result->>'active_sites_count')::integer<>0 or (result->>'pending_updates_count')::integer<>0
    or jsonb_array_length(result->'projects')<>0 or jsonb_array_length(result->'active_locations')<>0 then
    raise exception 'Overview leaked data across organizations'; end if;
end;$$;
reset role;
rollback;
