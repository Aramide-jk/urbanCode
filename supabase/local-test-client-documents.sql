-- Isolated PostgreSQL fixture only; all test data is rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); architect_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid();
  admin_member uuid; architect_member uuid; client_member uuid; client_record uuid; project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'docs-admin@example.invalid',now()),(architect_user,'docs-architect@example.invalid',now()),(client_user,'docs-client@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,architect_user,'architect','active') returning id into architect_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values
    (org,client_user,'client','active') returning id into client_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.clients(organization_id,client_type,name,created_by)
    values(org,'individual','Docs test client',admin_member) returning id into client_record;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type,client_id)
    values(org,'Docs test project','Residential','Test',2026,admin_member,'architecture_only',client_record) returning id into project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project,architect_member,org,'employee',admin_member),(project,client_member,org,'client',admin_member);
  perform set_config('test.admin',admin_user::text,true);perform set_config('test.architect',architect_user::text,true);
  perform set_config('test.client',client_user::text,true);perform set_config('test.project',project::text,true);
end;$$;
set local role authenticated;
do $$
declare project uuid:=current_setting('test.project')::uuid; revision public.document_revisions; count_rows integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.architect'),true);
  revision:=public.create_project_document(project,'Floor plan','architectural','plan.pdf','application/pdf',100,'Initial issue');
  insert into storage.objects(bucket_id,name,metadata) values('project-documents',revision.storage_path,'{"size":100,"mimetype":"application/pdf"}'::jsonb);
  perform public.submit_document_revision(revision.id);
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  if exists(select 1 from public.document_revisions where id=revision.id) then raise exception 'Pending revision visible to client'; end if;
  if exists(select 1 from storage.objects where name=revision.storage_path) then raise exception 'Pending file visible to client'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  perform public.decide_document_revision(revision.id,'approved','Approved');
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  if exists(select 1 from public.document_revisions where id=revision.id) then raise exception 'Unshared revision visible to client'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
  perform public.set_document_client_visibility(revision.id,true);
  perform set_config('request.jwt.claim.sub',current_setting('test.client'),true);
  select count(*) into count_rows from public.document_revisions where id=revision.id;
  if count_rows<>1 then raise exception 'Shared approved revision not visible'; end if;
  select count(*) into count_rows from storage.objects where name=revision.storage_path;
  if count_rows<>1 then raise exception 'Shared file not visible'; end if;
  raise notice 'PASS: client revision and file visibility require approval and sharing';
end;$$;
rollback;
