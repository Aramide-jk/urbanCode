-- Disposable local PostgreSQL fixture. No rows survive the rollback.
begin;
do $$
declare
  org uuid; other_org uuid; admin_user uuid:=gen_random_uuid(); other_admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid(); outsider_user uuid:=gen_random_uuid();
  client_user uuid:=gen_random_uuid(); engineer_user uuid:=gen_random_uuid();
  admin_id uuid; pm_id uuid; client_id uuid; engineer_id uuid;
  project_a uuid; project_b uuid; old_report uuid:=gen_random_uuid(); new_report uuid:=gen_random_uuid(); pending_report uuid:=gen_random_uuid();
  material_id uuid; request_id uuid; req_line_id uuid; issue_id uuid; old_expense uuid:=gen_random_uuid();
  report_day date:=(now() at time zone 'Africa/Lagos')::date;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into public.organizations(name,slug) values('Summary Other Organization','summary-other-organization') returning id into other_org;
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'summary-admin@example.invalid',now()),(other_admin_user,'summary-other-admin@example.invalid',now()),(pm_user,'summary-pm@example.invalid',now()),
    (outsider_user,'summary-outsider@example.invalid',now()),(client_user,'summary-client@example.invalid',now()),
    (engineer_user,'summary-engineer@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,admin_user,'super_admin','active') returning id into admin_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(other_org,other_admin_user,'super_admin','active');
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,pm_user,'project_manager','active') returning id into pm_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,outsider_user,'project_manager','active');
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,client_user,'client','active') returning id into client_id;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,engineer_user,'site_engineer','active') returning id into engineer_id;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type,status)
    values(org,'Summary A','Residential','Zaria',2026,admin_id,'urban_code_development','in_construction') returning id into project_a;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type,status)
    values(org,'Summary B','Commercial','Kaduna',2026,admin_id,'urban_code_development','in_construction') returning id into project_b;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project_a,pm_id,org,'employee',admin_id),(project_a,engineer_id,org,'employee',admin_id),
    (project_a,client_id,org,'client',admin_id);
  insert into public.daily_reports(id,organization_id,project_id,author_membership_id,report_date,idempotency_key,status,activities,reviewed_at,reviewed_by,submitted_at)
    values(old_report,org,project_a,engineer_id,report_day,gen_random_uuid(),'approved','Earlier work',now()-interval '2 hours',admin_id,now()-interval '3 hours'),
          (new_report,org,project_a,admin_id,report_day,gen_random_uuid(),'approved','Verified blockwork',now()-interval '1 hour',pm_id,now()-interval '2 hours'),
          (pending_report,org,project_a,pm_id,report_day,gen_random_uuid(),'pending_review','Unverified work',null,null,now());
  insert into public.daily_report_workforce(report_id,trade_name,headcount) values
    (old_report,'Masons',3),(new_report,'Masons',7),(pending_report,'Masons',99);
  insert into public.material_catalog(organization_id,name,unit,reorder_level,created_by)
    values(org,'Summary Cement','bag',8,admin_id) returning id into material_id;
  insert into public.inventory_movements(organization_id,project_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key)
    values(org,project_a,material_id,admin_id,'receipt',10,gen_random_uuid());
  insert into public.material_requests(organization_id,project_id,requested_by,status,idempotency_key,submitted_at)
    values(org,project_a,engineer_id,'approved',gen_random_uuid(),now()) returning id into request_id;
  insert into public.material_request_items(request_id,material_id,requested_quantity,approved_quantity)
    values(request_id,material_id,5,5) returning id into req_line_id;
  insert into public.inventory_movements(organization_id,project_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,material_request_item_id)
    values(org,project_a,material_id,admin_id,'request_fulfillment',5,gen_random_uuid(),req_line_id);
  select i.id into issue_id from public.material_issues i where i.request_item_id=req_line_id;
  update public.material_issues set recipient_membership_id=engineer_id,activity='Blockwork' where id=issue_id;
  perform public.record_material_issue_event(issue_id,'consumed',3,gen_random_uuid());
  perform public.record_material_issue_event(issue_id,'returned',1,gen_random_uuid());
  insert into public.project_financial_entries(id,organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,idempotency_key,created_by)
    values(old_expense,org,project_a,'expense','materials',20,report_day-1,'Prior day materials',gen_random_uuid(),admin_id);
  insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,idempotency_key,created_by,reverses_entry_id)
    values(org,project_a,'reversal','materials',20,report_day,'Correct prior expense',gen_random_uuid(),admin_id,old_expense);
  insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,idempotency_key,created_by,payment_method)
    values(org,project_a,'payment','materials',40,report_day,'Supplier payment',gen_random_uuid(),admin_id,'Bank');
  insert into public.project_issues(id,organization_id,project_id,description,urgency,status,reported_by)
    values(gen_random_uuid(),org,project_a,'Summary issue','high','open',engineer_id);
  perform set_config('test.summary.admin',admin_user::text,true);perform set_config('test.summary.pm',pm_user::text,true);
  perform set_config('test.summary.other_admin',other_admin_user::text,true);
  perform set_config('test.summary.outsider',outsider_user::text,true);perform set_config('test.summary.client',client_user::text,true);
  perform set_config('test.summary.project_a',project_a::text,true);perform set_config('test.summary.project_b',project_b::text,true);
  perform set_config('test.summary.date',report_day::text,true);
