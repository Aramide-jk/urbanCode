-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); engineer_user uuid:=gen_random_uuid();
  admin_member uuid; engineer_member uuid; project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values(admin_user,'artisan-admin@example.invalid',now()),(engineer_user,'artisan-engineer@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,engineer_user,'site_engineer','active') returning id into engineer_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Artisan wage test','Residential','Test',2026,admin_member,'urban_code_development') returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project,engineer_member,org,'employee',admin_member);
  perform set_config('test.admin',admin_user::text,true);
  perform set_config('test.engineer',engineer_user::text,true);
  perform set_config('test.project',project::text,true);
end;$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.project')::uuid; artisan public.project_artisans;
  work public.artisan_work_entries; retry public.artisan_work_entries; cash public.artisan_cash_entries; balance record; key uuid:=gen_random_uuid();
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  artisan:=public.add_project_artisan(project,'Musa Adamu','Plumber','daily',8000,'day');
  perform set_config('request.jwt.claim.sub',current_setting('test.engineer'),true);
  work:=public.record_artisan_work(artisan.id,current_date,'Installed water pipes',1,key);
  retry:=public.record_artisan_work(artisan.id,current_date,'Installed water pipes',1,key);
  if retry.id<>work.id then raise exception 'Work retry duplicated'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  select * into balance from public.artisan_balances(project) where artisan_id=artisan.id;
  if balance.earned_ngn<>0 then raise exception 'Unverified work earned wages'; end if;
  perform public.verify_artisan_work(work.id);
  begin
    perform public.record_artisan_cash(artisan.id,'payment',9000,current_date,'Transfer','OVER','Overpayment',null,gen_random_uuid());
    raise exception 'Payment exceeded verified wages';
  exception when check_violation then null;
  end;
  cash:=public.record_artisan_cash(artisan.id,'payment',5000,current_date,'Transfer','TEST-1','Partial wage',null,gen_random_uuid());
  select * into balance from public.artisan_balances(project) where artisan_id=artisan.id;
  if balance.earned_ngn<>8000 or balance.paid_ngn<>5000 or balance.outstanding_ngn<>3000 then
    raise exception 'Partial wage balance incorrect'; end if;
  perform public.record_artisan_cash(artisan.id,'reversal',5000,current_date,'Transfer','TEST-1','Correction',cash.id,gen_random_uuid());
  select * into balance from public.artisan_balances(project) where artisan_id=artisan.id;
  if balance.paid_ngn<>0 or balance.outstanding_ngn<>8000 then raise exception 'Reversal balance incorrect'; end if;
  perform public.record_artisan_cash(artisan.id,'advance',2000,current_date,'Transfer','ADV-1','Advance',null,gen_random_uuid());
  select * into balance from public.artisan_balances(project) where artisan_id=artisan.id;
  if balance.advance_ngn<>2000 or balance.outstanding_ngn<>6000 then raise exception 'Advance balance incorrect'; end if;
  raise notice 'PASS: work retry, verified earnings, partial pay, balance and reversal';
end;$$;
rollback;
