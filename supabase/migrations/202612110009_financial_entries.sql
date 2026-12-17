-- First finance ledger: commitments, incurred costs and payments are separate.
-- Entries cannot be edited or deleted; corrections use a linked reversal.
create table public.project_financial_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  entry_kind text not null check (entry_kind in ('commitment','expense','payment','reversal')),
  category text not null check (category in ('materials','labour','equipment','transportation','professional_fees','general_site_costs')),
  amount_ngn numeric(16,2) not null check (amount_ngn > 0),
  effective_date date not null,
  description text not null check (length(trim(description)) between 3 and 1000),
  counterparty text,
  payment_method text,
  payment_reference text,
  reverses_entry_id uuid references public.project_financial_entries(id) on delete restrict,
  idempotency_key uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key (created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  unique (organization_id,idempotency_key),
  check ((entry_kind = 'reversal') = (reverses_entry_id is not null)),
  check (entry_kind <> 'payment' or payment_method is not null)
);
create unique index project_financial_entries_one_reversal on public.project_financial_entries(reverses_entry_id) where reverses_entry_id is not null;
create index project_financial_entries_project_date on public.project_financial_entries(project_id,effective_date desc);
alter table public.project_financial_entries enable row level security;
create policy project_financial_entries_read on public.project_financial_entries for select to authenticated
  using (public.can_review_project(project_id));
revoke all on public.project_financial_entries from anon, authenticated;
grant select on public.project_financial_entries to authenticated;

create or replace function public.record_project_financial_entry(
  _project_id uuid, _entry_kind text, _category text, _amount_ngn numeric,
  _effective_date date, _description text, _counterparty text,
  _payment_method text, _payment_reference text, _reverses_entry_id uuid,
  _idempotency_key uuid
) returns public.project_financial_entries
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.organization_memberships;
  project_row public.projects;
  original public.project_financial_entries;
  existing public.project_financial_entries;
  recorded public.project_financial_entries;
begin
  select * into project_row from public.projects where id = _project_id and archived_at is null;
  if not found then raise exception 'Project unavailable'; end if;
  select * into actor from public.organization_memberships
    where organization_id = project_row.organization_id and user_id = auth.uid()
      and status = 'active' and role in ('super_admin','project_manager');
  if not found then raise exception 'Not authorized for project finance'; end if;
  if _idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  select * into existing from public.project_financial_entries
    where organization_id = project_row.organization_id and idempotency_key = _idempotency_key;
  if found then
    if existing.project_id = _project_id and existing.entry_kind = _entry_kind
      and existing.category = _category and existing.amount_ngn = _amount_ngn
      and existing.effective_date = _effective_date and existing.description = trim(_description)
      and existing.counterparty is not distinct from nullif(trim(_counterparty),'')
      and existing.payment_method is not distinct from nullif(trim(_payment_method),'')
      and existing.payment_reference is not distinct from nullif(trim(_payment_reference),'')
      and existing.reverses_entry_id is not distinct from _reverses_entry_id then return existing;
    end if;
    raise exception 'Idempotency key already used with different details';
  end if;
  if _entry_kind not in ('commitment','expense','payment','reversal')
    or _category not in ('materials','labour','equipment','transportation','professional_fees','general_site_costs')
    or _amount_ngn is null or _amount_ngn <= 0 or _amount_ngn > 99999999999999.99
    or _effective_date is null or length(trim(coalesce(_description,''))) not between 3 and 1000 then
    raise exception 'Invalid financial entry';
  end if;
  if _entry_kind = 'payment' and nullif(trim(_payment_method),'') is null then
    raise exception 'Payment method is required';
  end if;
  if _entry_kind = 'reversal' then
    select * into original from public.project_financial_entries
      where id = _reverses_entry_id and project_id = _project_id and organization_id = project_row.organization_id
      for update;
    if not found or original.entry_kind = 'reversal' or original.category <> _category
      or original.amount_ngn <> _amount_ngn then raise exception 'Reversal must match an original project entry'; end if;
    if exists (select 1 from public.project_financial_entries where reverses_entry_id = original.id) then
      raise exception 'Entry already reversed';
    end if;
  elsif _reverses_entry_id is not null then raise exception 'Only reversals may reference an earlier entry';
  end if;
  insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,
    description,counterparty,payment_method,payment_reference,reverses_entry_id,idempotency_key,created_by)
  values(project_row.organization_id,_project_id,_entry_kind,_category,_amount_ngn,_effective_date,trim(_description),
    nullif(trim(_counterparty),''),nullif(trim(_payment_method),''),nullif(trim(_payment_reference),''),
    _reverses_entry_id,_idempotency_key,actor.id) returning * into recorded;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor.id,'project_financial_entry',recorded.id,'recorded',to_jsonb(recorded));
  return recorded;
end;
$$;
revoke all on function public.record_project_financial_entry(uuid,text,text,numeric,date,text,text,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_project_financial_entry(uuid,text,text,numeric,date,text,text,text,text,uuid,uuid) to authenticated;
