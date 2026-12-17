-- Versioned project documents and internal approval history. Decisions by external
-- parties are recorded by staff with evidence; direct external approval is reserved
-- for a future authenticated workflow.

create table if not exists public.project_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 200),
  document_type text not null check (document_type in ('architectural', 'structural', 'technical_specification', 'other')),
  created_by uuid not null references public.organization_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, project_id)
);

create table if not exists public.document_revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.project_documents(id) on delete restrict,
  revision_number integer not null check (revision_number > 0),
  revision_note text not null default '',
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size integer not null check (file_size > 0 and file_size <= 20971520),
  storage_path text not null unique,
  uploaded_by uuid not null references public.organization_memberships(id) on delete restrict,
  uploaded_at timestamptz,
  status text not null default 'upload_pending' check (status in ('upload_pending', 'pending_review', 'approved', 'changes_requested', 'rejected')),
  client_visible boolean not null default false,
  shared_at timestamptz,
  shared_by uuid references public.organization_memberships(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (document_id, revision_number)
);

create table if not exists public.document_approval_events (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.document_revisions(id) on delete restrict,
  decision text not null check (decision in ('approved', 'changes_requested', 'rejected')),
  decision_source text not null check (decision_source in ('internal', 'external_recorded', 'authenticated_external')),
  actor_membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  external_party_name text,
  external_party_kind text check (external_party_kind in ('client', 'consultant')),
  evidence_revision_id uuid references public.document_revisions(id) on delete restrict,
  comments text not null default '',
  decided_at timestamptz not null default now(),
  check ((decision_source = 'internal' and external_party_name is null and external_party_kind is null and evidence_revision_id is null)
    or (decision_source = 'external_recorded' and length(trim(coalesce(external_party_name, ''))) > 0 and external_party_kind is not null and evidence_revision_id is not null)
    or (decision_source = 'authenticated_external' and external_party_name is null and external_party_kind is null and evidence_revision_id is null))
);

create index if not exists document_revisions_document_idx on public.document_revisions(document_id, revision_number desc);
create index if not exists project_documents_project_idx on public.project_documents(project_id, created_at desc);
create index if not exists document_approval_events_revision_idx on public.document_approval_events(revision_id, decided_at desc);

create or replace function public.can_manage_project_documents(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    where p.id = _project_id and m.user_id = auth.uid() and m.status = 'active'
      and (m.role = 'super_admin' or (m.role in ('project_manager', 'site_manager', 'site_engineer', 'architect', 'structural_engineer')
        and exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.membership_id = m.id and pm.access_kind = 'employee')))
  );
$$;

create or replace function public.can_review_project_documents(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    where p.id = _project_id and m.user_id = auth.uid() and m.status = 'active'
      and (m.role = 'super_admin' or (m.role in ('project_manager', 'site_engineer', 'architect')
        and exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.membership_id = m.id and pm.access_kind = 'employee')))
  );
$$;

create or replace function public.can_read_project_document(_document_id uuid, _revision_id uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_documents d
    where d.id = _document_id
      and (
        public.can_manage_project_documents(d.project_id)
        or (public.has_org_role(d.organization_id, array['quantity_surveyor', 'storekeeper'])
          and public.has_project_access_kind(d.project_id, 'employee'))
        or (public.has_project_access_kind(d.project_id, 'client') and exists (
          select 1 from public.document_revisions r
          where r.document_id = d.id and r.status = 'approved' and r.client_visible
            and (_revision_id is null or r.id = _revision_id)
        ))
      )
  );
$$;

create or replace function public.create_project_document(
  _project_id uuid, _title text, _document_type text, _file_name text,
  _content_type text, _file_size integer, _revision_note text default ''
)
returns public.document_revisions language plpgsql security definer set search_path = '' as $$
declare p public.projects; m uuid; d public.project_documents; r public.document_revisions;
begin
  select * into p from public.projects where id = _project_id;
  if not found then raise exception using errcode = 'P0002', message = 'Project not found'; end if;
  if not public.can_manage_project_documents(_project_id) then raise exception using errcode = '42501', message = 'Document access denied'; end if;
  select id into m from public.organization_memberships where organization_id = p.organization_id and user_id = auth.uid() and status = 'active';
  insert into public.project_documents(organization_id, project_id, title, document_type, created_by)
  values(p.organization_id, p.id, trim(_title), _document_type, m) returning * into d;
  insert into public.document_revisions(document_id, revision_number, revision_note, file_name, content_type, file_size, storage_path, uploaded_by)
  values(d.id, 1, coalesce(_revision_note, ''), trim(_file_name), _content_type, _file_size, d.id::text || '/' || gen_random_uuid()::text, m)
  returning * into r;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(p.organization_id, p.id, m, 'project_document', d.id, 'created', jsonb_build_object('title', d.title, 'type', d.document_type, 'revision_id', r.id));
  return r;
