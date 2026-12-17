-- UrbanCode core project and daily site-report schema.
-- Additive first migration: this migration creates new tables and functions only.
-- No existing application data is rewritten.

create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

insert into public.organizations (name, slug)
values ('UrbanCode', 'urban-code')
on conflict (slug) do nothing;

-- Global sequences produce collision-resistant project and contract references
-- without requiring an admin to invent a code. Admins/project managers may
-- override contract_ref through the manager-only project policies below.
create sequence if not exists public.urbancode_project_code_seq;
create sequence if not exists public.urbancode_contract_reference_seq;

create or replace function public.next_urbancode_project_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  serial_number bigint;
begin
  serial_number := nextval('public.urbancode_project_code_seq'::regclass);
  if serial_number > 999999 then
    raise exception using errcode = '22003', message = 'UrbanCode project code sequence is exhausted; contact an administrator before creating another project';
  end if;
  return 'UC-' || lpad(serial_number::text, 6, '0');
end;
$$;

create or replace function public.next_urbancode_contract_reference()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  serial_number bigint;
  serial_text text;
begin
  serial_number := nextval('public.urbancode_contract_reference_seq'::regclass);
  if serial_number > 999999 then
    raise exception using errcode = '22003', message = 'UrbanCode contract reference sequence is exhausted; contact an administrator before creating another project';
  end if;
  serial_text := lpad(serial_number::text, 6, '0');
  return 'UC/' || extract(year from current_date)::integer::text || '/' || serial_text;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

-- Backfill profiles for accounts that existed before this migration.
insert into public.profiles (id, full_name)
select id, coalesce(raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (id) do nothing;

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in (
    'super_admin', 'project_manager', 'site_manager', 'site_engineer',
    'storekeeper', 'architect', 'structural_engineer', 'quantity_surveyor',
    'client', 'consultant'
  )),
  status text not null default 'invited' check (status in ('active', 'invited', 'suspended')),
  invited_at timestamptz,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (id, organization_id)
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null check (length(trim(code)) > 0),
  title text not null,
  category text not null check (category in (
    'Residential', 'Commercial', 'Healthcare', 'Estate', 'Renovation', 'Interiors'
  )),
  location text not null,
  year integer not null check (year between 1900 and 2200),
  status text not null default 'concept' check (status in ('concept', 'in_construction', 'completed', 'on_hold')),
  status_label text not null default 'Planning',
  services_delivered text not null default '',
  description text not null default '',
  contract_ref text not null check (length(trim(contract_ref)) > 0),
  budget_ngn numeric(16, 2) check (budget_ngn is null or budget_ngn >= 0),
  current_phase text not null default 'Planning',
  completion_percentage numeric(5, 2) not null default 0 check (completion_percentage between 0 and 100),
  planned_start date,
  target_completion date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, code),
  unique (organization_id, contract_ref),
  unique (id, organization_id),
  constraint projects_target_after_start check (target_completion is null or planned_start is null or target_completion >= planned_start),
  constraint projects_created_by_same_org foreign key (created_by, organization_id)
    references public.organization_memberships (id, organization_id) on delete restrict
);

create or replace function public.assign_project_references()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.code is null or length(trim(new.code)) = 0 then
    new.code := public.next_urbancode_project_code();
  end if;
  if new.contract_ref is null or length(trim(new.contract_ref)) = 0 then
    new.contract_ref := public.next_urbancode_contract_reference();
  end if;
  return new;
end;
$$;

drop trigger if exists assign_project_references_before_write on public.projects;
create trigger assign_project_references_before_write
  before insert or update on public.projects
  for each row execute function public.assign_project_references();

create table if not exists public.project_members (
  project_id uuid not null,
  membership_id uuid not null,
  organization_id uuid not null,
  access_kind text not null check (access_kind in ('employee', 'client', 'consultant')),
  assigned_by uuid,
  assigned_at timestamptz not null default now(),
  primary key (project_id, membership_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  foreign key (membership_id, organization_id) references public.organization_memberships (id, organization_id) on delete cascade,
  foreign key (assigned_by, organization_id) references public.organization_memberships (id, organization_id) on delete restrict
);

create table if not exists public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  description text not null default '',
  sequence integer not null check (sequence > 0),
  status text not null default 'upcoming' check (status in ('upcoming', 'in_progress', 'completed', 'on_hold')),
  planned_start date,
  planned_completion date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, sequence),
  constraint milestones_dates_ordered check (planned_completion is null or planned_start is null or planned_completion >= planned_start)
);

