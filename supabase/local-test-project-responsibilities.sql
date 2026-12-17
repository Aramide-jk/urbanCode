-- Isolated PostgreSQL fixture only; rollback leaves no team or project data.
begin;
do $$
declare org uuid; other_org uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  second_admin_user uuid:=gen_random_uuid(); worker_user uuid:=gen_random_uuid();
  foreign_user uuid:=gen_random_uuid(); invitee_user uuid:=gen_random_uuid(); client_user uuid:=gen_random_uuid();
  admin_member uuid; worker_member uuid; foreign_member uuid; client_member uuid;
  project_a uuid; project_b uuid; foreign_project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into public.organizations(id,name,slug) values(other_org,'Other org','other-responsibility-test');
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'responsibility-admin@example.invalid',now()),
    (second_admin_user,'responsibility-admin-two@example.invalid',now()),
    (worker_user,'responsibility-worker@example.invalid',now()),
    (foreign_user,'responsibility-foreign@example.invalid',now()),
    (invitee_user,'new-accountant@example.invalid',now()),
    (client_user,'responsibility-client@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into admin_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,second_admin_user,'super_admin','active');
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,worker_user,'site_engineer','active') returning id into worker_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(other_org,foreign_user,'accountant','active') returning id into foreign_member;
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,client_user,'client','active') returning id into client_member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Responsibility A','Residential','Test',2026,admin_member,'urban_code_development') returning id into project_a;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Responsibility B','Residential','Test',2026,admin_member,'urban_code_development') returning id into project_b;
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(other_org,'Foreign project','Commercial','Test',2026,foreign_member,'urban_code_development') returning id into foreign_project;
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project_a,worker_member,org,'employee',admin_member);
  insert into public.project_members(project_id,membership_id,organization_id,access_kind,assigned_by)
    values(project_a,client_member,org,'client',admin_member);
  insert into public.project_members(project_id,membership_id,organization_id,access_kind)
    values(foreign_project,foreign_member,other_org,'employee');
  perform set_config('test.resp_admin_user',admin_user::text,true);
  perform set_config('test.resp_admin_two_user',second_admin_user::text,true);
  perform set_config('test.resp_worker_user',worker_user::text,true);
  perform set_config('test.resp_foreign_user',foreign_user::text,true);
  perform set_config('test.resp_invitee_user',invitee_user::text,true);
  perform set_config('test.resp_client_user',client_user::text,true);
  perform set_config('test.resp_worker_member',worker_member::text,true);
  perform set_config('test.resp_foreign_member',foreign_member::text,true);
  perform set_config('test.resp_a',project_a::text,true);
  perform set_config('test.resp_b',project_b::text,true);
  perform set_config('test.resp_foreign_project',foreign_project::text,true);
end;$$;
set local role authenticated;
do $$
declare project_a uuid:=current_setting('test.resp_a')::uuid;
  project_b uuid:=current_setting('test.resp_b')::uuid;
  worker uuid:=current_setting('test.resp_worker_member')::uuid;
  foreign_member uuid:=current_setting('test.resp_foreign_member')::uuid;
  result jsonb; invitation jsonb; claimed public.organization_memberships; audit_count integer; visible_count integer;
