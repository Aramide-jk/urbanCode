-- Disposable local Supabase/Postgres fixture; all fixture rows are rolled back.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); pm_user uuid:=gen_random_uuid(); engineer_user uuid:=gen_random_uuid();
  client_user uuid:=gen_random_uuid(); outsider_user uuid:=gen_random_uuid(); engineer_b_user uuid:=gen_random_uuid();
  admin_member uuid; pm_member uuid; engineer_member uuid; client_member uuid; outsider_member uuid; engineer_b_member uuid;
  project_a uuid; project_b uuid; report_a uuid:=gen_random_uuid(); report_b uuid:=gen_random_uuid(); issue_id uuid:=gen_random_uuid();
  create_key uuid:=gen_random_uuid(); correction_key uuid:=gen_random_uuid(); update_key uuid:=gen_random_uuid(); photo_id uuid:=gen_random_uuid();
  photo_hash text:=repeat('a',64); photo_path text; alternate_path text;
begin
  select id into org from public.organizations where slug='urban-code';
  if org is null then raise exception 'Expected local urban-code bootstrap organization'; end if;
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'issue-admin@example.invalid',now()),(pm_user,'issue-pm@example.invalid',now()),
    (engineer_user,'issue-engineer@example.invalid',now()),(client_user,'issue-client@example.invalid',now()),
    (outsider_user,'issue-outsider@example.invalid',now()),(engineer_b_user,'issue-engineer-b@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,pm_user,'project_manager','active') returning id into pm_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,engineer_user,'site_engineer','active') returning id into engineer_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,client_user,'client','active') returning id into client_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,outsider_user,'project_manager','active') returning id into outsider_member;
  insert into public.organization_memberships(organization_id,user_id,role,status) values(org,engineer_b_user,'site_engineer','active') returning id into engineer_b_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Issue Project A','Commercial','Fixture',2026,admin_member,'urban_code_development') returning id into project_a;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Issue Project B','Commercial','Fixture',2026,admin_member,'urban_code_development') returning id into project_b;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by) values
    (project_a,pm_member,org,'employee',admin_member),(project_a,engineer_member,org,'employee',admin_member),
    (project_a,client_member,org,'client',admin_member),(project_b,engineer_b_member,org,'employee',admin_member);
  insert into public.daily_reports(id,organization_id,project_id,author_membership_id,report_date,idempotency_key,activities)
    values(report_a,org,project_a,engineer_member,current_date,gen_random_uuid(),'Issue report fixture'),
          (report_b,org,project_b,engineer_b_member,current_date,gen_random_uuid(),'Other project report');
  photo_path:=org::text||'/'||project_a::text||'/'||issue_id::text||'/'||photo_id::text||'/'||photo_hash||'.jpg';
  alternate_path:=org::text||'/'||project_a::text||'/'||issue_id::text||'/'||photo_id::text||'/'||repeat('b',64)||'.jpg';
  perform set_config('test.issue.org',org::text,true); perform set_config('test.issue.admin',admin_user::text,true);
  perform set_config('test.issue.pm',pm_user::text,true); perform set_config('test.issue.engineer',engineer_user::text,true);
  perform set_config('test.issue.client',client_user::text,true); perform set_config('test.issue.outsider',outsider_user::text,true);
  perform set_config('test.issue.engineer_b',engineer_b_user::text,true); perform set_config('test.issue.project_a',project_a::text,true);
  perform set_config('test.issue.project_b',project_b::text,true); perform set_config('test.issue.report_a',report_a::text,true);
  perform set_config('test.issue.report_b',report_b::text,true); perform set_config('test.issue.issue_id',issue_id::text,true);
  perform set_config('test.issue.create_key',create_key::text,true); perform set_config('test.issue.correction_key',correction_key::text,true);
  perform set_config('test.issue.update_key',update_key::text,true); perform set_config('test.issue.photo_id',photo_id::text,true);
  perform set_config('test.issue.photo_hash',photo_hash,true); perform set_config('test.issue.photo_path',photo_path,true);
  perform set_config('test.issue.alternate_path',alternate_path,true); perform set_config('test.issue.engineer_member',engineer_member::text,true);
  perform set_config('test.issue.engineer_b_member',engineer_b_member::text,true);
end;$$;

