-- Client records and project delivery type, separate from the visual portfolio
-- category. Existing projects are left unclassified for an admin to review.

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  client_type text not null check (client_type in ('individual', 'company', 'government', 'investor')),
  name text not null check (length(trim(name)) between 2 and 200),
  email text,
  phone text,
  contact_person text,
  address text not null default '',
  notes text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique(id, organization_id),
  foreign key(created_by, organization_id) references public.organization_memberships(id, organization_id) on delete restrict,
  check (email is null or length(trim(email)) between 3 and 320)
);

alter table public.projects add column if not exists project_type text;
alter table public.projects add column if not exists client_id uuid;
alter table public.projects add constraint projects_delivery_type_valid
  check (project_type is null or project_type in ('architecture_only', 'construction_only', 'design_and_build', 'urban_code_development'));
alter table public.projects add constraint projects_client_same_organization
  foreign key(client_id, organization_id) references public.clients(id, organization_id) on delete restrict;

create or replace function public.validate_project_lifecycle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.project_type is null then raise exception using errcode = '23514', message = 'Choose a project delivery type'; end if;
  if new.project_type <> 'urban_code_development' and new.client_id is null then
    raise exception using errcode = '23514', message = 'Client project requires a client record';
  end if;
  if new.project_type = 'urban_code_development' and new.client_id is not null then
    raise exception using errcode = '23514', message = 'UrbanCode-owned development has no external client';
  end if;
  return new;
end;
$$;
create trigger validate_project_lifecycle_before_write before insert or update of project_type, client_id on public.projects
  for each row execute function public.validate_project_lifecycle();

create index if not exists projects_client_idx on public.projects(client_id) where client_id is not null;
create index if not exists clients_organization_idx on public.clients(organization_id, created_at desc);

create table if not exists public.project_inquiries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  client_id uuid not null,
  proposed_name text not null check (length(trim(proposed_name)) between 2 and 200),
  project_type text not null check (project_type in ('architecture_only', 'construction_only', 'design_and_build')),
  category text check (category in ('Residential', 'Commercial', 'Healthcare', 'Estate', 'Renovation', 'Interiors')),
  location text not null default '',
  description text not null default '',
  requirements text not null default '',
  estimated_budget_ngn numeric(16,2) check (estimated_budget_ngn is null or estimated_budget_ngn >= 0),
  expected_timeline text not null default '',
  assigned_membership_id uuid,
  status text not null default 'new' check (status in ('new', 'contacted', 'consultation_scheduled', 'under_review', 'proposal_preparation', 'proposal_submitted', 'accepted', 'declined')),
  accepted_project_id uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(client_id, organization_id) references public.clients(id, organization_id) on delete restrict,
  foreign key(assigned_membership_id, organization_id) references public.organization_memberships(id, organization_id) on delete restrict,
  foreign key(created_by, organization_id) references public.organization_memberships(id, organization_id) on delete restrict,
  foreign key(accepted_project_id, organization_id) references public.projects(id, organization_id) on delete restrict,
  check (accepted_project_id is null or status = 'accepted')
);

create index if not exists inquiries_org_status_idx on public.project_inquiries(organization_id, status, created_at desc);
create index if not exists inquiries_client_idx on public.project_inquiries(client_id, created_at desc);

create or replace function public.validate_inquiry_project_link()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.accepted_project_id is not null and not exists (
    select 1 from public.projects p where p.id = new.accepted_project_id
      and p.organization_id = new.organization_id and p.client_id = new.client_id
  ) then raise exception using errcode = '23514', message = 'Accepted project must belong to this client'; end if;
  return new;
end;
$$;
create trigger validate_inquiry_project_link_before_write before insert or update on public.project_inquiries
  for each row execute function public.validate_inquiry_project_link();

create or replace function public.audit_client_or_inquiry_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid; row_id uuid; org_id uuid; entity_name text; before_record jsonb; after_record jsonb;
begin
  row_id := new.id; org_id := new.organization_id; entity_name := tg_table_name;
  select id into actor from public.organization_memberships
    where organization_id = org_id and user_id = auth.uid() and status = 'active' limit 1;
  if actor is null then raise exception using errcode = '42501', message = 'Active organization membership required'; end if;
  if tg_op = 'UPDATE' then
    before_record := to_jsonb(old); new.updated_at := now();
  end if;
  after_record := to_jsonb(new);
  insert into public.audit_events(organization_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(org_id, actor, entity_name, row_id, lower(tg_op), before_record, after_record);
  return new;
end;
$$;

create trigger audit_client_write before insert or update on public.clients
  for each row execute function public.audit_client_or_inquiry_change();
create trigger audit_inquiry_write before insert or update on public.project_inquiries
  for each row execute function public.audit_client_or_inquiry_change();

alter table public.clients enable row level security;
alter table public.project_inquiries enable row level security;

create policy clients_read_managers on public.clients for select to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']));
create policy clients_insert_managers on public.clients for insert to authenticated
  with check (public.has_org_role(organization_id, array['super_admin', 'project_manager'])
    and exists (select 1 from public.organization_memberships m where m.id = created_by
      and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active'));
create policy clients_update_managers on public.clients for update to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']))
  with check (public.has_org_role(organization_id, array['super_admin', 'project_manager']));

create policy inquiries_read_managers on public.project_inquiries for select to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']));
create policy inquiries_insert_managers on public.project_inquiries for insert to authenticated
  with check (public.has_org_role(organization_id, array['super_admin', 'project_manager'])
    and exists (select 1 from public.organization_memberships m where m.id = created_by
      and m.organization_id = organization_id and m.user_id = auth.uid() and m.status = 'active'));
create policy inquiries_update_managers on public.project_inquiries for update to authenticated
  using (public.has_org_role(organization_id, array['super_admin', 'project_manager']))
  with check (public.has_org_role(organization_id, array['super_admin', 'project_manager']));

revoke all on public.clients, public.project_inquiries from anon, authenticated;
grant select, insert on public.clients, public.project_inquiries to authenticated;
grant update(name, client_type, email, phone, contact_person, address, notes, archived_at)
  on public.clients to authenticated;
grant update(proposed_name, project_type, category, location, description, requirements,
  estimated_budget_ngn, expected_timeline, assigned_membership_id, status, accepted_project_id)
  on public.project_inquiries to authenticated;
grant update(project_type, client_id) on public.projects to authenticated;
revoke execute on function public.audit_client_or_inquiry_change(),
  public.validate_project_lifecycle(), public.validate_inquiry_project_link() from public, anon, authenticated;
