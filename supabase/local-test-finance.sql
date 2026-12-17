-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); employee_user uuid:=gen_random_uuid();
  admin_member uuid; employee_member uuid; project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'finance-admin@example.invalid',now()),(employee_user,'finance-employee@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,employee_user,'site_engineer','active') returning id into employee_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Finance test','Residential','Test',2026,admin_member,'urban_code_development') returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project,employee_member,org,'employee',admin_member);
  perform set_config('test.admin',admin_user::text,true);
  perform set_config('test.employee',employee_user::text,true);
  perform set_config('test.project',project::text,true);
end;
$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.project')::uuid; key uuid:=gen_random_uuid();
  original public.project_financial_entries; retry public.project_financial_entries;
  reversal public.project_financial_entries;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.employee'),true);
  begin
    perform public.record_project_financial_entry(project,'expense','materials',8000,current_date,'Cement delivery',null,null,null,null,gen_random_uuid());
    raise exception 'Employee recorded finance';
  exception when others then
    if sqlerrm='Employee recorded finance' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  original:=public.record_project_financial_entry(project,'expense','materials',8000,current_date,'Cement delivery',null,null,null,null,key);
  retry:=public.record_project_financial_entry(project,'expense','materials',8000,current_date,'Cement delivery',null,null,null,null,key);
  if retry.id<>original.id then raise exception 'Retry duplicated finance entry'; end if;
  begin
    perform public.record_project_financial_entry(project,'expense','materials',9000,current_date,'Cement delivery',null,null,null,null,key);
    raise exception 'Changed retry accepted';
  exception when others then
    if sqlerrm='Changed retry accepted' then raise; end if;
  end;
  reversal:=public.record_project_financial_entry(project,'reversal','materials',8000,current_date,'Correction to cement expense',null,null,null,original.id,gen_random_uuid());
  if reversal.reverses_entry_id<>original.id then raise exception 'Reversal link missing'; end if;
  begin
    perform public.record_project_financial_entry(project,'reversal','materials',8000,current_date,'Second reversal',null,null,null,original.id,gen_random_uuid());
    raise exception 'Second reversal accepted';
  exception when others then
    if sqlerrm='Second reversal accepted' then raise; end if;
  end;
  if (select count(*) from public.project_financial_entries where project_id=project)<>2 then
    raise exception 'Unexpected financial ledger count';
  end if;
  raise notice 'PASS: finance authorization, idempotency, append-only reversal';
end;
$$;
rollback;
