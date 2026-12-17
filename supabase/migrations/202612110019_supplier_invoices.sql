-- Supplier invoices and payment history. This migration is additive.
-- Rollback (only when intentionally discarding these records): remove Storage
-- policies/bucket, RPCs/triggers, then reversal, payment, and invoice tables.
-- Restore migration018's replaced policies first:
--   drop policy procurement_suppliers_read on public.procurement_suppliers;
--   create policy procurement_suppliers_read on public.procurement_suppliers for select to authenticated
--     using(public.has_org_role(organization_id,array['super_admin','project_manager','procurement_officer','accountant','storekeeper'])
--       or exists(select 1 from public.projects p where p.organization_id=procurement_suppliers.organization_id
--         and public.has_project_responsibility(p.id,'procurement')));
--   drop policy purchase_orders_read on public.purchase_orders;
--   create policy purchase_orders_read on public.purchase_orders for select to authenticated
--     using(public.can_read_operational_project(project_id) or public.has_project_responsibility(project_id,'procurement')
--       or public.has_project_responsibility(project_id,'accounting'));
-- Then drop accounting_evidence_upload/read policies and bucket, both evidence
-- guard triggers/functions, helper/RPCs, supporting indexes and tables in reverse order.
-- Indexes support the PO exposure sum, invoice/project and payment-history
-- screens, evidence path lookup from Storage RLS, and idempotency/normalization
-- constraints. Each is consumed by those queries or integrity checks below.

