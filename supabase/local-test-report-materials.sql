-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); engineer uuid:=gen_random_uuid();
  admin_member uuid; engineer_member uuid; project uuid; material uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'report-admin@example.invalid',now()),(engineer,'report-engineer@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,engineer,'site_engineer','active') returning id into engineer_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Report reconciliation test','Residential','Test',2026,admin_member,'urban_code_development') returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project,engineer_member,org,'employee',admin_member);
  insert into public.material_catalog(organization_id,name,unit,created_by)
    values(org,'Report test cement','bag',admin_member) returning id into material;
  perform public.record_inventory_receipt(project,material,5,gen_random_uuid());
  perform set_config('test.admin',admin_user::text,true);
  perform set_config('test.engineer',engineer::text,true);
  perform set_config('test.project',project::text,true);
  perform set_config('test.material',material::text,true);
  perform set_config('test.engineer_member',engineer_member::text,true);
end;
$$;
set local role authenticated;
do $$
declare report public.daily_reports; material uuid:=current_setting('test.material')::uuid;
  project uuid:=current_setting('test.project')::uuid; result jsonb; stock numeric; progress numeric;
  request_row public.material_requests; request_item uuid; issue public.material_issues; issue_store uuid;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  report:=public.save_daily_report_draft(_project_id=>project,_report_date=>current_date,
    _idempotency_key=>gen_random_uuid(),_activities=>'Completed blockwork',
    _reported_phase=>'Blockwork',_reported_progress_percentage=>64);
  result:=public.save_daily_report_materials(report.id,jsonb_build_array(
    jsonb_build_object('material_id',material,'quantity',6,'notes','Blockwork')),null);
  if (result->>'revision')::integer<>1 then raise exception 'Missing material revision'; end if;
  result:=public.save_daily_report_materials(report.id,jsonb_build_array(
    jsonb_build_object('material_id',material,'quantity',6,'notes','Blockwork')),null);
  if (result->>'revision')::integer<>1 then raise exception 'Retry changed material revision'; end if;
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  if stock<>5 then raise exception 'Draft consumed stock'; end if;
  perform public.submit_daily_report(report.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  begin
    perform public.decide_daily_report(report.id,'approved','Verified');
    raise exception 'Approval succeeded despite shortage';
  exception when check_violation then null;
  end;
  select * into report from public.daily_reports where id=report.id;
  if report.status<>'pending_review' then raise exception 'Failed approval changed report status'; end if;
  if exists(select 1 from public.inventory_movements where daily_report_id=report.id) then raise exception 'Failed approval posted consumption'; end if;
  select completion_percentage into progress from public.projects where id=project;
  if progress<>0 then raise exception 'Failed approval advanced progress'; end if;
  perform public.record_inventory_receipt(project,material,1,gen_random_uuid());
  report:=public.decide_daily_report(report.id,'approved','Verified after stock reconciliation');
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  select completion_percentage into progress from public.projects where id=project;
  if stock<>0 or progress<>64 then raise exception 'Successful approval did not reconcile stock/progress'; end if;
  if (select count(*) from public.inventory_movements where daily_report_id=report.id)<>1 then raise exception 'Consumption ledger count incorrect'; end if;
  if exists(select 1 from public.daily_report_materials where report_id=report.id and reconciled_movement_id is null) then raise exception 'Reconciliation link missing'; end if;
  perform public.record_inventory_receipt(project,material,10,gen_random_uuid());
  request_row:=public.save_material_request(project,gen_random_uuid(),'Issue for slab',null,
    jsonb_build_array(jsonb_build_object('material_id',material,'requested_quantity',8)),true,null);
  select id into request_item from public.material_request_items where request_id=request_row.id;
  perform public.decide_material_request_item(request_row.id,request_item,'approve',8,gen_random_uuid());
  select id into issue_store from public.inventory_stores where project_id=project and is_default;
  issue:=public.issue_material_request_item(request_row.id,request_item,issue_store,
    current_setting('test.engineer_member')::uuid,'Slab casting',8,gen_random_uuid(),'IS-8','');
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  if stock<>2 then raise exception 'Issue did not debit project stock once'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  report:=public.save_daily_report_draft(_project_id=>project,_report_date=>current_date-1,
    _idempotency_key=>gen_random_uuid(),_activities=>'Slab casting',_reported_phase=>'First floor slab');
  perform public.save_daily_report_materials(report.id,jsonb_build_array(
    jsonb_build_object('material_id',material,'quantity',6,'notes','Slab casting')),null);
  perform public.submit_daily_report(report.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  begin
    perform public.decide_daily_report(report.id,'approved','Missing issue');
    raise exception 'Unlinked issue was debited again';
  exception when check_violation then null;
  end;
  select * into report from public.daily_reports where id=report.id;
  if report.status<>'pending_review' then raise exception 'Unlinked report changed status'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  report:=public.save_daily_report_draft(_project_id=>project,_report_date=>current_date-2,
    _idempotency_key=>gen_random_uuid(),_activities=>'Slab casting linked',_reported_phase=>'First floor slab');
  perform public.save_daily_report_materials(report.id,jsonb_build_array(
    jsonb_build_object('material_id',material,'issue_id',issue.id,'quantity',6,'notes','Slab casting')),null);
  perform public.submit_daily_report(report.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  report:=public.decide_daily_report(report.id,'approved','Verified issued consumption');
  select quantity into stock from public.inventory_balances where project_id=project and material_id=material;
  select * into issue from public.material_issues where id=issue.id;
  if stock<>2 or issue.consumed_quantity<>6 then raise exception 'Linked report debited store or failed to consume issued material'; end if;
  if exists(select 1 from public.inventory_movements where daily_report_id=report.id) then raise exception 'Linked report created a second stock movement'; end if;
  if not exists(select 1 from public.daily_report_materials where report_id=report.id and reconciled_issue_event_id is not null) then
    raise exception 'Linked report missing issue event'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  report:=public.save_daily_report_draft(_project_id=>project,_report_date=>current_date-3,
    _idempotency_key=>gen_random_uuid(),_activities=>'Extra slab casting',_reported_phase=>'First floor slab');
  perform public.save_daily_report_materials(report.id,jsonb_build_array(
    jsonb_build_object('material_id',material,'issue_id',issue.id,'quantity',3,'notes','Extra use')),null);
  perform public.submit_daily_report(report.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  begin
    perform public.decide_daily_report(report.id,'approved','Over issue balance');
    raise exception 'Issued consumption exceeded held quantity';
  exception when check_violation then null;
  end;
  if (select consumed_quantity from public.material_issues where id=issue.id)<>6 then raise exception 'Failed issued approval changed held quantity'; end if;
  if (select status from public.daily_reports where id=report.id)<>'pending_review' then raise exception 'Failed issued approval changed report status'; end if;
  raise notice 'PASS: provisional drafts, material retry, shortage rollback, verified consumption and progress';
end;
$$;
rollback;
