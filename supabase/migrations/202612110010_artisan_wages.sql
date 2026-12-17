-- Artisans do not need login accounts. Attendance/work is verified before it earns wages.
create table public.project_artisans (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null,
  full_name text not null check(length(trim(full_name)) between 2 and 160),
  trade text not null check(length(trim(trade)) between 2 and 100),
  pay_basis text not null check(pay_basis in ('daily','weekly','completed_work')),
  rate_ngn numeric(14,2) not null check(rate_ngn > 0),
  rate_unit text not null default 'day',
  active boolean not null default true,
  created_by uuid not null, created_at timestamptz not null default now(),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  unique(id,project_id,organization_id)
);
create index project_artisans_project on public.project_artisans(project_id);

create table public.artisan_work_entries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null, artisan_id uuid not null,
  work_date date not null, description text not null check(length(trim(description)) between 3 and 1000),
  units numeric(12,3) not null check(units > 0),
  rate_ngn numeric(14,2) not null check(rate_ngn > 0),
  earned_ngn numeric(16,2) generated always as (round(units * rate_ngn,2)) stored,
  status text not null default 'pending' check(status in ('pending','verified')),
  recorded_by uuid not null, verified_by uuid, verified_at timestamptz, created_at timestamptz not null default now(),
  idempotency_key uuid not null unique,
  foreign key(artisan_id,project_id,organization_id) references public.project_artisans(id,project_id,organization_id) on delete restrict,
  foreign key(recorded_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(verified_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((status='verified')=(verified_at is not null))
);
create index artisan_work_entries_artisan_date on public.artisan_work_entries(artisan_id,work_date desc);

create table public.artisan_cash_entries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null, artisan_id uuid not null,
  cash_kind text not null check(cash_kind in ('payment','advance','reversal')),
  amount_ngn numeric(16,2) not null check(amount_ngn > 0),
  paid_on date not null, method text not null check(length(trim(method)) between 2 and 80),
  reference text, note text not null default '', reverses_entry_id uuid references public.artisan_cash_entries(id) on delete restrict,
  idempotency_key uuid not null unique, recorded_by uuid not null, created_at timestamptz not null default now(),
  foreign key(artisan_id,project_id,organization_id) references public.project_artisans(id,project_id,organization_id) on delete restrict,
  foreign key(recorded_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((cash_kind='reversal')=(reverses_entry_id is not null))
);
create unique index artisan_cash_one_reversal on public.artisan_cash_entries(reverses_entry_id) where reverses_entry_id is not null;
create index artisan_cash_entries_artisan_date on public.artisan_cash_entries(artisan_id,paid_on desc);

alter table public.project_artisans enable row level security;
alter table public.artisan_work_entries enable row level security;
alter table public.artisan_cash_entries enable row level security;
create policy artisans_read on public.project_artisans for select to authenticated using(public.can_access_project(project_id)
  and exists(select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.organization_id=project_artisans.organization_id
    and m.status='active' and m.role in ('super_admin','project_manager','site_manager','site_engineer')));
create policy artisan_work_read on public.artisan_work_entries for select to authenticated using(public.can_access_project(project_id)
  and exists(select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.organization_id=artisan_work_entries.organization_id
    and m.status='active' and m.role in ('super_admin','project_manager','site_manager','site_engineer')));
create policy artisan_cash_read on public.artisan_cash_entries for select to authenticated using(public.can_review_project(project_id));
revoke all on public.project_artisans,public.artisan_work_entries,public.artisan_cash_entries from anon,authenticated;
grant select on public.project_artisans,public.artisan_work_entries,public.artisan_cash_entries to authenticated;

create or replace function public.add_project_artisan(_project_id uuid,_full_name text,_trade text,_pay_basis text,_rate_ngn numeric,_rate_unit text)
returns public.project_artisans language plpgsql security definer set search_path=''
as $$
declare actor public.organization_memberships; project_row public.projects; created public.project_artisans;
begin
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception 'Project unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=project_row.organization_id
    and status='active' and role in ('super_admin','project_manager');
  if not found then raise exception 'Not authorized for artisan management'; end if;
  if _pay_basis not in ('daily','weekly','completed_work') or _rate_ngn is null or _rate_ngn<=0
    or length(trim(coalesce(_full_name,''))) not between 2 and 160
    or length(trim(coalesce(_trade,''))) not between 2 and 100
    or length(trim(coalesce(_rate_unit,''))) not between 2 and 40 then raise exception 'Invalid artisan details'; end if;
  insert into public.project_artisans(organization_id,project_id,full_name,trade,pay_basis,rate_ngn,rate_unit,created_by)
    values(project_row.organization_id,_project_id,trim(_full_name),trim(_trade),_pay_basis,_rate_ngn,trim(_rate_unit),actor.id)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,_project_id,actor.id,'project_artisan',created.id,'created',to_jsonb(created));
  return created;