create table public.supplier_invoices (
  id uuid primary key,
  organization_id uuid not null,
  project_id uuid not null,
  supplier_id uuid not null,
  purchase_order_id uuid,
  invoice_number text not null check(length(trim(invoice_number)) between 1 and 120),
  issued_on date not null,
  due_on date,
  category text not null check(category in ('materials','labour','equipment','transportation','professional_fees','general_site_costs')),
  amount_ngn numeric(16,2) not null check(amount_ngn>0),
  description text not null check(length(trim(description)) between 3 and 2000),
  evidence_path text not null,
  status text not null default 'pending_approval' check(status in ('pending_approval','approved','rejected','voided')),
  paid_amount_ngn numeric(16,2) not null default 0 check(paid_amount_ngn>=0 and paid_amount_ngn<=amount_ngn),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  finance_entry_id uuid unique references public.project_financial_entries(id) on delete restrict,
  decision_key uuid,
  decision_by uuid,
  decision_reason text not null default '',
  decided_at timestamptz,
  void_key uuid,
  void_reason text not null default '',
  voided_at timestamptz,
  unique(id,organization_id,project_id),
  unique(organization_id,id),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(supplier_id,organization_id) references public.procurement_suppliers(id,organization_id) on delete restrict,
  foreign key(purchase_order_id,organization_id,project_id) references public.purchase_orders(id,organization_id,project_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(decision_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((status='pending_approval' and finance_entry_id is null and decision_key is null and decision_by is null and decided_at is null and void_key is null and voided_at is null)
     or (status in ('approved','rejected') and decision_key is not null and decision_by is not null and decided_at is not null and void_key is null and voided_at is null and ((status='approved')=(finance_entry_id is not null)))
     or (status='voided' and finance_entry_id is not null and decision_key is not null and decision_by is not null and decided_at is not null and void_key is not null and voided_at is not null and paid_amount_ngn=0))
);
create unique index supplier_invoices_number_normalized on public.supplier_invoices
 (organization_id,supplier_id,(upper(regexp_replace(trim(invoice_number),'[[:space:]]+',' ','g'))));
create unique index supplier_invoices_decision_key_unique on public.supplier_invoices(organization_id,decision_key) where decision_key is not null;
create unique index supplier_invoices_void_key_unique on public.supplier_invoices(organization_id,void_key) where void_key is not null;
create index supplier_invoices_project_status_recent on public.supplier_invoices(project_id,status,created_at desc);
create index supplier_invoices_po_status on public.supplier_invoices(purchase_order_id,status) where purchase_order_id is not null;
create unique index supplier_invoices_evidence_path on public.supplier_invoices(evidence_path);

create table public.supplier_invoice_payments (
  id uuid primary key,
  invoice_id uuid not null,
  organization_id uuid not null,
  project_id uuid not null,
  amount_ngn numeric(16,2) not null check(amount_ngn>0),
  paid_on date not null,
  method text not null check(length(trim(method)) between 2 and 60),
  reference text not null default '' check(length(reference)<=160),
  evidence_path text not null,
  finance_entry_id uuid not null unique references public.project_financial_entries(id) on delete restrict,
  created_by uuid not null,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique(organization_id,idempotency_key), unique(id,invoice_id,organization_id,project_id),
  foreign key(invoice_id,organization_id,project_id) references public.supplier_invoices(id,organization_id,project_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index supplier_invoice_payments_invoice_recent on public.supplier_invoice_payments(invoice_id,paid_on desc,created_at desc);
create unique index supplier_invoice_payments_evidence_path on public.supplier_invoice_payments(evidence_path);

create or replace function public.guard_supplier_invoice_history()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception using errcode='23503',message='Supplier invoice history cannot be deleted'; end if;
 if old.organization_id is distinct from new.organization_id or old.project_id is distinct from new.project_id or old.supplier_id is distinct from new.supplier_id
   or old.purchase_order_id is distinct from new.purchase_order_id or old.invoice_number is distinct from new.invoice_number
   or old.issued_on is distinct from new.issued_on or old.due_on is distinct from new.due_on or old.category is distinct from new.category
   or old.amount_ngn is distinct from new.amount_ngn or old.description is distinct from new.description or old.evidence_path is distinct from new.evidence_path
   or old.created_by is distinct from new.created_by or old.created_at is distinct from new.created_at then
   raise exception using errcode='23514',message='Invoice source details are immutable'; end if;
 if old.status in ('rejected','voided') then raise exception using errcode='23514',message='Finalized invoice history is immutable'; end if;
 if old.status='pending_approval' and new.status not in ('pending_approval','approved','rejected') then raise exception using errcode='23514',message='Invalid invoice transition'; end if;
 if old.status='approved' and new.status not in ('approved','voided') then raise exception using errcode='23514',message='Invalid invoice transition'; end if;
 if old.status='pending_approval' and new.status='pending_approval' and new.paid_amount_ngn is distinct from old.paid_amount_ngn then
   raise exception using errcode='23514',message='Pending invoices cannot have payments'; end if;
 if old.status='approved' and (new.decision_key is distinct from old.decision_key or new.decision_by is distinct from old.decision_by
   or new.decision_reason is distinct from old.decision_reason or new.decided_at is distinct from old.decided_at) then
   raise exception using errcode='23514',message='Invoice decision history is immutable'; end if;
 if old.status='approved' and new.status='voided' and (old.paid_amount_ngn<>0 or new.paid_amount_ngn<>old.paid_amount_ngn) then
   raise exception using errcode='23514',message='Only unpaid invoices may be voided'; end if;
 return new;
end;$$;
create trigger supplier_invoice_history_guard before update or delete on public.supplier_invoices for each row execute function public.guard_supplier_invoice_history();
create or replace function public.prevent_supplier_payment_mutation()
returns trigger language plpgsql security definer set search_path='' as $$
begin raise exception using errcode='23514',message='Supplier payment history is immutable'; end;$$;
create trigger supplier_invoice_payment_immutable before update or delete on public.supplier_invoice_payments for each row execute function public.prevent_supplier_payment_mutation();

create table public.supplier_invoice_payment_reversals (
  id uuid primary key,
  payment_id uuid not null unique,
  invoice_id uuid not null,
  organization_id uuid not null,
  project_id uuid not null,
  reason text not null check(length(trim(reason)) between 3 and 1000),
  finance_entry_id uuid not null unique references public.project_financial_entries(id) on delete restrict,
  created_by uuid not null,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique(organization_id,idempotency_key),
  foreign key(payment_id,invoice_id,organization_id,project_id) references public.supplier_invoice_payments(id,invoice_id,organization_id,project_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create trigger supplier_invoice_reversal_immutable before update or delete on public.supplier_invoice_payment_reversals for each row execute function public.prevent_supplier_payment_mutation();

alter table public.supplier_invoices enable row level security;
alter table public.supplier_invoice_payments enable row level security;
alter table public.supplier_invoice_payment_reversals enable row level security;
create policy supplier_invoices_read on public.supplier_invoices for select to authenticated using(
  public.has_org_role(organization_id,array['super_admin']) or
  (exists(select 1 from public.project_members pm join public.organization_memberships m on m.id=pm.membership_id
    where pm.project_id=supplier_invoices.project_id and pm.access_kind='employee' and m.user_id=auth.uid() and m.status='active'
      and (m.role in ('project_manager','accountant') or exists(select 1 from public.project_member_responsibilities r where r.project_id=pm.project_id and r.membership_id=m.id and r.responsibility='accounting'))))
);
create policy supplier_invoice_payments_read on public.supplier_invoice_payments for select to authenticated using(
  exists(select 1 from public.supplier_invoices i where i.id=invoice_id));
create policy supplier_invoice_reversals_read on public.supplier_invoice_payment_reversals for select to authenticated using(
  exists(select 1 from public.supplier_invoices i where i.id=invoice_id));
revoke all on public.supplier_invoices,public.supplier_invoice_payments,public.supplier_invoice_payment_reversals from public,anon,authenticated;
grant select on public.supplier_invoices,public.supplier_invoice_payments,public.supplier_invoice_payment_reversals to authenticated;

create or replace function public.accounting_can_operate(_project_id uuid,_organization_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.projects p join public.organization_memberships m on m.organization_id=p.organization_id
   where p.id=_project_id and p.organization_id=_organization_id and p.archived_at is null and m.user_id=auth.uid() and m.status='active'
   and (m.role='super_admin' or (m.role='project_manager' and exists(select 1 from public.project_members pm
     where pm.project_id=p.id and pm.membership_id=m.id and pm.access_kind='employee')) or exists(select 1 from public.project_members pm
     where pm.project_id=p.id and pm.membership_id=m.id and pm.access_kind='employee'
       and (m.role='accountant' or exists(select 1 from public.project_member_responsibilities r where r.project_id=p.id and r.membership_id=m.id and r.responsibility='accounting')))));
$$;

-- Allow primary assigned accountants (and explicit accounting responsibility)
-- to read supplier and PO choices required by invoice entry.
drop policy procurement_suppliers_read on public.procurement_suppliers;
create policy procurement_suppliers_read on public.procurement_suppliers for select to authenticated using(
 public.has_org_role(organization_id,array['super_admin','project_manager','procurement_officer','storekeeper']) or
 exists(select 1 from public.project_members pm join public.organization_memberships m on m.id=pm.membership_id
   where pm.organization_id=procurement_suppliers.organization_id and pm.access_kind='employee' and m.user_id=auth.uid() and m.status='active'
     and (m.role='accountant' or exists(select 1 from public.project_member_responsibilities r
       where r.project_id=pm.project_id and r.membership_id=pm.membership_id and r.responsibility in ('accounting','procurement')))));
drop policy purchase_orders_read on public.purchase_orders;
create policy purchase_orders_read on public.purchase_orders for select to authenticated using(
 public.can_read_operational_project(project_id) or public.has_project_responsibility(project_id,'procurement') or
 public.has_project_responsibility(project_id,'accounting') or public.accounting_can_operate(project_id,organization_id));

create or replace function public.create_supplier_invoice(_project_id uuid,_supplier_id uuid,_purchase_order_id uuid,
 _invoice_number text,_issued_on date,_due_on date,_category text,_amount_ngn numeric,_description text,_evidence_path text,_idempotency_key uuid)
returns public.supplier_invoices language plpgsql security definer set search_path='' as $$
declare p public.projects; actor public.organization_memberships; prior public.supplier_invoices; po public.purchase_orders; exposure numeric;
begin
 if _idempotency_key is null then raise exception using errcode='22023',message='Idempotency key required'; end if;
 select * into p from public.projects where id=_project_id and archived_at is null;
 if not found or not public.accounting_can_operate(_project_id,p.organization_id) then raise exception using errcode='42501',message='Accounting project access required'; end if;
 select * into actor from public.organization_memberships where organization_id=p.organization_id and user_id=auth.uid() and status='active';
 if _amount_ngn is null or _amount_ngn<=0 or _amount_ngn>99999999999999.99 or _amount_ngn<>round(_amount_ngn,2)
   or _issued_on is null or (_due_on is not null and _due_on<_issued_on) or _category not in ('materials','labour','equipment','transportation','professional_fees','general_site_costs')
   or length(trim(coalesce(_invoice_number,''))) not between 1 and 120 or length(trim(coalesce(_description,''))) not between 3 and 2000
   or _evidence_path !~ ('^'||p.organization_id::text||'/'||_project_id::text||'/'||_idempotency_key::text||'/invoice/[A-Fa-f0-9_-]+\.(pdf|jpg|jpeg|png|webp)$')
   then raise exception using errcode='22023',message='Invalid supplier invoice details or evidence path'; end if;
 perform pg_advisory_xact_lock(hashtextextended(_project_id::text||':'||_idempotency_key::text,0));
 select * into prior from public.supplier_invoices where id=_idempotency_key;
 if found then
   if prior.created_by=actor.id and prior.project_id=_project_id and prior.supplier_id=_supplier_id and prior.purchase_order_id is not distinct from _purchase_order_id
    and prior.invoice_number=trim(_invoice_number) and prior.issued_on=_issued_on and prior.due_on is not distinct from _due_on and prior.category=_category and prior.amount_ngn=_amount_ngn
    and prior.description=trim(_description) and prior.evidence_path=_evidence_path then return prior; end if;
   raise exception using errcode='40001',message='Invoice idempotency key reused with changed details';
 end if;
 if not exists(select 1 from public.procurement_suppliers s where s.id=_supplier_id and s.organization_id=p.organization_id) then raise exception using errcode='22023',message='Supplier must belong to project organization'; end if;
 if _purchase_order_id is not null then
   if _category<>'materials' then raise exception using errcode='22023',message='A material purchase order requires the materials expense category'; end if;
   select * into po from public.purchase_orders where id=_purchase_order_id and organization_id=p.organization_id and project_id=_project_id for update;
   if not found or po.status<>'approved' or po.supplier_id<>_supplier_id then raise exception using errcode='22023',message='Purchase order must be approved and match this supplier and project'; end if;
   select coalesce(sum(amount_ngn),0) into exposure from public.supplier_invoices where purchase_order_id=po.id and status in ('pending_approval','approved');
   if exposure+_amount_ngn>po.total_ngn then raise exception using errcode='23514',message='Invoice exceeds remaining purchase order value'; end if;
 end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='accounting-evidence' and o.name=_evidence_path) then raise exception using errcode='22023',message='Upload invoice evidence before recording'; end if;
 insert into public.supplier_invoices(id,organization_id,project_id,supplier_id,purchase_order_id,invoice_number,issued_on,due_on,category,amount_ngn,description,evidence_path,created_by)
 values(_idempotency_key,p.organization_id,_project_id,_supplier_id,_purchase_order_id,trim(_invoice_number),_issued_on,_due_on,_category,_amount_ngn,trim(_description),_evidence_path,actor.id) returning * into prior;
 insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
 values(p.organization_id,_project_id,actor.id,'supplier_invoice',prior.id,'created',to_jsonb(prior));
 return prior;
end;$$;

create or replace function public.decide_supplier_invoice(_invoice_id uuid,_decision text,_reason text,_idempotency_key uuid)
returns public.supplier_invoices language plpgsql security definer set search_path='' as $$
declare i public.supplier_invoices; actor public.organization_memberships; f public.project_financial_entries; action text;
begin
 select * into i from public.supplier_invoices where id=_invoice_id for update;
 if not found then raise exception using errcode='P0002',message='Invoice unavailable'; end if;
 select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
  and (m.role='super_admin' or (m.role='project_manager' and exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id and pm.access_kind='employee')));
 if not found then raise exception using errcode='42501',message='Assigned project manager or Super Admin required'; end if;
 if i.decision_key=_idempotency_key and _idempotency_key is not null then
  if i.status='approved' and _decision='approve' and i.decision_reason=trim(coalesce(_reason,'')) then return i; end if;
  if i.status='rejected' and _decision='reject' and i.decision_reason=trim(coalesce(_reason,'')) then return i; end if;
  raise exception using errcode='40001',message='Decision key reused with changed details';
 end if;
 if i.status<>'pending_approval' then raise exception using errcode='40001',message='Invoice is already decided'; end if;
 if i.created_by=actor.id then raise exception using errcode='42501',message='Invoice author cannot decide their own invoice'; end if;
 if _idempotency_key is null or _decision not in ('approve','reject') or (_decision='reject' and length(trim(coalesce(_reason,'')))<3) then raise exception using errcode='22023',message='Invalid invoice decision'; end if;
 action:=case when _decision='approve' then 'approved' else 'rejected' end;
 if _decision='approve' then
   insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,reverses_entry_id,idempotency_key,created_by)
    select i.organization_id,i.project_id,'expense',i.category,i.amount_ngn,i.issued_on,'Supplier invoice: '||i.invoice_number,s.name,null,i.id,actor.id
    from public.procurement_suppliers s where s.id=i.supplier_id returning * into f;
   update public.supplier_invoices set status='approved',finance_entry_id=f.id,decision_key=_idempotency_key,decision_by=actor.id,decision_reason=trim(coalesce(_reason,'')),decided_at=now() where id=i.id returning * into i;
 else update public.supplier_invoices set status='rejected',decision_key=_idempotency_key,decision_by=actor.id,decision_reason=trim(_reason),decided_at=now() where id=i.id returning * into i; end if;
 insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
 values(i.organization_id,i.project_id,actor.id,'supplier_invoice',i.id,action,jsonb_build_object('status','pending_approval'),to_jsonb(i));
 return i;
end;$$;

create or replace function public.record_supplier_invoice_payment(_invoice_id uuid,_amount_ngn numeric,_paid_on date,_method text,_reference text,_evidence_path text,_idempotency_key uuid)
returns public.supplier_invoice_payments language plpgsql security definer set search_path='' as $$
declare i public.supplier_invoices; actor public.organization_memberships; old public.supplier_invoice_payments; saved public.supplier_invoice_payments; f public.project_financial_entries; s public.procurement_suppliers;
begin
 select * into i from public.supplier_invoices where id=_invoice_id for update; if not found then raise exception using errcode='P0002',message='Invoice unavailable'; end if;
 select * into actor from public.organization_memberships where organization_id=i.organization_id and user_id=auth.uid() and status='active';
 if not found or not public.accounting_can_operate(i.project_id,i.organization_id) then raise exception using errcode='42501',message='Accounting project access required'; end if;
 if _idempotency_key is null then raise exception using errcode='22023',message='Idempotency key required'; end if;
 select * into old from public.supplier_invoice_payments where organization_id=i.organization_id and idempotency_key=_idempotency_key;
 if found then if old.invoice_id=i.id and old.amount_ngn=_amount_ngn and old.paid_on=_paid_on and old.method=trim(_method) and old.reference=trim(coalesce(_reference,'')) and old.evidence_path=_evidence_path and old.created_by=actor.id then return old; end if;
  raise exception using errcode='40001',message='Payment key reused with changed details'; end if;
 if i.status<>'approved' or _amount_ngn is null or _amount_ngn<=0 or _amount_ngn>99999999999999.99 or _amount_ngn<>round(_amount_ngn,2) or _paid_on is null or _paid_on>current_date or _paid_on<i.issued_on or length(trim(coalesce(_method,''))) not between 2 and 60
   or _evidence_path !~ ('^'||i.organization_id::text||'/'||i.project_id::text||'/'||i.id::text||'/'||_idempotency_key::text||'/[A-Fa-f0-9_-]+\.(pdf|jpg|jpeg|png|webp)$') then raise exception using errcode='22023',message='Invalid invoice payment or evidence path'; end if;
 if i.paid_amount_ngn+_amount_ngn>i.amount_ngn then raise exception using errcode='23514',message='Payment exceeds outstanding invoice amount'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='accounting-evidence' and o.name=_evidence_path) then raise exception using errcode='22023',message='Upload payment evidence before recording'; end if;
 select * into s from public.procurement_suppliers where id=i.supplier_id;
 insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,payment_method,payment_reference,idempotency_key,created_by)
 values(i.organization_id,i.project_id,'payment',i.category,_amount_ngn,_paid_on,'Payment for invoice '||i.invoice_number,s.name,trim(_method),nullif(trim(_reference),''),_idempotency_key,actor.id) returning * into f;
 insert into public.supplier_invoice_payments(id,invoice_id,organization_id,project_id,amount_ngn,paid_on,method,reference,evidence_path,finance_entry_id,created_by,idempotency_key)
 values(_idempotency_key,i.id,i.organization_id,i.project_id,_amount_ngn,_paid_on,trim(_method),trim(coalesce(_reference,'')),_evidence_path,f.id,actor.id,_idempotency_key) returning * into saved;
 update public.supplier_invoices set paid_amount_ngn=paid_amount_ngn+_amount_ngn where id=i.id returning * into i;
 insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
 values(i.organization_id,i.project_id,actor.id,'supplier_invoice_payment',saved.id,'recorded',to_jsonb(saved)); return saved;
end;$$;

create or replace function public.reverse_supplier_invoice_payment(_payment_id uuid,_reason text,_idempotency_key uuid)
returns public.supplier_invoice_payment_reversals language plpgsql security definer set search_path='' as $$
declare pay public.supplier_invoice_payments; i public.supplier_invoices; actor public.organization_memberships; prior public.supplier_invoice_payment_reversals; original public.project_financial_entries; rev public.project_financial_entries; saved public.supplier_invoice_payment_reversals;
begin
 select * into pay from public.supplier_invoice_payments where id=_payment_id; if not found then raise exception using errcode='P0002',message='Payment unavailable'; end if;
 select * into i from public.supplier_invoices where id=pay.invoice_id for update;
 select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
  and (m.role='super_admin' or (m.role='project_manager' and exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id and pm.access_kind='employee')));
 if not found then raise exception using errcode='42501',message='Assigned project manager or Super Admin required'; end if;
 select * into prior from public.supplier_invoice_payment_reversals where payment_id=pay.id;
 if found then if prior.idempotency_key=_idempotency_key and prior.reason=trim(coalesce(_reason,'')) then return prior; end if; raise exception using errcode='40001',message='Payment already reversed or key changed'; end if;
 if _idempotency_key is null or length(trim(coalesce(_reason,'')))<3 then raise exception using errcode='22023',message='Reversal reason and key are required'; end if;
 select * into original from public.project_financial_entries where id=pay.finance_entry_id;
 insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,reverses_entry_id,idempotency_key,created_by)
 values(i.organization_id,i.project_id,'reversal',original.category,original.amount_ngn,current_date,'Reversal: '||trim(_reason),original.counterparty,original.id,_idempotency_key,actor.id) returning * into rev;
 insert into public.supplier_invoice_payment_reversals(id,payment_id,invoice_id,organization_id,project_id,reason,finance_entry_id,created_by,idempotency_key)
 values(_idempotency_key,pay.id,i.id,i.organization_id,i.project_id,trim(_reason),rev.id,actor.id,_idempotency_key) returning * into saved;
 update public.supplier_invoices set paid_amount_ngn=paid_amount_ngn-pay.amount_ngn where id=i.id;
 insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
 values(i.organization_id,i.project_id,actor.id,'supplier_invoice_payment',pay.id,'reversed',to_jsonb(saved)); return saved;
