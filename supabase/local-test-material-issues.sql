-- Isolated PostgreSQL fixture only; all data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); engineer_user uuid:=gen_random_uuid();
  admin_member uuid; engineer_member uuid; project uuid; material uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'issue-admin@example.invalid',now()),(engineer_user,'issue-engineer@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,engineer_user,'site_engineer','active') returning id into engineer_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Issue reconciliation test','Residential','Test',2026,admin_member,'urban_code_development') returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project,engineer_member,org,'employee',admin_member);
  insert into public.material_catalog(organization_id,name,unit,created_by)
    values(org,'Issue test cement','bag',admin_member) returning id into material;
  perform set_config('test.issue_admin',admin_user::text,true);
  perform set_config('test.issue_engineer',engineer_user::text,true);
  perform set_config('test.issue_recipient',engineer_member::text,true);
  perform set_config('test.issue_project',project::text,true);
  perform set_config('test.issue_material',material::text,true);
end;$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.issue_project')::uuid;
  material uuid:=current_setting('test.issue_material')::uuid;
  recipient uuid:=current_setting('test.issue_recipient')::uuid;
  store public.inventory_stores; request_row public.material_requests; item uuid; issue public.material_issues;
  issue_key uuid:=gen_random_uuid(); use_key uuid:=gen_random_uuid(); return_key uuid:=gen_random_uuid();
  balance numeric; default_balance numeric;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.issue_admin'),true);
  store:=public.create_inventory_store(project,'North wing store');
  perform public.record_store_receipt(store.id,material,12,gen_random_uuid(),'WB-15','');
  request_row:=public.save_material_request(project,gen_random_uuid(),'North wing slab',null,
    jsonb_build_array(jsonb_build_object('material_id',material,'requested_quantity',10)),true,null);
  select id into item from public.material_request_items where request_id=request_row.id;
  perform public.decide_material_request_item(request_row.id,item,'approve',10,gen_random_uuid());
  issue:=public.issue_material_request_item(request_row.id,item,store.id,recipient,'Slab casting',10,issue_key,'IS-1','');
  perform public.issue_material_request_item(request_row.id,item,store.id,recipient,'Slab casting',10,issue_key,'IS-1','');
  select b.quantity into balance from public.inventory_store_balances b where b.store_id=store.id and b.material_id=material;
  if balance<>2 then raise exception 'Issue debit or retry incorrect: %',balance; end if;
  select coalesce((select b.quantity from public.inventory_store_balances b join public.inventory_stores s on s.id=b.store_id
    where s.project_id=project and s.is_default and b.material_id=material),0) into default_balance;
  if default_balance<>0 then raise exception 'Wrong project store debited'; end if;
  begin
    perform public.issue_material_request_item(request_row.id,item,store.id,recipient,'Changed activity',10,issue_key,'IS-1','');
    raise exception 'Changed issue retry accepted';
  exception when serialization_failure then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.issue_engineer'),true);
  issue:=public.record_material_issue_event(issue.id,'consumed',6,use_key,'Slab','');
  perform public.record_material_issue_event(issue.id,'consumed',6,use_key,'Slab','');
  if issue.consumed_quantity<>6 or issue.returned_quantity<>0 then raise exception 'Engineer consumption incorrect'; end if;
  begin
    perform public.record_material_issue_event(issue.id,'returned',1,gen_random_uuid(),'','');
    raise exception 'Engineer accepted as return receiver';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.issue_admin'),true);
  issue:=public.record_material_issue_event(issue.id,'returned',4,return_key,'Return-1','');
  perform public.record_material_issue_event(issue.id,'returned',4,return_key,'Return-1','');
  select b.quantity into balance from public.inventory_store_balances b where b.store_id=store.id and b.material_id=material;
  if balance<>6 or issue.consumed_quantity<>6 or issue.returned_quantity<>4 then raise exception 'Return balance incorrect'; end if;
  begin
    perform public.record_material_issue_event(issue.id,'consumed',1,gen_random_uuid(),'','');
    raise exception 'Overconsumption accepted';
  exception when check_violation then null;
  end;
  raise notice 'PASS: non-default store issue, recipient use, unused return, retry and role checks';
end;$$;
rollback;