begin
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  invitation:=public.issue_team_invitation('new-accountant@example.invalid','accountant',array[project_a]);
  if invitation->>'id' is null then raise exception 'Accountant invitation was not issued'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_invitee_user'),true);
  claimed:=public.claim_team_invitation(invitation->>'token');
  if claimed.role<>'accountant' or not exists(select 1 from public.project_members
    where project_id=project_a and membership_id=claimed.id and access_kind='employee') then
    raise exception 'Accountant invitation claim did not assign employee project access'; end if;
  select count(*) into visible_count from public.assigned_operational_project_summaries('accounting');
  if visible_count<>1 or not exists(select 1 from public.assigned_operational_project_summaries('accounting') s
    where s->>'id'=project_a::text and s->>'title'='Responsibility A' and not(s ? 'budget_ngn')) then
    raise exception 'Accountant project summaries are missing or overexposed'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  invitation:=public.issue_team_invitation('new-procurement@example.invalid','procurement_officer',array[project_a]);
  if invitation->>'id' is null then raise exception 'Procurement invitation was not issued'; end if;
  perform public.set_team_member_access(worker,'procurement_officer','active',array[project_a]);
  result:=public.set_project_responsibilities(project_a,worker,array['accounting','procurement','accounting'],'{}'::text[]);
  if result->'responsibilities'<>'["accounting","procurement"]'::jsonb then raise exception 'Responsibilities not sorted and deduplicated'; end if;
  select count(*) into audit_count from public.audit_events where entity_type='project_responsibilities' and entity_id=worker;
  perform public.set_project_responsibilities(project_a,worker,array['accounting','procurement'],'{}'::text[]);
  if (select count(*) from public.audit_events where entity_type='project_responsibilities' and entity_id=worker)<>audit_count then
    raise exception 'Identical retry added an audit event'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_two_user'),true);
  perform public.set_project_responsibilities(project_a,worker,array['accounting','procurement','storekeeping'],
    array['accounting','procurement']);
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  begin
    perform public.set_project_responsibilities(project_a,worker,array['accounting'],array['accounting','procurement']);
    raise exception 'Stale responsibility update accepted';
  exception when serialization_failure then null;
  end;
  perform public.set_project_responsibilities(project_a,worker,array['accounting','procurement','storekeeping'],
    array['accounting','procurement']);
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_worker_user'),true);
  if not public.has_project_responsibility(project_a,'procurement') or not public.has_project_responsibility(project_a,'accounting') then
    raise exception 'Worker cannot access assigned responsibilities'; end if;
  if public.has_project_responsibility(project_b,'procurement') or public.has_project_responsibility(project_a,'site_reporting') then
    raise exception 'Worker gained an unassigned responsibility'; end if;
  select count(*) into visible_count from public.assigned_operational_project_summaries('procurement');
  if visible_count<>1 or not exists(select 1 from public.assigned_operational_project_summaries('procurement') s
    where s->>'id'=project_a::text) then raise exception 'Procurement officer sees wrong project summaries'; end if;
  begin
    perform public.set_project_responsibilities(project_a,worker,array['storekeeping'],'{}'::text[]);
    raise exception 'Worker changed own responsibilities';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  begin
    perform public.set_project_responsibilities(project_b,worker,array['procurement'],'{}'::text[]);
    raise exception 'Unassigned project responsibility accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_project_responsibilities(project_a,foreign_member,array['procurement'],'{}'::text[]);
    raise exception 'Cross-organization responsibility accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_project_responsibilities(project_a,worker,array['unknown'],'{}'::text[]);
    raise exception 'Unknown responsibility accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.set_team_member_access(worker,'procurement_officer','active',array[project_a]);
  if (select count(*) from public.project_member_responsibilities where project_id=project_a and membership_id=worker)<>3 then
    raise exception 'Unchanged project assignment lost responsibilities'; end if;
  perform public.set_team_member_access(worker,'site_engineer','active',array[project_a,project_b]);
  perform public.set_project_responsibilities(project_a,worker,array['procurement'],
    array['accounting','procurement','storekeeping']);
  perform public.set_project_responsibilities(project_b,worker,array['accounting'],'{}'::text[]);
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_worker_user'),true);
  if (select count(*) from public.assigned_operational_project_summaries('procurement'))<>1 or
    not exists(select 1 from public.assigned_operational_project_summaries('procurement') s where s->>'id'=project_a::text) or
    (select count(*) from public.assigned_operational_project_summaries('accounting'))<>1 or
    not exists(select 1 from public.assigned_operational_project_summaries('accounting') s where s->>'id'=project_b::text) then
    raise exception 'Operational project summaries mixed procurement and accounting assignments'; end if;
  begin
    perform public.assigned_operational_project_summaries('site_reporting');
    raise exception 'Unsupported operational list accepted';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  perform public.set_team_member_access(worker,'site_engineer','suspended','{}'::uuid[]);
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_worker_user'),true);
  if public.has_project_responsibility(project_a,'procurement') then raise exception 'Suspended worker retained access'; end if;
  if exists(select 1 from public.assigned_operational_project_summaries('procurement')) or
    exists(select 1 from public.assigned_operational_project_summaries('accounting')) then
    raise exception 'Suspended worker sees project summaries'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_admin_user'),true);
  begin
    perform public.set_project_responsibilities(project_a,worker,array['procurement'],'{}'::text[]);
    raise exception 'Suspended worker accepted responsibility';
  exception when invalid_parameter_value then null;
  end;
  perform public.set_team_member_access(worker,'accountant','active',array[project_a]);
  result:=public.set_project_responsibilities(project_a,worker,'{}'::text[],'{}'::text[]);
  if result->'responsibilities'<>'[]'::jsonb then raise exception 'Responsibilities not cleared'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_worker_user'),true);
  if public.has_project_responsibility(project_a,'procurement') then raise exception 'Revoked responsibility retained'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_foreign_user'),true);
  select count(*) into visible_count from public.assigned_operational_project_summaries('accounting');
  if visible_count<>1 or not exists(select 1 from public.assigned_operational_project_summaries('accounting') s
    where s->>'id'=current_setting('test.resp_foreign_project')) then
    raise exception 'Foreign accountant sees wrong organization project summaries'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.resp_client_user'),true);
  if exists(select 1 from public.assigned_operational_project_summaries('accounting')) then
    raise exception 'Client saw operational project summaries'; end if;
  raise notice 'PASS: new roles, multi-responsibility, retry, revocation, project/org isolation and suspension';
end;$$;
rollback;