end;$$;

create or replace function public.void_supplier_invoice(_invoice_id uuid,_reason text,_idempotency_key uuid)
returns public.supplier_invoices language plpgsql security definer set search_path='' as $$
declare i public.supplier_invoices; actor public.organization_memberships; prior public.supplier_invoices; rev public.project_financial_entries; original public.project_financial_entries;
begin
 select * into i from public.supplier_invoices where id=_invoice_id for update; if not found then raise exception using errcode='P0002',message='Invoice unavailable'; end if;
 select * into actor from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=auth.uid() and m.status='active'
  and (m.role='super_admin' or (m.role='project_manager' and exists(select 1 from public.project_members pm where pm.project_id=i.project_id and pm.membership_id=m.id and pm.access_kind='employee')));
 if not found then raise exception using errcode='42501',message='Assigned project manager or Super Admin required to void invoices'; end if;
 if i.status='voided' and i.void_key=_idempotency_key and i.void_reason=trim(coalesce(_reason,'')) then return i; end if;
 if i.status<>'approved' or i.paid_amount_ngn<>0 then raise exception using errcode='23514',message='Only unpaid approved invoices can be voided'; end if;
 if _idempotency_key is null or length(trim(coalesce(_reason,'')))<3 then raise exception using errcode='22023',message='Void reason and key are required'; end if;
 select * into original from public.project_financial_entries where id=i.finance_entry_id;
 insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,effective_date,description,counterparty,reverses_entry_id,idempotency_key,created_by)
 values(i.organization_id,i.project_id,'reversal',original.category,original.amount_ngn,current_date,'Void supplier invoice: '||trim(_reason),(select name from public.procurement_suppliers where id=i.supplier_id),original.id,_idempotency_key,actor.id) returning * into rev;
 update public.supplier_invoices set status='voided',void_key=_idempotency_key,void_reason=trim(_reason),voided_at=now() where id=i.id returning * into i;
 insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
 values(i.organization_id,i.project_id,actor.id,'supplier_invoice',i.id,'voided',jsonb_build_object('status','approved'),to_jsonb(i)); return i;