set local role authenticated;
do $$
declare org uuid:=current_setting('test.issue.org')::uuid; p uuid:=current_setting('test.issue.project_a')::uuid;
  p2 uuid:=current_setting('test.issue.project_b')::uuid; issue_uuid uuid:=current_setting('test.issue.issue_id')::uuid;
  row_issue public.project_issues; correction_key uuid:=current_setting('test.issue.correction_key')::uuid;
  update_key uuid:=current_setting('test.issue.update_key')::uuid; photo public.project_issue_photos;
  assignment jsonb; cnt integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.issue.client'),true);
  begin perform public.create_project_issue(gen_random_uuid(),p,null,'Client issue denied','normal','');
    raise exception 'Expected client create denial'; exception when insufficient_privilege then null; end;
  if (select count(*) from public.project_issues)<>0 then raise exception 'Client can read project issues'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.issue.outsider'),true);
  begin perform public.create_project_issue(gen_random_uuid(),p,null,'Unassigned manager denied','high','Need urgent site support');
    raise exception 'Expected unassigned PM create denial'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',current_setting('test.issue.engineer'),true);
  begin perform public.create_project_issue(issue_uuid,p,current_setting('test.issue.report_b')::uuid,'Wrong project report','high','');
    raise exception 'Expected cross-project report denial'; exception when check_violation or invalid_parameter_value then null; end;
  begin perform public.create_project_issue(gen_random_uuid(),p,null,'Support text over limit','normal',repeat('x',1001));
    raise exception 'Expected overlong support text rejection'; exception when invalid_parameter_value then null; end;
  row_issue:=public.create_project_issue(issue_uuid,p,current_setting('test.issue.report_a')::uuid,'Loose conduit at east stair','high','Need a qualified electrician to secure the conduit');
  if row_issue.id<>issue_uuid or row_issue.status<>'open' or row_issue.reported_by<>current_setting('test.issue.engineer_member')::uuid then raise exception 'Issue create failed'; end if;
  if (public.create_project_issue(issue_uuid,p,current_setting('test.issue.report_a')::uuid,'Loose conduit at east stair','high','Need a qualified electrician to secure the conduit')).id<>issue_uuid then raise exception 'Create retry failed'; end if;
  if (select count(*) from public.project_issue_events where issue_id=issue_uuid and action='created')<>1 then raise exception 'Create retry duplicated event'; end if;
  begin perform public.update_project_issue(issue_uuid,'in_progress',null,'Engineer cannot transition',gen_random_uuid());
    raise exception 'Expected engineer transition denial'; exception when insufficient_privilege then null; end;
  begin perform public.project_issue_assignable_members(p);
    raise exception 'Expected engineer roster denial'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',current_setting('test.issue.pm'),true);
  select count(*) into cnt from public.project_issue_assignable_members(p);
  if cnt<>2 then raise exception 'Assignable employee list must include only the two project employees'; end if;
  row_issue:=public.update_project_issue(issue_uuid,'in_progress',current_setting('test.issue.engineer_member')::uuid,'Engineer assigned to repair',update_key);
  if row_issue.status<>'in_progress' or row_issue.assigned_to<>current_setting('test.issue.engineer_member')::uuid then raise exception 'Issue assignment transition failed'; end if;
  if (public.update_project_issue(issue_uuid,'in_progress',current_setting('test.issue.engineer_member')::uuid,'Engineer assigned to repair',update_key)).id<>issue_uuid then raise exception 'Status retry failed'; end if;
  begin perform public.update_project_issue(issue_uuid,'in_progress',null,'Changed retry',update_key);
    raise exception 'Expected changed status retry conflict'; exception when serialization_failure then null; end;
  begin perform public.update_project_issue(issue_uuid,'closed',current_setting('test.issue.engineer_member')::uuid,'Skip resolution',gen_random_uuid());
    raise exception 'Expected invalid transition denial'; exception when check_violation then null; end;
  begin perform public.update_project_issue(issue_uuid,'open',current_setting('test.issue.engineer_b_member')::uuid,'Cross-project assignment',gen_random_uuid());
    raise exception 'Expected cross-project assignee denial'; exception when invalid_parameter_value then null; end;
  row_issue:=public.correct_project_issue(issue_uuid,'Conduit detached from approved support','critical','Request a qualified electrician and replacement conduit','Correcting field description',correction_key);
  if row_issue.urgency<>'critical' or row_issue.description<>'Conduit detached from approved support'
    or row_issue.help_required<>'Request a qualified electrician and replacement conduit' then raise exception 'Issue correction failed'; end if;
  if (public.correct_project_issue(issue_uuid,'Conduit detached from approved support','critical','Request a qualified electrician and replacement conduit','Correcting field description',correction_key)).id<>issue_uuid then raise exception 'Correction retry failed'; end if;
  begin perform public.correct_project_issue(issue_uuid,'Changed correction','critical','Request different support','Different',correction_key);
    raise exception 'Expected correction retry conflict'; exception when serialization_failure then null; end;

  -- Upload-first Storage flow: the actual object is bound to the issue/photo hash.
  insert into storage.objects(bucket_id,name,metadata) values('issue-evidence',current_setting('test.issue.photo_path'),
    jsonb_build_object('mimetype','image/jpeg','size','2048'));
  photo:=public.attach_project_issue_photo(issue_uuid,current_setting('test.issue.photo_id')::uuid,current_setting('test.issue.photo_path'),'image/jpeg');
  if photo.issue_id<>issue_uuid or photo.content_type<>'image/jpeg' then raise exception 'Photo attachment failed'; end if;
  if (public.attach_project_issue_photo(issue_uuid,current_setting('test.issue.photo_id')::uuid,current_setting('test.issue.photo_path'),'image/jpeg')).id<>photo.id then raise exception 'Photo retry failed'; end if;
  begin perform public.attach_project_issue_photo(issue_uuid,current_setting('test.issue.photo_id')::uuid,current_setting('test.issue.alternate_path'),'image/jpeg');
    raise exception 'Expected same photo ID different hash conflict'; exception when serialization_failure then null; end;
  if (select count(*) from storage.objects where name=current_setting('test.issue.photo_path'))<>1 then raise exception 'Reporter cannot read attached photo object'; end if;

  row_issue:=public.update_project_issue(issue_uuid,'resolved',current_setting('test.issue.engineer_member')::uuid,'Repair completed',gen_random_uuid());
  if row_issue.resolved_at is null or row_issue.status<>'resolved' then raise exception 'Resolved timestamp missing'; end if;
  row_issue:=public.update_project_issue(issue_uuid,'closed',current_setting('test.issue.engineer_member')::uuid,'Reviewed and closed',gen_random_uuid());
  if row_issue.closed_at is null then raise exception 'Closed timestamp missing'; end if;
  row_issue:=public.update_project_issue(issue_uuid,'in_progress',current_setting('test.issue.engineer_member')::uuid,'Reopened for follow-up',gen_random_uuid());
  if row_issue.closed_at is not null or row_issue.resolved_at is not null then raise exception 'Reopen did not reset active timestamps'; end if;

  perform set_config('request.jwt.claim.sub',current_setting('test.issue.client'),true);
  if (select count(*) from public.project_issues where id=issue_uuid)<>0 then raise exception 'Client can read project issue'; end if;
  if (select count(*) from public.project_issue_events where issue_id=issue_uuid)<>0 then raise exception 'Client can read issue history'; end if;
  if (select count(*) from public.project_issue_photos where issue_id=issue_uuid)<>0 then raise exception 'Client can read issue photo metadata'; end if;
  if (select count(*) from storage.objects where name=current_setting('test.issue.photo_path'))<>0 then raise exception 'Client can read issue photo object'; end if;
  begin insert into storage.objects(bucket_id,name,metadata) values('issue-evidence',current_setting('test.issue.alternate_path'),jsonb_build_object('mimetype','image/jpeg','size','2048'));
    raise exception 'Expected client upload denial'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',current_setting('test.issue.admin'),true);
  if (select count(*) from public.project_issue_events where issue_id=issue_uuid)<7 then raise exception 'Issue history events missing'; end if;
  if (select count(*) from public.audit_events where entity_type='project_issue' and entity_id=issue_uuid)<7 then raise exception 'Issue audit events missing'; end if;
end;$$;
reset role;
-- Revoking assignment removes photo upload and metadata attachment rights from
-- the original reporter as well as any former assignee.
delete from public.project_members
 where project_id=current_setting('test.issue.project_a')::uuid
   and membership_id=current_setting('test.issue.engineer_member')::uuid;
set local role authenticated;
do $$
declare issue_uuid uuid:=current_setting('test.issue.issue_id')::uuid; photo_id uuid:=current_setting('test.issue.photo_id')::uuid;
  photo_path text:=current_setting('test.issue.photo_path');
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.issue.engineer'),true);
  if public.project_issue_can_upload(issue_uuid) then raise exception 'Revoked reporter retains upload authorization'; end if;
  begin perform public.attach_project_issue_photo(issue_uuid,photo_id,photo_path,'image/jpeg');
    raise exception 'Expected revoked reporter attachment denial'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects(bucket_id,name,metadata) values('issue-evidence',photo_path,jsonb_build_object('mimetype','image/jpeg','size','2048'));
    raise exception 'Expected revoked reporter upload denial'; exception when insufficient_privilege then null; end;
end;$$;
reset role;
rollback;