end;$$;

create or replace function public.record_artisan_work(_artisan_id uuid,_work_date date,_description text,_units numeric,_idempotency_key uuid)
returns public.artisan_work_entries language plpgsql security definer set search_path=''
as $$
declare artisan public.project_artisans; actor public.organization_memberships; existing public.artisan_work_entries; created public.artisan_work_entries;
begin
  select * into artisan from public.project_artisans where id=_artisan_id and active for share;
  if not found then raise exception 'Artisan unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=artisan.organization_id
    and status='active' and role in ('super_admin','project_manager','site_manager','site_engineer');
  if not found or (actor.role not in ('super_admin','project_manager') and not exists
    (select 1 from public.project_members pm where pm.project_id=artisan.project_id and pm.membership_id=actor.id and pm.access_kind='employee'))
    then raise exception 'Not assigned to record this work'; end if;
  if _idempotency_key is null then raise exception 'Idempotency key required'; end if;
  select * into existing from public.artisan_work_entries where idempotency_key=_idempotency_key;
  if found then
    if existing.artisan_id=_artisan_id and existing.work_date=_work_date and existing.description=trim(_description)
      and existing.units=_units and existing.recorded_by=actor.id then return existing; end if;
    raise exception 'Idempotency key already used';
  end if;
  if _work_date is null or _units is null or _units<=0 or _units>1000000
    or length(trim(coalesce(_description,''))) not between 3 and 1000 then raise exception 'Invalid work entry'; end if;
  insert into public.artisan_work_entries(organization_id,project_id,artisan_id,work_date,description,units,rate_ngn,recorded_by,idempotency_key)
    values(artisan.organization_id,artisan.project_id,_artisan_id,_work_date,trim(_description),_units,artisan.rate_ngn,actor.id,_idempotency_key)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,created.project_id,actor.id,'artisan_work_entry',created.id,'recorded',to_jsonb(created));
  return created;
end;$$;

create or replace function public.verify_artisan_work(_work_entry_id uuid)
returns public.artisan_work_entries language plpgsql security definer set search_path=''
as $$
declare work public.artisan_work_entries; actor public.organization_memberships;
begin
  select * into work from public.artisan_work_entries where id=_work_entry_id for update;
  if not found then raise exception 'Work entry unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=work.organization_id
    and status='active' and role in ('super_admin','project_manager');
  if not found then raise exception 'Not authorized to verify wages'; end if;
  if work.status='verified' then return work; end if;
  if work.recorded_by=actor.id then raise exception 'Work must be verified by another manager'; end if;
  update public.artisan_work_entries set status='verified',verified_by=actor.id,verified_at=now() where id=work.id returning * into work;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(work.organization_id,work.project_id,actor.id,'artisan_work_entry',work.id,'verified',to_jsonb(work));
  return work;
end;$$;

create or replace function public.record_artisan_cash(_artisan_id uuid,_cash_kind text,_amount_ngn numeric,_paid_on date,
  _method text,_reference text,_note text,_reverses_entry_id uuid,_idempotency_key uuid)
returns public.artisan_cash_entries language plpgsql security definer set search_path=''
as $$
declare artisan public.project_artisans; actor public.organization_memberships; existing public.artisan_cash_entries;
  original public.artisan_cash_entries; created public.artisan_cash_entries;