create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  project_id uuid not null references public.projects (id) on delete restrict,
  author_membership_id uuid not null references public.organization_memberships (id) on delete restrict,
  report_date date not null,
  idempotency_key uuid not null,
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'approved', 'rejected', 'correction_requested')),
  activities text not null default '',
  challenges text not null default '',
  safety_observations text not null default '',
  weather text not null default '',
  temperature_c numeric(4, 1) check (temperature_c is null or temperature_c between -20 and 60),
  reported_phase text,
  reported_progress_percentage numeric(5, 2) check (reported_progress_percentage is null or reported_progress_percentage between 0 and 100),
  correction_of uuid,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.organization_memberships (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key),
  unique (id, project_id, author_membership_id, report_date),
  constraint daily_report_project_org foreign key (project_id, organization_id)
    references public.projects (id, organization_id) on delete restrict,
  constraint daily_report_author_org foreign key (author_membership_id, organization_id)
    references public.organization_memberships (id, organization_id) on delete restrict,
  constraint daily_report_reviewer_org foreign key (reviewed_by, organization_id)
    references public.organization_memberships (id, organization_id) on delete restrict,
  constraint daily_report_correction_same_author_project_date foreign key (correction_of, project_id, author_membership_id, report_date)
    references public.daily_reports (id, project_id, author_membership_id, report_date) on delete restrict,
  constraint daily_report_submission_state check (
    (status = 'draft' and submitted_at is null)
    or (status <> 'draft' and submitted_at is not null)
  ),
  constraint daily_report_review_state check (
    (status in ('approved', 'rejected', 'correction_requested') and reviewed_at is not null and reviewed_by is not null)
    or (status in ('draft', 'pending_review') and reviewed_at is null and reviewed_by is null)
  )
);

-- A report can be retried with the same idempotency key, but the same author
-- cannot create multiple original reports for one project/day. Each returned
-- report can have one correction version; further corrections form a chain.
create unique index if not exists daily_reports_one_original_per_day
  on public.daily_reports (project_id, author_membership_id, report_date)
  where correction_of is null;
create unique index if not exists daily_reports_one_correction_per_version
  on public.daily_reports (correction_of)
  where correction_of is not null;

create table if not exists public.daily_report_workforce (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.daily_reports (id) on delete cascade,
  trade_name text not null check (length(trim(trade_name)) between 1 and 80),
  activity_description text not null default '',
  headcount integer not null check (headcount >= 0),
  created_at timestamptz not null default now(),
  unique (report_id, trade_name)
);