end;
$$;

create or replace function public.set_document_client_visibility(_revision_id uuid, _visible boolean)
returns public.document_revisions language plpgsql security definer set search_path = '' as $$
declare r public.document_revisions; d public.project_documents; actor uuid;
begin
  select * into r from public.document_revisions where id = _revision_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Revision not found'; end if;
  select * into d from public.project_documents where id = r.document_id;
  select m.id into actor from public.organization_memberships m
  where m.organization_id = d.organization_id and m.user_id = auth.uid() and m.status = 'active'
    and (m.role = 'super_admin' or (m.role = 'project_manager' and exists (
      select 1 from public.project_members pm where pm.project_id = d.project_id and pm.membership_id = m.id and pm.access_kind = 'employee')));
  if actor is null then raise exception using errcode = '42501', message = 'Only project leadership may share documents'; end if;
  if _visible is null or (_visible and r.status <> 'approved') then
    raise exception using errcode = '22023', message = 'Only approved revisions may be shared';
  end if;
  if r.client_visible = _visible then return r; end if;
  update public.document_revisions set client_visible = _visible,
    shared_at = case when _visible then now() else null end,
    shared_by = case when _visible then actor else null end
  where id = r.id returning * into r;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(d.organization_id, d.project_id, actor, 'document_revision', r.id, 'client_visibility_changed',
    jsonb_build_object('client_visible', not _visible), jsonb_build_object('client_visible', _visible));
  return r;
end;
$$;

create or replace function public.add_document_revision(
  _document_id uuid, _file_name text, _content_type text, _file_size integer, _revision_note text default ''
)
returns public.document_revisions language plpgsql security definer set search_path = '' as $$
declare d public.project_documents; m uuid; r public.document_revisions; next_number integer;
begin
  select * into d from public.project_documents where id = _document_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Document not found'; end if;
  if not public.can_manage_project_documents(d.project_id) then raise exception using errcode = '42501', message = 'Document access denied'; end if;
  if exists (select 1 from public.document_revisions where document_id = d.id and status in ('upload_pending', 'pending_review')) then
    raise exception using errcode = '55000', message = 'Finish the current revision before creating another';
  end if;
  select id into m from public.organization_memberships where organization_id = d.organization_id and user_id = auth.uid() and status = 'active';
  select coalesce(max(revision_number), 0) + 1 into next_number from public.document_revisions where document_id = d.id;
  insert into public.document_revisions(document_id, revision_number, revision_note, file_name, content_type, file_size, storage_path, uploaded_by)
  values(d.id, next_number, coalesce(_revision_note, ''), trim(_file_name), _content_type, _file_size, d.id::text || '/' || gen_random_uuid()::text, m)
  returning * into r;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(d.organization_id, d.project_id, m, 'document_revision', r.id, 'created', jsonb_build_object('document_id', d.id, 'revision_number', r.revision_number));
  return r;
end;
$$;

create or replace function public.submit_document_revision(_revision_id uuid)
returns public.document_revisions language plpgsql security definer set search_path = '' as $$
declare r public.document_revisions; d public.project_documents; m uuid;
begin
  select * into r from public.document_revisions where id = _revision_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Revision not found'; end if;
  select * into d from public.project_documents where id = r.document_id;
  if not public.can_manage_project_documents(d.project_id) then raise exception using errcode = '42501', message = 'Document access denied'; end if;
  if r.status <> 'upload_pending' then raise exception using errcode = '55000', message = 'Revision already submitted'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'project-documents' and name = r.storage_path) then
    raise exception using errcode = '55000', message = 'Upload the file before submitting its revision';
  end if;
  select id into m from public.organization_memberships where organization_id = d.organization_id and user_id = auth.uid() and status = 'active';
  update public.document_revisions set status = 'pending_review', uploaded_at = now() where id = r.id returning * into r;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(d.organization_id, d.project_id, m, 'document_revision', r.id, 'submitted', jsonb_build_object('revision_number', r.revision_number));
  return r;
end;
$$;