begin
  select * into artisan from public.project_artisans where id=_artisan_id for share;
  if not found then raise exception 'Artisan unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=artisan.organization_id
    and status='active' and role in ('super_admin','project_manager');
  if not found then raise exception 'Not authorized for artisan payments'; end if;
  if _idempotency_key is null then raise exception 'Idempotency key required'; end if;
  select * into existing from public.artisan_cash_entries where idempotency_key=_idempotency_key;
  if found then
    if existing.artisan_id=_artisan_id and existing.cash_kind=_cash_kind and existing.amount_ngn=_amount_ngn
      and existing.paid_on=_paid_on and existing.method=trim(_method)
      and existing.reference is not distinct from nullif(trim(_reference),'')
      and existing.note=coalesce(_note,'') and existing.reverses_entry_id is not distinct from _reverses_entry_id
      then return existing; end if;
    raise exception 'Idempotency key already used';
  end if;
  if _cash_kind not in ('payment','advance','reversal') or _amount_ngn is null or _amount_ngn<=0 or _amount_ngn>99999999999999.99
    or _paid_on is null or length(trim(coalesce(_method,''))) not between 2 and 80 then raise exception 'Invalid cash entry'; end if;
  if _cash_kind='reversal' then
    select * into original from public.artisan_cash_entries where id=_reverses_entry_id and artisan_id=_artisan_id for update;
    if not found or original.cash_kind='reversal' or original.amount_ngn<>_amount_ngn then raise exception 'Reversal must match an original payment'; end if;
    if exists(select 1 from public.artisan_cash_entries where reverses_entry_id=original.id) then raise exception 'Payment already reversed'; end if;
  elsif _reverses_entry_id is not null then raise exception 'Only reversals may reference a cash entry'; end if;
  insert into public.artisan_cash_entries(organization_id,project_id,artisan_id,cash_kind,amount_ngn,paid_on,method,reference,note,reverses_entry_id,idempotency_key,recorded_by)
    values(artisan.organization_id,artisan.project_id,_artisan_id,_cash_kind,_amount_ngn,_paid_on,trim(_method),nullif(trim(_reference),''),coalesce(_note,''),
      _reverses_entry_id,_idempotency_key,actor.id) returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,created.project_id,actor.id,'artisan_cash_entry',created.id,'recorded',to_jsonb(created));
  return created;
end;$$;

create or replace function public.artisan_balances(_project_id uuid)
returns table(artisan_id uuid,earned_ngn numeric,paid_ngn numeric,advance_ngn numeric,outstanding_ngn numeric,credit_ngn numeric)
language sql stable security definer set search_path=''
as $$
  select a.id,
    coalesce((select sum(w.earned_ngn) from public.artisan_work_entries w where w.artisan_id=a.id and w.status='verified'),0),
    coalesce((select sum(case when c.cash_kind='payment' then c.amount_ngn when c.cash_kind='reversal' and o.cash_kind='payment' then -c.amount_ngn else 0 end)
      from public.artisan_cash_entries c left join public.artisan_cash_entries o on o.id=c.reverses_entry_id where c.artisan_id=a.id),0),
    coalesce((select sum(case when c.cash_kind='advance' then c.amount_ngn when c.cash_kind='reversal' and o.cash_kind='advance' then -c.amount_ngn else 0 end)
      from public.artisan_cash_entries c left join public.artisan_cash_entries o on o.id=c.reverses_entry_id where c.artisan_id=a.id),0),
    greatest(0,coalesce((select sum(w.earned_ngn) from public.artisan_work_entries w where w.artisan_id=a.id and w.status='verified'),0)
      -coalesce((select sum(case when c.cash_kind in ('payment','advance') then c.amount_ngn when c.cash_kind='reversal' then -c.amount_ngn else 0 end)
        from public.artisan_cash_entries c where c.artisan_id=a.id),0)),
    greatest(0,coalesce((select sum(case when c.cash_kind in ('payment','advance') then c.amount_ngn when c.cash_kind='reversal' then -c.amount_ngn else 0 end)
        from public.artisan_cash_entries c where c.artisan_id=a.id),0)
      -coalesce((select sum(w.earned_ngn) from public.artisan_work_entries w where w.artisan_id=a.id and w.status='verified'),0))
  from public.project_artisans a where a.project_id=_project_id
    and exists(select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.organization_id=a.organization_id
      and m.status='active' and m.role in ('super_admin','project_manager'));
$$;

revoke all on function public.add_project_artisan(uuid,text,text,text,numeric,text),
  public.record_artisan_work(uuid,date,text,numeric,uuid),public.verify_artisan_work(uuid),
  public.record_artisan_cash(uuid,text,numeric,date,text,text,text,uuid,uuid),public.artisan_balances(uuid)
  from public,anon,authenticated;
grant execute on function public.add_project_artisan(uuid,text,text,text,numeric,text),
  public.record_artisan_work(uuid,date,text,numeric,uuid),public.verify_artisan_work(uuid),
  public.record_artisan_cash(uuid,text,numeric,date,text,text,text,uuid,uuid),public.artisan_balances(uuid)
  to authenticated;
