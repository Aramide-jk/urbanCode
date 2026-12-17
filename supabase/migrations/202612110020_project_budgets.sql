-- Budget approvals preserve the initial estimate separately from the current
-- approved budget. The backfill changes only the newly added snapshot column.
-- Rollback requires first dropping this migration's trigger/function/table,
-- then the original_budget_ngn column. It intentionally does not restore
-- authenticated budget writes; review migration001's grants if rolling back.
-- project_budget_changes includes decision_idempotency_key to make the approve
-- and reject RPCs safely retryable without weakening finalized history.

alter table public.projects add column original_budget_ngn numeric(16,2)
  check(original_budget_ngn is null or original_budget_ngn>=0);
update public.projects set original_budget_ngn=budget_ngn;

create or replace function public.guard_project_budget_snapshot()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    new.original_budget_ngn:=new.budget_ngn;
  elsif new.original_budget_ngn is distinct from old.original_budget_ngn then
    raise exception using errcode='23514',message='Original project budget snapshot is immutable';
  end if;
  return new;
end;
$$;
create trigger project_budget_snapshot_guard before insert or update on public.projects
for each row execute function public.guard_project_budget_snapshot();

-- Remove the general authenticated update grant for the approved budget.
-- Approval RPCs are SECURITY DEFINER and remain the only authenticated path.
revoke update(budget_ngn,original_budget_ngn) on public.projects from anon,authenticated;