end;$$;
set local role authenticated;
do $$
declare
  p uuid:=current_setting('test.summary.project_a')::uuid;
  p_other uuid:=current_setting('test.summary.project_b')::uuid;
  d date:=current_setting('test.summary.date')::date;
  result jsonb; flow jsonb; denied boolean;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.pm'),true);
  result:=public.project_daily_operations_summary(p,d);
  if (result->>'verified_report_count')::integer<>2 or (result->>'pending_report_count')::integer<>1 then raise exception 'Verified/pending report count wrong'; end if;
  if (result->>'verified_headcount')::integer<>7 then raise exception 'Latest verified headcount wrong'; end if;
  if jsonb_array_length(result->'verified_reports')<>2 or result->'verified_reports'->0->>'activities'<>'Verified blockwork' then raise exception 'Verified reports order or visibility wrong'; end if;
  flow:=result->'material_flow'->0;
  if (flow->>'issued_quantity')::numeric<>5 or (flow->>'consumed_quantity')::numeric<>3 or (flow->>'returned_quantity')::numeric<>1 then raise exception 'Issue/use/return totals wrong: %',flow; end if;
  if (result->'financial_day'->>'expenses_ngn')::numeric<>-20 or (result->'financial_day'->>'payments_ngn')::numeric<>40 then raise exception 'Dated reversal or payment total wrong'; end if;
  if (result->>'open_requests_count')::integer<>1 or (result->>'open_issue_count')::integer<>1 or (result->>'low_stock_count')::integer<>1 then raise exception 'Current alerts wrong'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.outsider'),true);
  denied:=false;begin perform public.project_daily_operations_summary(p,d);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Unassigned PM accessed summary'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.pm'),true);
  denied:=false;begin perform public.project_daily_operations_summary(p_other,d);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Assigned PM accessed another project'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.other_admin'),true);
  denied:=false;begin perform public.project_daily_operations_summary(p,d);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Other organization admin accessed summary'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.client'),true);
  denied:=false;begin perform public.project_daily_operations_summary(p,d);exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Client accessed summary'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.summary.admin'),true);
  if (public.project_daily_operations_summary(p_other,d)->>'project_id')::uuid<>p_other then raise exception 'Admin project scope wrong'; end if;
  raise notice 'PASS: daily summary verified/pending isolation, materials, reversal, current alerts, roles';
end;$$;
rollback;