create table if not exists public.daily_report_photos (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.daily_reports (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  content_type text not null check (content_type like 'image/%'),
  byte_size bigint not null check (byte_size between 1 and 8388608),
  content_sha256 text,
  visibility_status text not null default 'pending_review' check (visibility_status in ('pending_review', 'approved', 'internal_only')),
  uploaded_by uuid not null references public.organization_memberships (id) on delete restrict,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  unique (report_id, storage_path),
  unique (report_id, content_sha256)
);

create table if not exists public.report_approvals (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.daily_reports (id) on delete restrict,
  reviewer_membership_id uuid not null references public.organization_memberships (id) on delete restrict,
  decision text not null check (decision in ('approved', 'rejected', 'correction_requested')),
  comments text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  project_id uuid references public.projects (id) on delete restrict,
  actor_membership_id uuid references public.organization_memberships (id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  request_id uuid,
  created_at timestamptz not null default now()
);

-- Bootstrap the first admin only after creating their account in Supabase Auth:
-- insert into public.organization_memberships (organization_id, user_id, role, status, joined_at)
-- select id, '<AUTH_USER_UUID>'::uuid, 'super_admin', 'active', now()
-- from public.organizations where slug = 'urban-code';
-- Never grant a role from user-editable auth metadata.

create or replace function public.is_active_org_member(_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.has_org_role(_organization_id uuid, _roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role = any (_roles)
  );
$$;

create or replace function public.can_access_project(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    where p.id = _project_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and (
        m.role in ('super_admin', 'project_manager')
        or exists (
          select 1 from public.project_members pm
          where pm.project_id = p.id and pm.membership_id = m.id
        )
      )
  );
$$;

create or replace function public.has_project_access_kind(_project_id uuid, _access_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    join public.organization_memberships m on m.id = pm.membership_id
    where pm.project_id = _project_id
      and pm.access_kind = _access_kind
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.can_review_project(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    where p.id = _project_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and (
        m.role = 'super_admin'
        or (m.role in ('project_manager', 'site_manager') and exists (
          select 1 from public.project_members pm
          where pm.project_id = p.id and pm.membership_id = m.id and pm.access_kind = 'employee'
        ))
      )
  );
$$;

create or replace function public.can_submit_project_report(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    join public.project_members pm on pm.project_id = p.id and pm.membership_id = m.id
    where p.id = _project_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role in ('super_admin', 'project_manager', 'site_manager', 'site_engineer')
      and pm.access_kind = 'employee'
  );
$$;

create or replace function public.can_read_daily_report(_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.daily_reports r
    where r.id = _report_id
      and (
        public.can_review_project(r.project_id)
        or public.has_project_access_kind(r.project_id, 'employee')
        or (r.status = 'approved' and public.has_project_access_kind(r.project_id, 'client'))
      )
  );
$$;

create or replace function public.can_read_profile(_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _target_user_id = auth.uid() or exists (
    select 1
    from public.organization_memberships target
    join public.organization_memberships actor on actor.organization_id = target.organization_id
    where target.user_id = _target_user_id and target.status = 'active'
      and actor.user_id = auth.uid() and actor.status = 'active'
      and actor.role in ('super_admin', 'project_manager')
  );
$$;

create or replace function public.validate_daily_report_correction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prior_status text;
begin
  if new.correction_of is null then return new; end if;
  if new.status <> 'draft' then
    raise exception using errcode = '23514', message = 'A correction must begin as a draft';
  end if;
  select status into prior_status from public.daily_reports
  where id = new.correction_of and project_id = new.project_id
    and author_membership_id = new.author_membership_id and report_date = new.report_date;
  if prior_status is null or prior_status not in ('rejected', 'correction_requested') then
    raise exception using errcode = '23514', message = 'A correction can only replace a report returned for correction';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_daily_report_correction_before_insert on public.daily_reports;
create trigger validate_daily_report_correction_before_insert
  before insert on public.daily_reports
  for each row execute function public.validate_daily_report_correction();

-- Save the daily-report header and workforce atomically. Idempotency-key locking
-- serializes concurrent retries; the unique daily-report index remains the final
-- guard for two different keys submitted for the same project/author/date.
create or replace function public.save_daily_report_draft(
  _project_id uuid,
  _report_date date,
  _idempotency_key uuid,
  _activities text,
  _challenges text default '',
  _safety_observations text default '',
  _weather text default '',
  _temperature_c numeric default null,
  _reported_phase text default null,
  _reported_progress_percentage numeric default null,
  _workforce jsonb default '[]'::jsonb,
  _correction_of uuid default null,
  _expected_updated_at timestamptz default null
)
returns public.daily_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_row public.projects;
  saved_report public.daily_reports;
  caller_membership_id uuid;
  entry jsonb;
  trade text;
  headcount_value text;
  headcount_number numeric;
  workforce_before jsonb;
  workforce_after jsonb;
  violated_constraint text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Sign in is required to save a report';
  end if;
  if _project_id is null or _report_date is null or _idempotency_key is null then
    raise exception using errcode = '22023', message = 'Project, report date, and idempotency key are required';
  end if;
  if length(trim(coalesce(_activities, ''))) = 0 then
    raise exception using errcode = '22023', message = 'Report activities are required';
  end if;
  if _temperature_c is not null and (_temperature_c < -20 or _temperature_c > 60) then
    raise exception using errcode = '22023', message = 'Temperature must be between -20 and 60 degrees Celsius';
  end if;
  if _reported_progress_percentage is not null and (_reported_progress_percentage < 0 or _reported_progress_percentage > 100) then
    raise exception using errcode = '22023', message = 'Reported progress must be between 0 and 100';
  end if;
  if _workforce is null or pg_catalog.jsonb_typeof(_workforce) <> 'array' then
    raise exception using errcode = '22023', message = 'Workforce entries must be a JSON array';
  end if;

  select * into project_row
  from public.projects p
  where p.id = _project_id
  for share;
  if not found then raise exception using errcode = 'P0002', message = 'Project not found'; end if;

  select m.id into caller_membership_id
  from public.organization_memberships m
  where m.organization_id = project_row.organization_id
    and m.user_id = auth.uid()
    and m.status = 'active'
  limit 1;
  if caller_membership_id is null or not public.can_submit_project_report(_project_id) then
    raise exception using errcode = '42501', message = 'You are not assigned to submit reports for this project';
  end if;

  -- Validate every workforce element before inserting/updating the report or
  -- deleting any existing workforce rows.
  for entry in select value from pg_catalog.jsonb_array_elements(_workforce) as items(value)
  loop
    if pg_catalog.jsonb_typeof(entry) is distinct from 'object'
      or pg_catalog.jsonb_typeof(entry -> 'trade_name') is distinct from 'string'
      or pg_catalog.jsonb_typeof(entry -> 'headcount') is distinct from 'number' then
      raise exception using errcode = '22023', message = 'Each workforce entry needs a trade_name string and integer headcount';
    end if;

    trade := pg_catalog.btrim(entry ->> 'trade_name');
    headcount_value := entry ->> 'headcount';
    if pg_catalog.length(trade) not between 1 and 80 then
      raise exception using errcode = '22023', message = 'Trade names must contain 1 to 80 characters';
    end if;
    if headcount_value !~ '^[0-9]+$' then
      raise exception using errcode = '22023', message = 'Workforce headcount must be a non-negative integer';
    end if;
    headcount_number := headcount_value::numeric;
    if headcount_number > 2147483647 then
      raise exception using errcode = '22023', message = 'Workforce headcount exceeds the supported range';
    end if;
    if entry ? 'activity_description'
      and entry -> 'activity_description' <> 'null'::jsonb
      and pg_catalog.jsonb_typeof(entry -> 'activity_description') <> 'string' then
      raise exception using errcode = '22023', message = 'Work description must be text';
    end if;
  end loop;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(_workforce) as items(value)
    group by pg_catalog.lower(pg_catalog.btrim(value ->> 'trade_name'))
    having count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'Each trade can appear only once in a workforce report';
  end if;
  -- Canonical workforce JSON is computed before looking up or changing a report.
  -- Keep the same fields, defaults, and sort order as the stored-row snapshot below.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'trade_name', pg_catalog.btrim(value ->> 'trade_name'),
    'activity_description', coalesce(value ->> 'activity_description', ''),
    'headcount', (value ->> 'headcount')::integer
  ) order by pg_catalog.lower(pg_catalog.btrim(value ->> 'trade_name')), pg_catalog.btrim(value ->> 'trade_name')), '[]'::jsonb)
  into workforce_after
  from pg_catalog.jsonb_array_elements(_workforce) as items(value);

  -- Lock a key even when no report row exists yet, preventing concurrent retries
  -- from creating two records before the unique constraint is reached.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(project_row.organization_id::text || ':' || _idempotency_key::text, 0)
  );
  select * into saved_report
  from public.daily_reports r
  where r.organization_id = project_row.organization_id and r.idempotency_key = _idempotency_key
  for update;

  if found then
    if saved_report.author_membership_id <> caller_membership_id
      or saved_report.project_id <> _project_id
      or saved_report.report_date <> _report_date then
      raise exception using errcode = '42501', message = 'This idempotency key belongs to a different report';
    end if;
    if saved_report.status <> 'draft' then
      raise exception using errcode = '55000', message = 'This report is no longer a draft and cannot be changed';
    end if;
    if _expected_updated_at is not null and saved_report.updated_at <> _expected_updated_at then
      raise exception using errcode = '40001', message = 'This draft changed since it was loaded; reload it and resolve the conflict before saving';
    end if;
    if saved_report.correction_of is distinct from _correction_of then
      raise exception using errcode = '55000', message = 'A correction report must keep its original correction link';
    end if;

    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'trade_name', pg_catalog.btrim(w.trade_name),
      'activity_description', coalesce(w.activity_description, ''),
      'headcount', w.headcount
    ) order by pg_catalog.lower(pg_catalog.btrim(w.trade_name)), pg_catalog.btrim(w.trade_name)), '[]'::jsonb)
    into workforce_before
    from public.daily_report_workforce w where w.report_id = saved_report.id;

    if _expected_updated_at is null then
      if saved_report.activities is not distinct from _activities
        and saved_report.challenges is not distinct from coalesce(_challenges, '')
        and saved_report.safety_observations is not distinct from coalesce(_safety_observations, '')
        and saved_report.weather is not distinct from coalesce(_weather, '')
        and saved_report.temperature_c is not distinct from _temperature_c
        and saved_report.reported_phase is not distinct from _reported_phase
        and saved_report.reported_progress_percentage is not distinct from _reported_progress_percentage
        and saved_report.correction_of is not distinct from _correction_of
        and workforce_before is not distinct from workforce_after then
        return saved_report;
      end if;
      raise exception using errcode = '40001', message = 'Draft updates require expected_updated_at; reload the draft before changing it';
    end if;

    update public.daily_reports
    set activities = _activities,
        challenges = coalesce(_challenges, ''),
        safety_observations = coalesce(_safety_observations, ''),
        weather = coalesce(_weather, ''),
        temperature_c = _temperature_c,
        reported_phase = _reported_phase,
        reported_progress_percentage = _reported_progress_percentage,
        updated_at = pg_catalog.clock_timestamp()
    where id = saved_report.id
    returning * into saved_report;
  else
    if _expected_updated_at is not null then
      raise exception using errcode = '40001', message = 'The expected draft no longer exists; reload the report before saving';
    end if;
    begin
      insert into public.daily_reports (
        organization_id, project_id, author_membership_id, report_date, idempotency_key,
        activities, challenges, safety_observations, weather, temperature_c,
        reported_phase, reported_progress_percentage, correction_of
      )
      values (
        project_row.organization_id, _project_id, caller_membership_id, _report_date, _idempotency_key,
        _activities, coalesce(_challenges, ''), coalesce(_safety_observations, ''),
        coalesce(_weather, ''), _temperature_c, _reported_phase,
        _reported_progress_percentage, _correction_of
      )
      returning * into saved_report;
    exception when unique_violation then
      get stacked diagnostics violated_constraint = constraint_name;
      if violated_constraint = 'daily_reports_one_original_per_day' then
        raise exception using errcode = '40001', message = 'A report already exists for this project, employee, and date; reload it before saving';
      elsif violated_constraint = 'daily_reports_one_correction_per_version' then
        raise exception using errcode = '40001', message = 'A correction draft already exists for the returned report; reload it before saving';
      else
        raise;
      end if;
    end;
    workforce_before := '[]'::jsonb;
  end if;

  delete from public.daily_report_workforce where report_id = saved_report.id;
  insert into public.daily_report_workforce (report_id, trade_name, activity_description, headcount)
  select saved_report.id,
    pg_catalog.btrim(value ->> 'trade_name'),
    coalesce(value ->> 'activity_description', ''),
    (value ->> 'headcount')::integer
  from pg_catalog.jsonb_array_elements(_workforce) as items(value);

  insert into public.audit_events (
    organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data
  )
  values (
    saved_report.organization_id, saved_report.project_id, caller_membership_id, 'daily_report', saved_report.id,
    'workforce_saved', jsonb_build_object('workforce', workforce_before), jsonb_build_object('workforce', workforce_after)
  );

  return saved_report;