create table public.project_budget_changes (
  id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  previous_budget_ngn numeric(16,2),
  proposed_budget_ngn numeric(16,2) check(proposed_budget_ngn is null or proposed_budget_ngn>=0),
  reason text not null check(length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  proposed_by uuid not null,
  created_at timestamptz not null default now(),
  decision_idempotency_key uuid,
  decided_by uuid,
  decision_reason text not null default '',
  decided_at timestamptz,
  unique(id,organization_id,project_id),
  unique(organization_id,id),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(proposed_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(decided_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((status='pending' and decision_idempotency_key is null and decided_by is null and decided_at is null)
     or (status in ('approved','rejected') and decision_idempotency_key is not null and decided_by is not null and decided_at is not null))
);
-- These indexes serve concrete proposal paths: one pending lookup/constraint,
-- decision-key replay, and the project change-history list in newest-first order.
create unique index project_budget_changes_one_pending on public.project_budget_changes(project_id) where status='pending';
create unique index project_budget_changes_decision_key on public.project_budget_changes(organization_id,decision_idempotency_key) where decision_idempotency_key is not null;
create index project_budget_changes_project_recent on public.project_budget_changes(project_id,created_at desc);
alter table public.project_budget_changes enable row level security;
create policy project_budget_changes_read on public.project_budget_changes for select to authenticated
  using(public.has_org_role(organization_id,array['super_admin']) or exists(
    select 1 from public.organization_memberships m join public.project_members pm on pm.membership_id=m.id
    where m.organization_id=project_budget_changes.organization_id and m.user_id=auth.uid() and m.status='active'
      and m.role='project_manager' and pm.project_id=project_budget_changes.project_id and pm.access_kind='employee'));
revoke all on public.project_budget_changes from public,anon,authenticated;
grant select on public.project_budget_changes to authenticated;

create or replace function public.guard_project_budget_change_history()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' then raise exception using errcode='23503',message='Budget change history cannot be deleted'; end if;
  if old.id is distinct from new.id or old.organization_id is distinct from new.organization_id or old.project_id is distinct from new.project_id
    or old.previous_budget_ngn is distinct from new.previous_budget_ngn or old.proposed_budget_ngn is distinct from new.proposed_budget_ngn
    or old.reason is distinct from new.reason or old.proposed_by is distinct from new.proposed_by or old.created_at is distinct from new.created_at then
    raise exception using errcode='23514',message='Budget proposal details are immutable';
  end if;
  if old.status<>'pending' then raise exception using errcode='23514',message='Decided budget change history is immutable'; end if;
  if new.status not in ('pending','approved','rejected') then raise exception using errcode='23514',message='Invalid budget change status'; end if;
  return new;
end;
$$;
create trigger project_budget_change_history_guard before update or delete on public.project_budget_changes
for each row execute function public.guard_project_budget_change_history();

create or replace function public.propose_project_budget_change(
  _project_id uuid,_proposed_budget_ngn numeric,_reason text,_idempotency_key uuid
) returns public.project_budget_changes
language plpgsql security definer set search_path='' as $$
declare p public.projects; actor public.organization_memberships; prior public.project_budget_changes; created public.project_budget_changes;
begin
  if _idempotency_key is null or length(trim(coalesce(_reason,''))) not between 3 and 1000
    or (_proposed_budget_ngn is not null and (_proposed_budget_ngn<0 or _proposed_budget_ngn>99999999999999.99 or _proposed_budget_ngn<>round(_proposed_budget_ngn,2))) then
    raise exception using errcode='22023',message='Invalid project budget change';
  end if;
  select * into p from public.projects where id=_project_id and archived_at is null for update;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=p.organization_id and m.user_id=auth.uid() and m.status='active'
    and (m.role='super_admin' or (m.role='project_manager' and exists(select 1 from public.project_members pm
      where pm.project_id=p.id and pm.membership_id=m.id and pm.organization_id=p.organization_id and pm.access_kind='employee')));
  if not found then raise exception using errcode='42501',message='Assigned Project Manager or Super Admin required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.organization_id::text||':'||_idempotency_key::text,0));
  select * into prior from public.project_budget_changes where id=_idempotency_key;
  if found then
    if prior.organization_id=p.organization_id and prior.project_id=p.id and prior.proposed_by=actor.id
      and prior.proposed_budget_ngn is not distinct from _proposed_budget_ngn and prior.reason=trim(_reason) then return prior; end if;
    raise exception using errcode='40001',message='Budget change idempotency key reused with different details';
  end if;
  if exists(select 1 from public.project_budget_changes where project_id=p.id and status='pending') then
    raise exception using errcode='23505',message='A budget change is already awaiting approval';
  end if;
  insert into public.project_budget_changes(id,organization_id,project_id,previous_budget_ngn,proposed_budget_ngn,reason,proposed_by)
    values(_idempotency_key,p.organization_id,p.id,p.budget_ngn,_proposed_budget_ngn,trim(_reason),actor.id) returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(p.organization_id,p.id,actor.id,'project_budget_change',created.id,'proposed',to_jsonb(created));
  return created;
end;
$$;

create or replace function public.decide_project_budget_change(
  _change_id uuid,_decision text,_reason text,_idempotency_key uuid
) returns public.project_budget_changes
language plpgsql security definer set search_path='' as $$
declare c public.project_budget_changes; p public.projects; actor public.organization_memberships; saved public.project_budget_changes;
begin
  select * into c from public.project_budget_changes where id=_change_id for update;
  if not found then raise exception using errcode='P0002',message='Budget change unavailable'; end if;
  select * into actor from public.organization_memberships m where m.organization_id=c.organization_id and m.user_id=auth.uid()
    and m.status='active' and m.role='super_admin';
  if not found then raise exception using errcode='42501',message='Super Admin approval required'; end if;
  if c.decision_idempotency_key=_idempotency_key and _idempotency_key is not null then
    if ((c.status='approved' and _decision='approve') or (c.status='rejected' and _decision='reject'))
      and c.decision_reason=trim(coalesce(_reason,'')) then return c; end if;
    raise exception using errcode='40001',message='Budget decision key reused with different details';
  end if;
  if c.status<>'pending' then raise exception using errcode='40001',message='Budget change is already decided'; end if;
  if _idempotency_key is null or _decision not in ('approve','reject') or (_decision='reject' and length(trim(coalesce(_reason,'')))<3) then
    raise exception using errcode='22023',message='Invalid budget decision';
  end if;
  select * into p from public.projects where id=c.project_id and organization_id=c.organization_id for update;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  if _decision='approve' and p.budget_ngn is distinct from c.previous_budget_ngn then
    raise exception using errcode='40001',message='Approved budget changed since this proposal; create a new proposal';
  end if;
  if _decision='approve' then update public.projects set budget_ngn=c.proposed_budget_ngn where id=p.id; end if;
  update public.project_budget_changes set status=case when _decision='approve' then 'approved' else 'rejected' end,
    decision_idempotency_key=_idempotency_key,decided_by=actor.id,decision_reason=trim(coalesce(_reason,'')),decided_at=now()
    where id=c.id returning * into saved;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(c.organization_id,c.project_id,actor.id,'project_budget_change',c.id,case when _decision='approve' then 'approved' else 'rejected' end,to_jsonb(c),to_jsonb(saved));
  return saved;
end;
$$;

-- Public API names used by the project finance routes. The *_change versions
-- remain the underlying workflow implementation.
create or replace function public.propose_project_budget(
  _project_id uuid,_proposed_budget_ngn numeric,_reason text,_idempotency_key uuid
) returns public.project_budget_changes
language plpgsql security definer set search_path='' as $$
begin
  return public.propose_project_budget_change(_project_id,_proposed_budget_ngn,_reason,_idempotency_key);
end;
$$;
create or replace function public.decide_project_budget(
  _change_id uuid,_decision text,_reason text,_idempotency_key uuid
) returns public.project_budget_changes
language plpgsql security definer set search_path='' as $$
begin
  return public.decide_project_budget_change(_change_id,_decision,_reason,_idempotency_key);
end;
$$;

create or replace function public.project_budget_summary(_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.projects; commitments numeric; expenses numeric; payments numeric;
  unpaid_invoices numeric; wages numeric; categories jsonb; warning text;
begin
  select * into p from public.projects where id=_project_id and archived_at is null;
  if not found or not (public.can_review_project(_project_id) or public.accounting_can_operate(_project_id,p.organization_id)) then
    raise exception using errcode='42501',message='Project budget access required';
  end if;
  select coalesce(sum(e.amount_ngn) filter(where e.entry_kind='commitment'),0),
         coalesce(sum(e.amount_ngn) filter(where e.entry_kind='expense'),0),
         coalesce(sum(e.amount_ngn) filter(where e.entry_kind='payment'),0)
    into commitments,expenses,payments
    from public.project_financial_entries e
    where e.project_id=p.id and e.entry_kind in ('commitment','expense','payment')
      and not exists(select 1 from public.project_financial_entries r where r.reverses_entry_id=e.id);
  select coalesce(sum(i.amount_ngn-i.paid_amount_ngn),0) into unpaid_invoices
    from public.supplier_invoices i where i.project_id=p.id and i.status='approved';
  with earned as (
    select a.id,a.organization_id,a.project_id,coalesce(sum(w.earned_ngn),0) amount
    from public.project_artisans a left join public.artisan_work_entries w on w.artisan_id=a.id and w.status='verified'
    where a.project_id=p.id group by a.id,a.organization_id,a.project_id
  ), cash as (
    select a.id,coalesce(sum(case when c.cash_kind in ('payment','advance') then c.amount_ngn
      when c.cash_kind='reversal' then -c.amount_ngn else 0 end),0) amount
    from public.project_artisans a left join public.artisan_cash_entries c on c.artisan_id=a.id
    where a.project_id=p.id group by a.id
  ) select coalesce(sum(greatest(0,e.amount-coalesce(c.amount,0))),0) into wages from earned e left join cash c on c.id=e.id;
  with cats(category) as (values('materials'),('labour'),('equipment'),('transportation'),('professional_fees'),('general_site_costs')),
    spent as (select e.category,sum(e.amount_ngn) amount from public.project_financial_entries e where e.project_id=p.id and e.entry_kind='expense'
      and not exists(select 1 from public.project_financial_entries r where r.reverses_entry_id=e.id) group by e.category)
  select coalesce(jsonb_object_agg(c.category,coalesce(s.amount,0) order by c.category),'{}'::jsonb) into categories
    from cats c left join spent s using(category);
  warning:=case when p.budget_ngn is null then 'unset'
    when p.budget_ngn=0 and expenses>0 then 'exceeded'
    when p.budget_ngn=0 then 'none'
    when expenses>=p.budget_ngn then 'exceeded'
    when expenses>=p.budget_ngn*0.8 then 'near' else 'none' end;
  return jsonb_build_object('project_id',p.id,'original_budget_ngn',p.original_budget_ngn,'approved_budget_ngn',p.budget_ngn,
    'net_commitments_ngn',commitments,'net_expenses_ngn',expenses,'net_payments_ngn',payments,
    'unpaid_invoices_ngn',unpaid_invoices,'verified_outstanding_wages_ngn',wages,
    'expense_categories_ngn',categories,'budget_warning',warning);
end;
$$;

-- PostgREST returns this SETOF JSONB as an array. A null project filter gives
-- the dashboard all active projects the caller may review or account for.
create or replace function public.project_financial_summaries(_project_id uuid default null)
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
  return query
    select public.project_budget_summary(p.id)
    from public.projects p
    where p.archived_at is null and (_project_id is null or p.id=_project_id)
      and (public.can_review_project(p.id) or public.accounting_can_operate(p.id,p.organization_id))
    order by p.created_at desc,p.id;
end;
$$;

revoke all on function public.guard_project_budget_snapshot(),public.guard_project_budget_change_history(),
 public.propose_project_budget_change(uuid,numeric,text,uuid),public.decide_project_budget_change(uuid,text,text,uuid),
 public.propose_project_budget(uuid,numeric,text,uuid),public.decide_project_budget(uuid,text,text,uuid),
 public.project_budget_summary(uuid),public.project_financial_summaries(uuid) from public,anon,authenticated;
grant execute on function public.propose_project_budget(uuid,numeric,text,uuid),
 public.decide_project_budget(uuid,text,text,uuid),public.project_budget_summary(uuid),public.project_financial_summaries(uuid) to authenticated;
