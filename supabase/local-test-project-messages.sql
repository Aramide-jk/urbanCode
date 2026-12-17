-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid();
  admin_member uuid; client_member uuid; other_member uuid; project uuid; unrelated uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'messages-admin@example.invalid',now()),(client_user,'messages-client@example.invalid',now()),(other_user,'messages-other@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,client_user,'client','active') returning id into client_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,other_user,'client','active') returning id into other_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Message test','Residential','Test',2026,admin_member,'urban_code_development') returning id into project;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Other message test','Residential','Test',2026,admin_member,'urban_code_development') returning id into unrelated;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project,client_member,org,'client',admin_member);
  perform set_config('test.admin',admin_user::text,true);perform set_config('test.client',client_user::text,true);
  perform set_config('test.other',other_user::text,true);perform set_config('test.project',project::text,true);
  perform set_config('test.unrelated',unrelated::text,true);
end;$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.project')::uuid; key uuid:=gen_random_uuid();
  message public.project_messages; retried public.project_messages;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  message:=public.send_project_message(project,'Please confirm the next site visit.',key);
  retried:=public.send_project_message(project,'Please confirm the next site visit.',key);
  if retried.id<>message.id then raise exception 'Message retry duplicated'; end if;
  if (select count(*) from public.project_messages)<>1 then raise exception 'Client message not visible'; end if;
  begin
    perform public.send_project_message(current_setting('test.unrelated')::uuid,'Unrelated project',gen_random_uuid());
    raise exception 'Client sent to unrelated project';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.other'),true);
  if exists(select 1 from public.project_messages where id=message.id) then raise exception 'Other client read message'; end if;
  begin
    perform public.send_project_message(project,'Unauthorized message',gen_random_uuid());
    raise exception 'Other client sent message';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  if (select count(*) from public.project_messages where id=message.id)<>1 then raise exception 'Admin cannot read message'; end if;
  raise notice 'PASS: assigned project messages, retry and cross-project isolation';
end;$$;
rollback;
