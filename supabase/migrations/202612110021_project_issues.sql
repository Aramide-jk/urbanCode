-- Site issues are internal project records. Uploads are upload-first; Storage
-- RLS allows only assigned issue participants and metadata reveals object reads.
-- Rollback: remove Storage trigger/policies and bucket, RPCs/triggers/functions,
-- tables/indexes, and finally the additive daily-report composite index.

create unique index daily_reports_id_project_unique on public.daily_reports(id,project_id);

create table public.project_issues (
  id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  daily_report_id uuid,
  description text not null check(length(trim(description)) between 3 and 2000),
  urgency text not null check(urgency in ('low','normal','high','critical')),
  help_required text not null default '' check(length(trim(help_required))<=1000),
  status text not null default 'open' check(status in ('open','in_progress','resolved','closed')),
  reported_by uuid not null,
  assigned_to uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  closed_at timestamptz,
  unique(id,organization_id,project_id),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(daily_report_id,project_id) references public.daily_reports(id,project_id) on delete restrict,
  foreign key(reported_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(assigned_to,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((status in ('resolved','closed'))=(resolved_at is not null)),
  check((status='closed')=(closed_at is not null))
);
-- Project issue screens filter by project/status/recent creation; this also
-- serves the project's active issue list. Events/photos use issue_id histories.
create index project_issues_project_status_recent on public.project_issues(project_id,status,created_at desc);

create table public.project_issue_events (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null,
  organization_id uuid not null,
  project_id uuid not null,
  action text not null check(action in ('created','status_changed','corrected','photo_added')),
  actor_membership_id uuid not null,
  before_data jsonb,
  after_data jsonb,
  reason text not null default '',
  created_at timestamptz not null default now(),
  foreign key(issue_id,organization_id,project_id) references public.project_issues(id,organization_id,project_id) on delete restrict,
  foreign key(actor_membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index project_issue_events_issue_recent on public.project_issue_events(issue_id,created_at desc);
-- Idempotency keys live in after_data so the public event shape stays stable.
create unique index project_issue_events_idempotency on public.project_issue_events
  (issue_id,(after_data->>'idempotency_key')) where action in ('status_changed','corrected') and after_data ? 'idempotency_key';

create table public.project_issue_photos (
  id uuid primary key,
  issue_id uuid not null,
  organization_id uuid not null,
  project_id uuid not null,
  storage_path text not null unique,
  content_type text not null check(content_type in ('image/jpeg','image/png','image/webp')),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  unique(issue_id,id),
  foreign key(issue_id,organization_id,project_id) references public.project_issues(id,organization_id,project_id) on delete restrict,
  foreign key(uploaded_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index project_issue_photos_issue on public.project_issue_photos(issue_id,created_at);

create or replace function public.project_issue_can_read(_issue_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.project_issues i join public.organization_memberships m on m.organization_id=i.organization_id
    where i.id=_issue_id and m.user_id=auth.uid() and m.status='active' and
      (m.role='super_admin' or exists(select 1 from public.project_members pm where pm.project_id=i.project_id
        and pm.membership_id=m.id and pm.access_kind='employee')));
$$;

create or replace function public.project_issue_can_manage(_issue_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.project_issues i join public.organization_memberships m on m.organization_id=i.organization_id
    where i.id=_issue_id and m.user_id=auth.uid() and m.status='active' and
      (m.role='super_admin' or (m.role in ('project_manager','site_manager') and exists(select 1 from public.project_members pm
        where pm.project_id=i.project_id and pm.membership_id=m.id and pm.organization_id=i.organization_id and pm.access_kind='employee'))));
$$;

create or replace function public.project_issue_can_upload(_issue_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.project_issues i join public.organization_memberships m on m.organization_id=i.organization_id
    where i.id=_issue_id and i.status in ('open','in_progress') and m.user_id=auth.uid() and m.status='active' and
      (m.role='super_admin' or (exists(select 1 from public.project_members pm where pm.project_id=i.project_id
        and pm.membership_id=m.id and pm.organization_id=i.organization_id and pm.access_kind='employee') and
        (m.id=i.reported_by or m.id=i.assigned_to or m.role in ('project_manager','site_manager')))));
$$;

alter table public.project_issues enable row level security;
alter table public.project_issue_events enable row level security;
alter table public.project_issue_photos enable row level security;
create policy project_issues_read_internal on public.project_issues for select to authenticated using(public.project_issue_can_read(id));
create policy project_issue_events_read_internal on public.project_issue_events for select to authenticated using(public.project_issue_can_read(issue_id));
create policy project_issue_photos_read_internal on public.project_issue_photos for select to authenticated using(public.project_issue_can_read(issue_id));
revoke all on public.project_issues,public.project_issue_events,public.project_issue_photos from public,anon,authenticated;
grant select on public.project_issues,public.project_issue_events,public.project_issue_photos to authenticated;

create or replace function public.guard_project_issue_immutability()
returns trigger language plpgsql set search_path='' as $$
begin raise exception using errcode='23514',message='Issue history is managed through its RPCs and cannot be directly changed'; end;$$;
create trigger project_issue_events_immutable before update or delete on public.project_issue_events
  for each row execute function public.guard_project_issue_immutability();
create trigger project_issue_photos_immutable before update or delete on public.project_issue_photos
  for each row execute function public.guard_project_issue_immutability();

create or replace function public.project_issue_assignable_members(_project_id uuid)
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.projects p join public.organization_memberships m on m.organization_id=p.organization_id
    where p.id=_project_id and p.archived_at is null and m.user_id=auth.uid() and m.status='active' and
      (m.role='super_admin' or (m.role in ('project_manager','site_manager') and exists(select 1 from public.project_members pm
        where pm.project_id=p.id and pm.membership_id=m.id and pm.access_kind='employee')))) then
    raise exception using errcode='42501',message='Assigned project manager, site manager, or Super Admin required';
  end if;
  return query select jsonb_build_object('id',m.id,'full_name',pr.full_name,'role',m.role)
    from public.project_members pm join public.organization_memberships m on m.id=pm.membership_id and m.organization_id=pm.organization_id
    join public.profiles pr on pr.id=m.user_id
    where pm.project_id=_project_id and pm.access_kind='employee' and m.status='active'
    order by pr.full_name,m.role,m.id;
end;$$;

create or replace function public.create_project_issue(
  _issue_id uuid,_project_id uuid,_daily_report_id uuid,_description text,_urgency text,_help_required text
) returns public.project_issues language plpgsql security definer set search_path='' as $$
declare p public.projects; actor public.organization_memberships; prior public.project_issues; created public.project_issues;
begin
  if _issue_id is null or length(trim(coalesce(_description,''))) not between 3 and 2000
    or _urgency not in ('low','normal','high','critical') or _help_required is null or length(trim(_help_required))>1000 then
    raise exception using errcode='22023',message='Invalid project issue details'; end if;
  select * into p from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=p.organization_id and m.user_id=auth.uid() and m.status='active'
    and (m.role='super_admin' or (m.role in ('project_manager','site_manager','site_engineer') and exists(select 1 from public.project_members pm
      where pm.project_id=p.id and pm.membership_id=m.id and pm.organization_id=p.organization_id and pm.access_kind='employee')));
  if not found then raise exception using errcode='42501',message='Assigned project staff required to report an issue'; end if;
  if _daily_report_id is not null and not exists(select 1 from public.daily_reports r where r.id=_daily_report_id and r.project_id=_project_id) then
    raise exception using errcode='22023',message='Daily report must belong to the same project'; end if;
  perform pg_advisory_xact_lock(hashtextextended(_issue_id::text,0));
  select * into prior from public.project_issues where id=_issue_id;
  if found then
    if prior.organization_id=p.organization_id and prior.project_id=p.id and prior.daily_report_id is not distinct from _daily_report_id
      and prior.reported_by=actor.id and prior.description=trim(_description) and prior.urgency=_urgency and prior.help_required=trim(_help_required) then return prior; end if;
    raise exception using errcode='40001',message='Issue idempotency key reused with different details';
  end if;
  insert into public.project_issues(id,organization_id,project_id,daily_report_id,description,urgency,help_required,reported_by)
    values(_issue_id,p.organization_id,p.id,_daily_report_id,trim(_description),_urgency,trim(_help_required),actor.id) returning * into created;
  insert into public.project_issue_events(issue_id,organization_id,project_id,action,actor_membership_id,after_data)
    values(created.id,p.organization_id,p.id,'created',actor.id,to_jsonb(created));
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(p.organization_id,p.id,actor.id,'project_issue',created.id,'created',to_jsonb(created));
  return created;
end;$$;

create or replace function public.update_project_issue(
  _issue_id uuid,_status text,_assigned_to uuid,_reason text,_idempotency_key uuid
) returns public.project_issues language plpgsql security definer set search_path='' as $$
declare i public.project_issues; actor public.organization_memberships; target public.organization_memberships; prior public.project_issue_events; saved public.project_issues;
  before_value jsonb; after_value jsonb; allowed_transition boolean;
begin
  select * into i from public.project_issues where id=_issue_id for update;
  if not found then raise exception using errcode='P0002',message='Issue unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
    and (m.role='super_admin' or (m.role in ('project_manager','site_manager') and exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id and pm.access_kind='employee')));
  if not found then raise exception using errcode='42501',message='Assigned manager or Super Admin required'; end if;
  if _idempotency_key is null or _status not in ('open','in_progress','resolved','closed') or length(trim(coalesce(_reason,''))) not between 3 and 1000 then
    raise exception using errcode='22023',message='Invalid issue update'; end if;
  select * into prior from public.project_issue_events e where e.issue_id=i.id and e.after_data->>'idempotency_key'=_idempotency_key::text;
  if found then
    if prior.action='status_changed' and prior.actor_membership_id=actor.id and prior.reason=trim(_reason)
      and prior.after_data->>'status'=_status and prior.after_data->>'assigned_to' is not distinct from _assigned_to::text then return i; end if;
    raise exception using errcode='40001',message='Issue event key reused with changed details';
  end if;
  if _assigned_to is not null then
    select m.* into target from public.organization_memberships m join public.project_members pm on pm.membership_id=m.id and pm.organization_id=m.organization_id
      where m.id=_assigned_to and m.organization_id=i.organization_id and m.status='active' and pm.project_id=i.project_id and pm.access_kind='employee';
    if not found then raise exception using errcode='22023',message='Assignee must be active and assigned to this project'; end if;
  end if;
  allowed_transition:=(_status=i.status and _assigned_to is distinct from i.assigned_to and i.status in ('open','in_progress'))
    or (i.status='open' and _status in ('in_progress','resolved'))
    or (i.status='in_progress' and _status='resolved')
    or (i.status='resolved' and _status in ('closed','in_progress'))
    or (i.status='closed' and _status='in_progress');
  if not allowed_transition then raise exception using errcode='23514',message='Invalid issue status transition or no changes supplied'; end if;
  before_value:=jsonb_build_object('status',i.status,'assigned_to',i.assigned_to,'resolved_at',i.resolved_at,'closed_at',i.closed_at);
  update public.project_issues set status=_status,assigned_to=_assigned_to,updated_at=clock_timestamp(),
    resolved_at=case when _status='resolved' and i.status<>'resolved' then clock_timestamp() when _status='in_progress' and i.status in ('resolved','closed') then null else i.resolved_at end,
    closed_at=case when _status='closed' then clock_timestamp() when _status='in_progress' and i.status='closed' then null else i.closed_at end
    where id=i.id returning * into saved;
  after_value:=jsonb_build_object('idempotency_key',_idempotency_key,'status',saved.status,'assigned_to',saved.assigned_to,
    'resolved_at',saved.resolved_at,'closed_at',saved.closed_at);
  insert into public.project_issue_events(issue_id,organization_id,project_id,action,actor_membership_id,before_data,after_data,reason)
    values(i.id,i.organization_id,i.project_id,'status_changed',actor.id,before_value,after_value,trim(_reason));
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(i.organization_id,i.project_id,actor.id,'project_issue',i.id,'status_changed',before_value,after_value||jsonb_build_object('reason',trim(_reason)));
  return saved;
end;$$;

create or replace function public.correct_project_issue(
  _issue_id uuid,_description text,_urgency text,_help_required text,_reason text,_idempotency_key uuid
) returns public.project_issues language plpgsql security definer set search_path='' as $$
declare i public.project_issues; actor public.organization_memberships; prior public.project_issue_events; saved public.project_issues; before_value jsonb; after_value jsonb;
begin
  select * into i from public.project_issues where id=_issue_id for update;
  if not found then raise exception using errcode='P0002',message='Issue unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
    and (m.role='super_admin' or (m.role in ('project_manager','site_manager') and exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id and pm.access_kind='employee')));
  if not found then raise exception using errcode='42501',message='Assigned manager or Super Admin required'; end if;
  if _idempotency_key is null or length(trim(coalesce(_description,''))) not between 3 and 2000 or _urgency not in ('low','normal','high','critical')
    or _help_required is null or length(trim(_help_required))>1000 or length(trim(coalesce(_reason,''))) not between 3 and 1000 then raise exception using errcode='22023',message='Invalid issue correction'; end if;
  select * into prior from public.project_issue_events e where e.issue_id=i.id and e.after_data->>'idempotency_key'=_idempotency_key::text;
  if found then
    if prior.action='corrected' and prior.actor_membership_id=actor.id and prior.reason=trim(_reason)
      and prior.after_data->>'description'=trim(_description) and prior.after_data->>'urgency'=_urgency
      and prior.after_data->>'help_required'=trim(_help_required) then return i; end if;
    raise exception using errcode='40001',message='Issue event key reused with changed details';
  end if;
  if i.status not in ('open','in_progress') then raise exception using errcode='55000',message='Only open or in-progress issues can be corrected'; end if;
  before_value:=jsonb_build_object('description',i.description,'urgency',i.urgency,'help_required',i.help_required);
  update public.project_issues set description=trim(_description),urgency=_urgency,help_required=trim(_help_required),updated_at=clock_timestamp()
    where id=i.id returning * into saved;
  after_value:=jsonb_build_object('idempotency_key',_idempotency_key,'description',saved.description,'urgency',saved.urgency,'help_required',saved.help_required);
  insert into public.project_issue_events(issue_id,organization_id,project_id,action,actor_membership_id,before_data,after_data,reason)
    values(i.id,i.organization_id,i.project_id,'corrected',actor.id,before_value,after_value,trim(_reason));
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(i.organization_id,i.project_id,actor.id,'project_issue',i.id,'corrected',before_value,after_value||jsonb_build_object('reason',trim(_reason)));
  return saved;
end;$$;

create or replace function public.attach_project_issue_photo(_issue_id uuid,_photo_id uuid,_storage_path text,_content_type text)
returns public.project_issue_photos language plpgsql security definer set search_path='' as $$
declare i public.project_issues; actor public.organization_memberships; prior public.project_issue_photos; obj storage.objects; saved public.project_issue_photos; byte_count bigint;
begin
  if _photo_id is null or _content_type not in ('image/jpeg','image/png','image/webp') or
    _storage_path !~* ('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'||_photo_id::text||'/[a-f0-9]{64}[.](jpg|jpeg|png|webp)$')
    or split_part(_storage_path,'/',5) !~ '^[a-f0-9]{64}[.](jpg|jpeg|png|webp)$' then
    raise exception using errcode='22023',message='Invalid issue photo path or content type'; end if;
  select * into i from public.project_issues where id=_issue_id for update;
  if not found then raise exception using errcode='P0002',message='Issue unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
    and (m.role='super_admin' or (exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id
      and pm.organization_id=i.organization_id and pm.access_kind='employee') and (m.id=i.reported_by or m.id=i.assigned_to or m.role in ('project_manager','site_manager'))));
  if not found then raise exception using errcode='42501',message='Issue reporter, assignee, assigned manager, or Super Admin required'; end if;
  if _storage_path !~* ('^'||i.organization_id::text||'/'||i.project_id::text||'/'||i.id::text||'/'||_photo_id::text||'/[a-f0-9]{64}[.]'||case _content_type when 'image/jpeg' then '(jpg|jpeg)' when 'image/png' then 'png' else 'webp' end||'$')
    or split_part(_storage_path,'/',5) !~ '^[a-f0-9]{64}[.](jpg|jpeg|png|webp)$' then
    raise exception using errcode='22023',message='Issue photo path does not match its organization, project, issue, photo ID, and lowercase SHA-256'; end if;
  select * into prior from public.project_issue_photos where id=_photo_id;
  if found then
    if prior.issue_id=i.id and prior.organization_id=i.organization_id and prior.project_id=i.project_id and prior.storage_path=_storage_path
      and prior.content_type=_content_type and prior.uploaded_by=actor.id then return prior; end if;
    raise exception using errcode='40001',message='Photo ID already attached with different details';
  end if;
  if i.status not in ('open','in_progress') then raise exception using errcode='55000',message='Photos can only be attached to open or in-progress issues'; end if;
  select * into obj from storage.objects o where o.bucket_id='issue-evidence' and o.name=_storage_path;
  if not found or obj.metadata->>'mimetype' is distinct from _content_type or coalesce(obj.metadata->>'size','') !~ '^[0-9]{1,10}$' then
    raise exception using errcode='22023',message='Uploaded object is missing or has invalid MIME or size metadata'; end if;
  byte_count:=(obj.metadata->>'size')::bigint;
  if byte_count not between 1 and 8388608 then raise exception using errcode='22023',message='Issue photos must be no larger than 8 MB'; end if;
  insert into public.project_issue_photos(id,issue_id,organization_id,project_id,storage_path,content_type,uploaded_by)
    values(_photo_id,i.id,i.organization_id,i.project_id,_storage_path,_content_type,actor.id) returning * into saved;
  insert into public.project_issue_events(issue_id,organization_id,project_id,action,actor_membership_id,after_data)
    values(i.id,i.organization_id,i.project_id,'photo_added',actor.id,jsonb_build_object('photo_id',saved.id,'storage_path',saved.storage_path,'content_type',saved.content_type));
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(i.organization_id,i.project_id,actor.id,'project_issue',i.id,'photo_added',to_jsonb(saved));
  return saved;
end;$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('issue-evidence','issue-evidence',false,8388608,array['image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy issue_evidence_upload on storage.objects for insert to authenticated with check(
  bucket_id='issue-evidence' and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-f0-9]{64}[.](jpg|jpeg|png|webp)$' and
  split_part(name,'/',5) ~ '^[a-f0-9]{64}[.](jpg|jpeg|png|webp)$' and
  case when split_part(name,'/',1)~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and split_part(name,'/',2)~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and split_part(name,'/',3)~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.project_issue_can_upload(split_part(name,'/',3)::uuid) and exists(select 1 from public.project_issues i
      where i.id=split_part(name,'/',3)::uuid and i.organization_id::text=split_part(name,'/',1) and i.project_id::text=split_part(name,'/',2)) else false end and
  metadata->>'mimetype' in ('image/jpeg','image/png','image/webp') and case when coalesce(metadata->>'size','')~'^[0-9]{1,10}$' then (metadata->>'size')::bigint between 1 and 8388608 else false end);
create policy issue_evidence_read_registered on storage.objects for select to authenticated using(
  bucket_id='issue-evidence' and exists(select 1 from public.project_issue_photos p where p.storage_path=name and public.project_issue_can_read(p.issue_id)));

create or replace function public.guard_issue_evidence_object_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare issue_row public.project_issues; ext text; expected_mimetype text;
begin
  if new.bucket_id is distinct from 'issue-evidence' then return new; end if;
  if new.name !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-f0-9]{64}[.](jpg|jpeg|png|webp)$'
    or split_part(new.name,'/',5) !~ '^[a-f0-9]{64}[.](jpg|jpeg|png|webp)$'
    or coalesce(new.metadata->>'size','') !~ '^[0-9]{1,10}$' then raise exception using errcode='42501',message='Issue photo path or file metadata is invalid'; end if;
  -- The validated path contains no dots until its final file extension.
  ext:=lower(split_part(new.name,'.',2));
  expected_mimetype:=case when ext in ('jpg','jpeg') then 'image/jpeg' when ext='png' then 'image/png' else 'image/webp' end;
  if new.metadata->>'mimetype' is distinct from expected_mimetype
    or (new.metadata->>'size')::bigint not between 1 and 8388608 then raise exception using errcode='22023',message='Issue photo must be a matching JPEG, PNG, or WebP no larger than 8 MB'; end if;
  select * into issue_row from public.project_issues where id=split_part(new.name,'/',3)::uuid for update;
  if not found or issue_row.organization_id::text<>split_part(new.name,'/',1) or issue_row.project_id::text<>split_part(new.name,'/',2)
    or issue_row.status not in ('open','in_progress') or not public.project_issue_can_upload(issue_row.id) then
    raise exception using errcode='42501',message='Issue is unavailable for photo upload'; end if;
  return new;
end;$$;
create trigger issue_evidence_object_insert_guard before insert on storage.objects for each row execute function public.guard_issue_evidence_object_insert();
create or replace function public.guard_issue_evidence_object_immutability()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.bucket_id='issue-evidence' or (tg_op='UPDATE' and new.bucket_id='issue-evidence') then
    raise exception using errcode='55000',message='Issue evidence cannot be overwritten or deleted'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;$$;
create trigger issue_evidence_object_immutable before update or delete on storage.objects for each row execute function public.guard_issue_evidence_object_immutability();

revoke all on function public.project_issue_can_read(uuid),public.project_issue_can_manage(uuid),public.project_issue_can_upload(uuid),
  public.project_issue_assignable_members(uuid),public.create_project_issue(uuid,uuid,uuid,text,text,text),
  public.update_project_issue(uuid,text,uuid,text,uuid),public.correct_project_issue(uuid,text,text,text,text,uuid),
  public.attach_project_issue_photo(uuid,uuid,text,text),public.guard_project_issue_immutability(),public.guard_issue_evidence_object_insert(),
  public.guard_issue_evidence_object_immutability() from public,anon,authenticated,service_role;
grant execute on function public.project_issue_can_read(uuid),public.project_issue_can_manage(uuid),public.project_issue_can_upload(uuid),
  public.project_issue_assignable_members(uuid),public.create_project_issue(uuid,uuid,uuid,text,text,text),
  public.update_project_issue(uuid,text,uuid,text,uuid),public.correct_project_issue(uuid,text,text,text,text,uuid),
  public.attach_project_issue_photo(uuid,uuid,text,text) to authenticated;
-- RLS policies and Storage INSERT checks invoke these boolean helpers as the
-- caller; keep them executable but return only the caller-scoped answer.
grant execute on function public.project_issue_can_read(uuid),public.project_issue_can_upload(uuid) to authenticated;