end;
$$;

create or replace function public.submit_daily_report(_report_id uuid)
returns public.daily_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_row public.daily_reports;
  actor_id uuid;
begin
  select * into report_row from public.daily_reports where id = _report_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Report not found'; end if;
  if not public.can_submit_project_report(report_row.project_id) or not exists (
    select 1 from public.organization_memberships m
    where m.id = report_row.author_membership_id and m.user_id = auth.uid() and m.status = 'active'
  ) then raise exception using errcode = '42501', message = 'Not authorized to submit this report'; end if;
  -- A lost response must not make a successful submission fail on retry.
  -- Authorization above still applies after the report has been reviewed.
  if report_row.submitted_at is not null then return report_row; end if;
  if report_row.status <> 'draft' then raise exception using errcode = '55000', message = 'Only draft reports can be submitted'; end if;
  if length(trim(report_row.activities)) = 0 then raise exception using errcode = '23514', message = 'Report activities are required'; end if;

  update public.daily_reports set status = 'pending_review', submitted_at = now(), updated_at = now()
  where id = _report_id returning * into report_row;
  select m.id into actor_id from public.organization_memberships m
  where m.user_id = auth.uid() and m.organization_id = report_row.organization_id and m.status = 'active' limit 1;
  insert into public.audit_events (organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values (report_row.organization_id, report_row.project_id, actor_id, 'daily_report', report_row.id, 'submitted', jsonb_build_object('status', report_row.status, 'report_date', report_row.report_date));
  return report_row;
end;
$$;

create or replace function public.decide_daily_report(_report_id uuid, _decision text, _comments text default '')
returns public.daily_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_row public.daily_reports;
  actor_membership_id uuid;
begin
  if _decision not in ('approved', 'rejected', 'correction_requested') then
    raise exception using errcode = '22023', message = 'Unsupported report decision';
  end if;
  select * into report_row from public.daily_reports where id = _report_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Report not found'; end if;
  select m.id into actor_membership_id from public.organization_memberships m
  where m.organization_id = report_row.organization_id and m.user_id = auth.uid() and m.status = 'active'
    and (m.role = 'super_admin' or (m.role in ('project_manager', 'site_manager') and exists (
      select 1 from public.project_members pm where pm.project_id = report_row.project_id and pm.membership_id = m.id and pm.access_kind = 'employee'
    )))
  limit 1;
  if actor_membership_id is null or actor_membership_id = report_row.author_membership_id then
    raise exception using errcode = '42501', message = 'Not authorized to review this report';
  end if;
  if report_row.status <> 'pending_review' then raise exception using errcode = '55000', message = 'Only pending reports can be reviewed'; end if;
  if _decision = 'approved' and exists (
    select 1 from public.daily_report_photos p
    where p.report_id = _report_id and p.visibility_status = 'pending_review'
  ) then
    raise exception using errcode = '23514', message = 'Review every site photo before approving the report';
  end if;

  insert into public.report_approvals (report_id, reviewer_membership_id, decision, comments)
  values (_report_id, actor_membership_id, _decision, coalesce(_comments, ''));
  update public.daily_reports
  set status = _decision, reviewed_at = now(), reviewed_by = actor_membership_id, updated_at = now()
  where id = _report_id returning * into report_row;
  insert into public.audit_events (organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values (report_row.organization_id, report_row.project_id, actor_membership_id, 'daily_report', report_row.id, 'reviewed', jsonb_build_object('status', 'pending_review'), jsonb_build_object('status', _decision, 'comments', coalesce(_comments, '')));
  return report_row;
end;
$$;

create or replace function public.review_daily_report_photo(_photo_id uuid, _decision text)
returns public.daily_report_photos
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo_row public.daily_report_photos;
  report_row public.daily_reports;
  actor_membership_id uuid;
begin
  if _decision not in ('approved', 'internal_only') then
    raise exception using errcode = '22023', message = 'Unsupported photo decision';
  end if;
  select * into photo_row from public.daily_report_photos where id = _photo_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Photo not found'; end if;
  select * into report_row from public.daily_reports where id = photo_row.report_id;
  if not public.can_review_project(report_row.project_id) then raise exception using errcode = '42501', message = 'Not authorized to review this photo'; end if;
  if report_row.status <> 'pending_review' then raise exception using errcode = '55000', message = 'Photos can be reviewed only while the report is pending review'; end if;
  select m.id into actor_membership_id from public.organization_memberships m
  where m.organization_id = report_row.organization_id and m.user_id = auth.uid() and m.status = 'active' limit 1;
  if actor_membership_id = report_row.author_membership_id then raise exception using errcode = '42501', message = 'Authors cannot approve their own photos'; end if;
  if photo_row.visibility_status <> 'pending_review' then raise exception using errcode = '55000', message = 'Only pending photos can be reviewed'; end if;
  update public.daily_report_photos set visibility_status = _decision where id = _photo_id returning * into photo_row;
  insert into public.audit_events (organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values (report_row.organization_id, report_row.project_id, actor_membership_id, 'daily_report_photo', photo_row.id, 'photo_reviewed', jsonb_build_object('visibility_status', _decision));
  return photo_row;
end;
$$;

create or replace function public.apply_verified_report_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.projects
    set completion_percentage = coalesce(new.reported_progress_percentage, completion_percentage),
        current_phase = coalesce(new.reported_phase, current_phase),
        status_label = coalesce(new.reported_phase, status_label),
        updated_at = now()
    where id = new.project_id;
  end if;
  return new;
end;
$$;

create or replace function public.audit_daily_report_creation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_events (organization_id, project_id, actor_membership_id, entity_type, entity_id, action, after_data)
  values (
    new.organization_id, new.project_id, new.author_membership_id, 'daily_report', new.id,
    case when new.correction_of is null then 'draft_created' else 'correction_created' end,
    jsonb_build_object('status', new.status, 'report_date', new.report_date, 'correction_of', new.correction_of)
  );
  return new;
end;
$$;

create or replace function public.audit_daily_report_draft_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'draft' and new.status = 'draft' then
    insert into public.audit_events (organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
    values (
      new.organization_id, new.project_id, new.author_membership_id, 'daily_report', new.id, 'draft_edited',
      jsonb_build_object('activities', old.activities, 'challenges', old.challenges, 'safety_observations', old.safety_observations, 'weather', old.weather, 'temperature_c', old.temperature_c, 'reported_phase', old.reported_phase, 'reported_progress_percentage', old.reported_progress_percentage),
      jsonb_build_object('activities', new.activities, 'challenges', new.challenges, 'safety_observations', new.safety_observations, 'weather', new.weather, 'temperature_c', new.temperature_c, 'reported_phase', new.reported_phase, 'reported_progress_percentage', new.reported_progress_percentage)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists audit_daily_report_created on public.daily_reports;
create trigger audit_daily_report_created after insert on public.daily_reports
  for each row execute function public.audit_daily_report_creation();
drop trigger if exists audit_daily_report_draft_updated on public.daily_reports;
create trigger audit_daily_report_draft_updated after update on public.daily_reports
  for each row execute function public.audit_daily_report_draft_edit();

drop trigger if exists update_project_progress_after_report_approval on public.daily_reports;
create trigger update_project_progress_after_report_approval
  after update of status on public.daily_reports
  for each row execute function public.apply_verified_report_progress();

create or replace function public.prevent_audit_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '42501', message = 'Audit events are append-only';
end;
$$;

drop trigger if exists audit_events_are_immutable on public.audit_events;
create trigger audit_events_are_immutable
  before update or delete on public.audit_events
  for each row execute function public.prevent_audit_event_mutation();

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_milestones enable row level security;
alter table public.daily_reports enable row level security;
alter table public.daily_report_workforce enable row level security;
alter table public.daily_report_photos enable row level security;
alter table public.report_approvals enable row level security;
alter table public.audit_events enable row level security;

create policy organizations_read_member on public.organizations for select to authenticated
  using (public.is_active_org_member(id));
create policy profiles_read_self_or_leadership on public.profiles for select to authenticated
  using (public.can_read_profile(id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy memberships_read_self_or_admin on public.organization_memberships for select to authenticated
  using (user_id = auth.uid() or public.has_org_role(organization_id, array['super_admin']));

create policy projects_read_assigned on public.projects for select to authenticated
  using (public.can_access_project(id));
create policy projects_insert_managers on public.projects for insert to authenticated
  with check (
    public.has_org_role(organization_id, array['super_admin', 'project_manager'])
    and exists (select 1 from public.organization_memberships m
      where m.id = created_by and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active')
  );
create policy projects_update_managers on public.projects for update to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']))
  with check (public.has_org_role(organization_id, array['super_admin', 'project_manager']));

create policy project_members_read_assigned on public.project_members for select to authenticated
  using (public.can_access_project(project_id));
create policy project_members_insert_managers on public.project_members for insert to authenticated
  with check (
    exists (select 1 from public.projects p where p.id = project_id and p.organization_id = organization_id
      and public.has_org_role(p.organization_id, array['super_admin', 'project_manager']))
    and exists (select 1 from public.organization_memberships target
      where target.id = membership_id and target.organization_id = organization_id)
    and (assigned_by is null or exists (select 1 from public.organization_memberships actor
      where actor.id = assigned_by and actor.organization_id = organization_id and actor.user_id = auth.uid() and actor.status = 'active'))
  );
create policy project_members_delete_managers on public.project_members for delete to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']));

create policy milestones_read_project on public.project_milestones for select to authenticated
  using (public.can_access_project(project_id));

create policy reports_read_project_policy on public.daily_reports for select to authenticated
  using (public.can_read_daily_report(id));
create policy reports_insert_own_draft on public.daily_reports for insert to authenticated
  with check (
    status = 'draft' and submitted_at is null and reviewed_at is null and reviewed_by is null
    and exists (select 1 from public.organization_memberships m
      where m.id = author_membership_id and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active')
    and public.can_submit_project_report(project_id)
  );
create policy reports_update_own_draft on public.daily_reports for update to authenticated
  using (status = 'draft' and exists (select 1 from public.organization_memberships m
    where m.id = author_membership_id and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active'))
  with check (
    status = 'draft' and submitted_at is null and reviewed_at is null and reviewed_by is null
    and exists (select 1 from public.organization_memberships m
      where m.id = author_membership_id and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active')
    and public.can_submit_project_report(project_id)
  );

create policy workforce_read_with_report on public.daily_report_workforce for select to authenticated
  using (exists (select 1 from public.daily_reports r where r.id = report_id and public.can_read_daily_report(r.id)));
create policy workforce_insert_own_draft on public.daily_report_workforce for insert to authenticated
  with check (exists (select 1 from public.daily_reports r where r.id = report_id and r.status = 'draft' and exists (
    select 1 from public.organization_memberships m where m.id = r.author_membership_id and m.user_id = auth.uid() and m.status = 'active'
  )));
create policy workforce_update_own_draft on public.daily_report_workforce for update to authenticated
  using (exists (select 1 from public.daily_reports r where r.id = report_id and r.status = 'draft' and exists (
    select 1 from public.organization_memberships m where m.id = r.author_membership_id and m.user_id = auth.uid() and m.status = 'active'
  )))
  with check (exists (select 1 from public.daily_reports r where r.id = report_id and r.status = 'draft' and exists (
    select 1 from public.organization_memberships m where m.id = r.author_membership_id and m.user_id = auth.uid() and m.status = 'active'
  )));
create policy workforce_delete_own_draft on public.daily_report_workforce for delete to authenticated
  using (exists (select 1 from public.daily_reports r where r.id = report_id and r.status = 'draft' and exists (
    select 1 from public.organization_memberships m where m.id = r.author_membership_id and m.user_id = auth.uid() and m.status = 'active'
  )));

create policy report_photos_read_policy on public.daily_report_photos for select to authenticated
  using (
    (visibility_status = 'approved' and exists (select 1 from public.daily_reports r where r.id = report_id
      and r.status = 'approved' and public.has_project_access_kind(r.project_id, 'client')))
    or exists (select 1 from public.daily_reports r where r.id = report_id and public.can_review_project(r.project_id))
    or exists (select 1 from public.daily_reports r where r.id = report_id and public.has_project_access_kind(r.project_id, 'employee'))
  );
create policy report_photos_insert_own_draft on public.daily_report_photos for insert to authenticated
  with check (visibility_status = 'pending_review' and exists (
    select 1 from public.daily_reports r join public.organization_memberships m on m.id = r.author_membership_id
    where r.id = report_id and r.status = 'draft' and m.user_id = auth.uid() and m.status = 'active' and uploaded_by = m.id
  ));
create policy report_photos_delete_own_draft on public.daily_report_photos for delete to authenticated
  using (exists (
    select 1 from public.daily_reports r join public.organization_memberships m on m.id = r.author_membership_id
    where r.id = report_id and r.status = 'draft' and m.user_id = auth.uid() and m.status = 'active' and uploaded_by = m.id
  ));

create policy report_approvals_read_reviewers_and_author on public.report_approvals for select to authenticated
  using (exists (
    select 1 from public.daily_reports r where r.id = report_id and (
      public.can_review_project(r.project_id)
      or exists (select 1 from public.organization_memberships m where m.id = r.author_membership_id and m.user_id = auth.uid() and m.status = 'active')
    )
  ));
create policy audit_read_managers on public.audit_events for select to authenticated
  using (
    (project_id is not null and public.can_review_project(project_id))
    or (project_id is null and public.has_org_role(organization_id, array['super_admin', 'project_manager']))
  );

-- Explicit grants keep newly-created tables private until a matching policy is installed.
revoke all on public.organizations, public.profiles, public.organization_memberships,
  public.projects, public.project_members, public.project_milestones, public.daily_reports,
  public.daily_report_workforce, public.daily_report_photos, public.report_approvals,
  public.audit_events from anon, authenticated;
grant select on public.organizations, public.profiles, public.organization_memberships,
  public.projects, public.project_members, public.project_milestones, public.daily_reports,
  public.daily_report_workforce, public.daily_report_photos, public.report_approvals,
  public.audit_events to authenticated;
grant insert, update on public.profiles to authenticated;
grant insert on public.projects to authenticated;
grant update (title, category, location, year, services_delivered, description, contract_ref, budget_ngn, planned_start, target_completion, archived_at)
  on public.projects to authenticated;
grant insert, delete on public.project_members to authenticated;
grant insert on public.daily_report_photos to authenticated;
grant delete on public.daily_report_photos to authenticated;

revoke execute on function public.create_profile_for_auth_user(),
  public.next_urbancode_project_code(), public.next_urbancode_contract_reference(),
  public.assign_project_references(),
  public.is_active_org_member(uuid), public.has_org_role(uuid, text[]),
  public.can_access_project(uuid), public.has_project_access_kind(uuid, text),
  public.can_review_project(uuid), public.can_submit_project_report(uuid),
  public.can_read_daily_report(uuid), public.can_read_profile(uuid),
  public.save_daily_report_draft(uuid, date, uuid, text, text, text, text, numeric, text, numeric, jsonb, uuid, timestamptz),
  public.submit_daily_report(uuid), public.decide_daily_report(uuid, text, text),
  public.review_daily_report_photo(uuid, text), public.apply_verified_report_progress(),
  public.audit_daily_report_creation(), public.audit_daily_report_draft_edit(),
  public.prevent_audit_event_mutation(), public.validate_daily_report_correction()
  from public, anon, authenticated;
grant execute on function public.is_active_org_member(uuid), public.has_org_role(uuid, text[]),
  public.can_access_project(uuid), public.has_project_access_kind(uuid, text),
  public.can_review_project(uuid), public.can_submit_project_report(uuid),
  public.can_read_daily_report(uuid), public.can_read_profile(uuid),
  public.save_daily_report_draft(uuid, date, uuid, text, text, text, text, numeric, text, numeric, jsonb, uuid, timestamptz),
  public.submit_daily_report(uuid), public.decide_daily_report(uuid, text, text),
  public.review_daily_report_photo(uuid, text) to authenticated;

-- No client receives direct permission to insert reviews or audit events. The
-- SECURITY DEFINER RPCs validate actor/project roles and write these records atomically.

-- Manual rollback (only before production data is written). Run in reverse dependency order:
-- drop trigger if exists audit_events_are_immutable on public.audit_events;
-- drop trigger if exists update_project_progress_after_report_approval on public.daily_reports;
-- drop trigger if exists audit_daily_report_draft_updated on public.daily_reports;
-- drop trigger if exists audit_daily_report_created on public.daily_reports;
-- drop trigger if exists assign_project_references_before_write on public.projects;
-- drop trigger if exists validate_daily_report_correction_before_insert on public.daily_reports;
-- drop trigger if exists on_auth_user_created_profile on auth.users;
-- drop function if exists public.prevent_audit_event_mutation();
-- drop function if exists public.assign_project_references();
-- drop function if exists public.next_urbancode_contract_reference();
-- drop function if exists public.next_urbancode_project_code();
-- drop function if exists public.apply_verified_report_progress();
-- drop function if exists public.audit_daily_report_draft_edit();
-- drop function if exists public.audit_daily_report_creation();
-- drop function if exists public.review_daily_report_photo(uuid, text);
-- drop function if exists public.decide_daily_report(uuid, text, text);
-- drop function if exists public.save_daily_report_draft(uuid, date, uuid, text, text, text, text, numeric, text, numeric, jsonb, uuid, timestamptz);
-- drop function if exists public.submit_daily_report(uuid);
-- drop function if exists public.validate_daily_report_correction();
-- drop function if exists public.can_read_profile(uuid);
-- drop function if exists public.can_read_daily_report(uuid);
-- drop function if exists public.can_submit_project_report(uuid);
-- drop function if exists public.can_review_project(uuid);
-- drop function if exists public.has_project_access_kind(uuid, text);
-- drop function if exists public.can_access_project(uuid);
-- drop function if exists public.has_org_role(uuid, text[]);
-- drop function if exists public.is_active_org_member(uuid);
-- drop function if exists public.create_profile_for_auth_user();
-- drop table if exists public.audit_events, public.report_approvals, public.daily_report_photos,
--   public.daily_report_workforce, public.daily_reports, public.project_milestones,
--   public.project_members, public.projects, public.organization_memberships, public.profiles,
--   public.organizations cascade;
-- drop sequence if exists public.urbancode_contract_reference_seq;
-- drop sequence if exists public.urbancode_project_code_seq;
