-- Isolated PostgreSQL fixture only; rollback leaves no accounts or invitations.
begin;
do $$
declare org uuid; admin_user uuid:=gen_random_uuid(); invitee uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); member uuid; project uuid;
begin
  select id into org from public.organizations where slug='urban-code';
  insert into auth.users(id,email,email_confirmed_at) values
    (admin_user,'invite-admin@example.invalid',now()),(invitee,'invite-target@example.invalid',now()),(stranger,'invite-stranger@example.invalid',now());
  insert into public.organization_memberships(organization_id,user_id,role,status)
    values(org,admin_user,'super_admin','active') returning id into member;
  perform set_config('request.jwt.claim.sub',admin_user::text,true);
  insert into public.projects(organization_id,title,category,location,year,created_by,project_type)
    values(org,'Invitation test','Residential','Test',2026,member,'urban_code_development') returning id into project;
  perform set_config('test.invitee',invitee::text,true);
  perform set_config('test.stranger',stranger::text,true);
  perform set_config('test.project',project::text,true);
end;
$$;
set local role authenticated;
do $$
declare invitation jsonb; claimed public.organization_memberships;
begin
  invitation:=public.issue_team_invitation('invite-target@example.invalid','site_engineer',array[current_setting('test.project')::uuid]);
  if length(invitation->>'token')<>64 then raise exception 'Unexpected invitation token'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.stranger'),true);
  begin
    perform public.claim_team_invitation(invitation->>'token');
    raise exception 'Wrong email accepted invitation';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',current_setting('test.invitee'),true);
  claimed:=public.claim_team_invitation(invitation->>'token');
  if claimed.role<>'site_engineer' or claimed.status<>'active' then raise exception 'Wrong membership granted'; end if;
  if not exists(select 1 from public.project_members where membership_id=claimed.id and project_id=current_setting('test.project')::uuid) then
    raise exception 'Assigned project missing';
  end if;
  begin
    perform public.claim_team_invitation(invitation->>'token');
    raise exception 'Invitation token reused';
  exception when object_not_in_prerequisite_state then null;
  end;
  raise notice 'PASS: invitation issue, wrong-email denial, assigned membership claim and replay denial';
end;
$$;
rollback;