create or replace function public.decide_document_revision(
  _revision_id uuid, _decision text, _comments text default '', _external_party_name text default null,
  _external_party_kind text default null, _evidence_revision_id uuid default null
)
returns public.document_revisions language plpgsql security definer set search_path = '' as $$
declare r public.document_revisions; d public.project_documents; m uuid; source_kind text;
begin
  select * into r from public.document_revisions where id = _revision_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Revision not found'; end if;
  select * into d from public.project_documents where id = r.document_id;
  if not public.can_review_project_documents(d.project_id) then raise exception using errcode = '42501', message = 'Document review denied'; end if;
  if r.status <> 'pending_review' then raise exception using errcode = '55000', message = 'Only pending revisions may be reviewed'; end if;
  if _decision not in ('approved', 'changes_requested', 'rejected') then raise exception using errcode = '22023', message = 'Invalid document decision'; end if;
  if _decision <> 'approved' and length(trim(coalesce(_comments, ''))) = 0 then raise exception using errcode = '23514', message = 'Explain the requested change or rejection'; end if;
  select id into m from public.organization_memberships where organization_id = d.organization_id and user_id = auth.uid() and status = 'active';
  source_kind := case when _external_party_name is null then 'internal' else 'external_recorded' end;
  if source_kind = 'internal' and (m = r.uploaded_by or _external_party_kind is not null or _evidence_revision_id is not null) then
    raise exception using errcode = '42501', message = 'Internal reviewer must be independent of uploader';
  end if;
  if source_kind = 'external_recorded' and (
    length(trim(_external_party_name)) = 0 or _external_party_kind not in ('client', 'consultant') or _evidence_revision_id is null
    or not exists (select 1 from public.document_revisions e join public.project_documents ed on ed.id = e.document_id
      where e.id = _evidence_revision_id and e.id <> r.id and ed.project_id = d.project_id
        and ed.document_type = 'other' and e.uploaded_at is not null)
  ) then raise exception using errcode = '23514', message = 'External decision needs supporting project evidence'; end if;
  insert into public.document_approval_events(revision_id, decision, decision_source, actor_membership_id, external_party_name, external_party_kind, evidence_revision_id, comments)
  values(r.id, _decision, source_kind, m, _external_party_name, _external_party_kind, _evidence_revision_id, coalesce(_comments, ''));
  update public.document_revisions set status = _decision, reviewed_at = now() where id = r.id returning * into r;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values(d.organization_id, d.project_id, m, 'document_revision', r.id, 'reviewed', jsonb_build_object('decision', _decision, 'source', source_kind, 'evidence_revision_id', _evidence_revision_id));
  return r;
end;
$$;

alter table public.project_documents enable row level security;
alter table public.document_revisions enable row level security;
alter table public.document_approval_events enable row level security;

create policy project_documents_read_staff on public.project_documents for select to authenticated
  using (public.can_read_project_document(id));
create policy document_revisions_read_staff on public.document_revisions for select to authenticated
  using (public.can_read_project_document(document_id, id));
create policy document_approval_events_read_staff on public.document_approval_events for select to authenticated
  using (exists (select 1 from public.document_revisions r join public.project_documents d on d.id = r.document_id
    where r.id = revision_id and public.can_manage_project_documents(d.project_id)));

revoke all on public.project_documents, public.document_revisions, public.document_approval_events from anon, authenticated;
grant select on public.project_documents, public.document_revisions, public.document_approval_events to authenticated;
revoke execute on function public.can_manage_project_documents(uuid), public.can_review_project_documents(uuid),
  public.can_read_project_document(uuid, uuid),
  public.create_project_document(uuid, text, text, text, text, integer, text),
  public.add_document_revision(uuid, text, text, integer, text), public.submit_document_revision(uuid),
  public.decide_document_revision(uuid, text, text, text, text, uuid),
  public.set_document_client_visibility(uuid, boolean) from public, anon, authenticated;
grant execute on function public.can_manage_project_documents(uuid), public.can_review_project_documents(uuid),
  public.can_read_project_document(uuid, uuid),
  public.create_project_document(uuid, text, text, text, text, integer, text),
  public.add_document_revision(uuid, text, text, integer, text), public.submit_document_revision(uuid),
  public.decide_document_revision(uuid, text, text, text, text, uuid),
  public.set_document_client_visibility(uuid, boolean) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values('project-documents', 'project-documents', false, 20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[])
on conflict(id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy project_documents_storage_read on storage.objects for select to authenticated
using (bucket_id = 'project-documents' and exists (
  select 1 from public.document_revisions r join public.project_documents d on d.id = r.document_id
  where r.storage_path = storage.objects.name and public.can_read_project_document(d.id, r.id)
));
create policy project_documents_storage_upload on storage.objects for insert to authenticated
with check (bucket_id = 'project-documents' and exists (
  select 1 from public.document_revisions r join public.project_documents d on d.id = r.document_id
  join public.organization_memberships m on m.id = r.uploaded_by
  where r.storage_path = storage.objects.name and r.status = 'upload_pending'
    and m.user_id = auth.uid() and m.status = 'active' and public.can_manage_project_documents(d.project_id)
));
-- No overwrite or delete policy: corrections create a numbered revision.