end;$$;

-- Keep the existing finance RPC contract and authorization intact, but route
-- invoice, invoice-payment, and approved-PO reversals through their owning
-- workflow RPCs so linked accounting state cannot drift from the ledger.
create or replace function public.record_project_financial_entry(
  _project_id uuid, _entry_kind text, _category text, _amount_ngn numeric,
  _effective_date date, _description text, _counterparty text,
  _payment_method text, _payment_reference text, _reverses_entry_id uuid,
  _idempotency_key uuid
) returns public.project_financial_entries
language plpgsql security definer set search_path = '' as $$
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
    if exists(select 1 from public.supplier_invoices i where i.finance_entry_id=original.id)
      or exists(select 1 from public.supplier_invoice_payments p where p.finance_entry_id=original.id)
      or exists(select 1 from public.purchase_orders o where o.finance_entry_id=original.id and o.status='approved') then
      raise exception using errcode='42501',message='Use the linked invoice, payment, or purchase-order workflow to reverse this finance entry';
    end if;
  elsif _reverses_entry_id is not null then raise exception 'Only reversals may reference an earlier project entry';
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

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('accounting-evidence','accounting-evidence',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy accounting_evidence_upload on storage.objects for insert to authenticated with check(
 bucket_id='accounting-evidence' and name ~* '\.(pdf|jpg|jpeg|png|webp)$' and
 cardinality(string_to_array(name,'/'))=5 and split_part(name,'/',1)~* '^[0-9a-f-]{36}$' and split_part(name,'/',2)~* '^[0-9a-f-]{36}$' and
 split_part(name,'/',3)~* '^[0-9a-f-]{36}$' and split_part(name,'/',5)~* '^[A-Fa-f0-9_-]+\.(pdf|jpg|jpeg|png|webp)$' and position('..' in name)=0 and
 ((split_part(name,'/',4)='invoice') or split_part(name,'/',4)~* '^[0-9a-f-]{36}$') and
 case when split_part(name,'/',1)~* '^[0-9a-f-]{36}$' and split_part(name,'/',2)~* '^[0-9a-f-]{36}$'
   then public.accounting_can_operate(split_part(name,'/',2)::uuid,split_part(name,'/',1)::uuid)
   else false end);
create policy accounting_evidence_read on storage.objects for select to authenticated using(
 bucket_id='accounting-evidence' and
 case when split_part(name,'/',1)~* '^[0-9a-f-]{36}$' and split_part(name,'/',2)~* '^[0-9a-f-]{36}$'
   then public.accounting_can_operate(split_part(name,'/',2)::uuid,split_part(name,'/',1)::uuid)
   else false end);
create or replace function public.guard_accounting_evidence_delete() returns trigger language plpgsql security definer set search_path='' as $$
begin if old.bucket_id='accounting-evidence' and (exists(select 1 from public.supplier_invoices i where i.evidence_path=old.name) or exists(select 1 from public.supplier_invoice_payments p where p.evidence_path=old.name)) then raise exception using errcode='23503',message='Evidence attached to an accounting record cannot be deleted'; end if; return old; end;$$;
create trigger accounting_evidence_delete_guard before delete on storage.objects for each row execute function public.guard_accounting_evidence_delete();

revoke all on function public.accounting_can_operate(uuid,uuid),public.create_supplier_invoice(uuid,uuid,uuid,text,date,date,text,numeric,text,text,uuid),
 public.decide_supplier_invoice(uuid,text,text,uuid),public.record_supplier_invoice_payment(uuid,numeric,date,text,text,text,uuid),
 public.reverse_supplier_invoice_payment(uuid,text,uuid),public.void_supplier_invoice(uuid,text,uuid),public.guard_accounting_evidence_delete(),
 public.guard_supplier_invoice_history(),public.prevent_supplier_payment_mutation() from public,anon,authenticated;
grant execute on function public.accounting_can_operate(uuid,uuid),public.create_supplier_invoice(uuid,uuid,uuid,text,date,date,text,numeric,text,text,uuid),
 public.decide_supplier_invoice(uuid,text,text,uuid),public.record_supplier_invoice_payment(uuid,numeric,date,text,text,text,uuid),
 public.reverse_supplier_invoice_payment(uuid,text,uuid),public.void_supplier_invoice(uuid,text,uuid) to authenticated;
