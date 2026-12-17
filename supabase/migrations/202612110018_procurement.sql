-- Procurement is additive. Rollback: drop storage policies/guard, RPCs and
-- procurement tables in reverse dependency order; restore no existing data.
-- The two composite unique keys on existing request tables support same-project
-- foreign keys; the idempotency keys and line indexes support exact retries and
-- outstanding-quantity checks. Deploy during a low-write window: unique index
-- creation on existing request tables takes a brief write lock.
alter table public.material_requests add constraint material_requests_id_org_project_unique unique(id,organization_id,project_id);
alter table public.material_request_items add constraint material_request_items_id_request_material_unique unique(id,request_id,material_id);

create or replace function public.can_read_operational_project(_project_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.projects p
    join public.organization_memberships m on m.organization_id=p.organization_id
    where p.id=_project_id and p.archived_at is null and m.user_id=auth.uid() and m.status='active'
      and (m.role in ('super_admin','project_manager') or
        (m.role in ('site_manager','site_engineer','storekeeper','quantity_surveyor','procurement_officer')
          and exists(select 1 from public.project_members pm where pm.project_id=p.id
            and pm.membership_id=m.id and pm.access_kind='employee')) or
        (m.role not in ('client','consultant') and
          (public.has_project_responsibility(p.id,'procurement') or public.has_project_responsibility(p.id,'storekeeping')))));
$$;

create or replace function public.assigned_operational_project_summaries(_responsibility text)
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if _responsibility is null or _responsibility not in ('procurement','accounting','storekeeping') then
    raise exception using errcode='22023',message='Unsupported operational responsibility'; end if;
  return query select jsonb_build_object('id',p.id,'title',p.title,'location',p.location,
    'category',p.category,'status',p.status,'services_delivered',p.services_delivered)
  from public.projects p
  join public.project_members pm on pm.project_id=p.id and pm.organization_id=p.organization_id
    and pm.access_kind='employee'
  join public.organization_memberships m on m.id=pm.membership_id and m.organization_id=p.organization_id
  where m.user_id=auth.uid() and m.status='active' and m.role not in ('client','consultant')
    and p.archived_at is null
    and ((_responsibility='procurement' and m.role='procurement_officer') or
      (_responsibility='accounting' and m.role='accountant') or
      (_responsibility='storekeeping' and m.role='storekeeper') or exists(
      select 1 from public.project_member_responsibilities r where r.project_id=p.id and r.membership_id=m.id
        and r.responsibility=_responsibility))
  order by p.created_at desc,p.id;
end;$$;

-- Procurement staff need the catalog labels used by approved request lines.
drop policy material_catalog_read on public.material_catalog;
create policy material_catalog_read on public.material_catalog for select to authenticated
  using(public.has_org_role(organization_id,array['super_admin','project_manager','site_manager',
    'site_engineer','storekeeper','quantity_surveyor','procurement_officer'])
    or exists(select 1 from public.material_request_items i
      join public.material_requests r on r.id=i.request_id
      where i.material_id=material_catalog.id and r.organization_id=material_catalog.organization_id
        and (public.has_project_responsibility(r.project_id,'procurement')
          or public.has_project_responsibility(r.project_id,'storekeeping'))));

create or replace function public.can_operate_inventory_store(_store_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.inventory_stores s
    join public.organization_memberships m on m.organization_id=s.organization_id
    where s.id=_store_id and m.user_id=auth.uid() and m.status='active'
      and (m.role in ('super_admin','project_manager')
        or (m.role='storekeeper' and (s.project_id is null or exists(select 1 from public.project_members pm
          where pm.project_id=s.project_id and pm.membership_id=m.id and pm.access_kind='employee')))
        or (s.project_id is not null and public.has_project_responsibility(s.project_id,'storekeeping'))));
$$;

create table public.procurement_suppliers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check(length(trim(name)) between 2 and 160), contact_name text not null default '' check(length(contact_name)<=160),
  phone text not null default '' check(length(phone)<=40), created_by uuid not null,
  idempotency_key uuid not null, created_at timestamptz not null default now(),
  unique(organization_id,id), unique(organization_id,idempotency_key),
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create table public.procurement_pm_limits (
  organization_id uuid primary key references public.organizations(id) on delete restrict,
  limit_ngn numeric(16,2) check(limit_ngn>=0),
  updated_by uuid not null, updated_at timestamptz not null default now(),
  foreign key(updated_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null,
  supplier_id uuid not null, created_by uuid not null, status text not null default 'pending_approval'
    check(status in ('pending_approval','approved','rejected')),
  total_ngn numeric(16,2) not null check(total_ngn>0), notes text not null default '' check(length(notes)<=2000),
  idempotency_key uuid not null, created_at timestamptz not null default now(),
  approved_by uuid, decided_at timestamptz, decision_reason text not null default '', decision_key uuid,
  finance_entry_id uuid unique references public.project_financial_entries(id) on delete restrict,
  unique(id,organization_id,project_id), unique(organization_id,idempotency_key), unique(organization_id,decision_key),
  check((status='pending_approval' and approved_by is null and decided_at is null and decision_key is null and finance_entry_id is null)
    or (status='rejected' and approved_by is null and decided_at is not null and decision_key is not null and finance_entry_id is null)
    or (status='approved' and approved_by is not null and decided_at is not null and decision_key is not null and finance_entry_id is not null)),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(supplier_id,organization_id) references public.procurement_suppliers(id,organization_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(approved_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create table public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null,
  order_id uuid not null, request_id uuid not null, request_item_id uuid not null, material_id uuid not null,
  quantity numeric(14,3) not null check(quantity>0), received_quantity numeric(14,3) not null default 0
    check(received_quantity>=0 and received_quantity<=quantity),
  unit_price_ngn numeric(16,2) not null check(unit_price_ngn>0),
  line_total_ngn numeric(16,2) generated always as (round(quantity*unit_price_ngn,2)) stored,
  unique(order_id,request_item_id), unique(id,order_id,organization_id,project_id),
  foreign key(order_id,organization_id,project_id) references public.purchase_orders(id,organization_id,project_id) on delete restrict,
  foreign key(request_id,organization_id,project_id) references public.material_requests(id,organization_id,project_id) on delete restrict,
  foreign key(request_item_id,request_id,material_id) references public.material_request_items(id,request_id,material_id) on delete restrict,
  foreign key(material_id,organization_id) references public.material_catalog(id,organization_id) on delete restrict
);
create index purchase_order_lines_request_item on public.purchase_order_lines(request_item_id);
create index purchase_orders_project_recent on public.purchase_orders(project_id,created_at desc);
create table public.purchase_deliveries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, project_id uuid not null,
  order_id uuid not null, order_line_id uuid not null, store_id uuid not null,
  quantity numeric(14,3) not null check(quantity>0), delivered_on date not null,
  supplier_reference text not null check(length(trim(supplier_reference)) between 1 and 160),
  evidence_path text not null unique, received_by uuid not null,
  inventory_movement_id uuid unique references public.inventory_movements(id) on delete restrict,
  inventory_store_event_id uuid unique references public.inventory_store_events(id) on delete restrict,
  idempotency_key uuid not null, created_at timestamptz not null default now(),
  unique(organization_id,idempotency_key),
  check((inventory_movement_id is null)<>(inventory_store_event_id is null)),
  foreign key(order_line_id,order_id,organization_id,project_id)
    references public.purchase_order_lines(id,order_id,organization_id,project_id) on delete restrict,
  foreign key(store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(received_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index purchase_deliveries_line on public.purchase_deliveries(order_line_id);
create trigger procurement_deliveries_immutable before update or delete on public.purchase_deliveries
  for each row execute function public.prevent_inventory_history_mutation();

alter table public.procurement_suppliers enable row level security;
alter table public.procurement_pm_limits enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_lines enable row level security;
alter table public.purchase_deliveries enable row level security;
create policy procurement_suppliers_read on public.procurement_suppliers for select to authenticated
  using(public.has_org_role(organization_id,array['super_admin','project_manager','procurement_officer','accountant','storekeeper'])
    or exists(select 1 from public.projects p where p.organization_id=procurement_suppliers.organization_id
      and public.has_project_responsibility(p.id,'procurement')));
create policy procurement_pm_limits_read on public.procurement_pm_limits for select to authenticated
  using(public.has_org_role(organization_id,array['super_admin','project_manager']));
create policy purchase_orders_read on public.purchase_orders for select to authenticated
  using(public.can_read_operational_project(project_id) or public.has_project_responsibility(project_id,'procurement')
    or public.has_project_responsibility(project_id,'accounting'));
create policy purchase_order_lines_read on public.purchase_order_lines for select to authenticated
  using(exists(select 1 from public.purchase_orders o where o.id=order_id));
create policy purchase_deliveries_read on public.purchase_deliveries for select to authenticated
  using(exists(select 1 from public.purchase_orders o where o.id=order_id));
revoke all on public.procurement_suppliers,public.procurement_pm_limits,public.purchase_orders,
  public.purchase_order_lines,public.purchase_deliveries from public,anon,authenticated;
grant select on public.procurement_suppliers,public.procurement_pm_limits,public.purchase_orders,
  public.purchase_order_lines,public.purchase_deliveries to authenticated;

create or replace function public.create_procurement_supplier(_organization_id uuid,_name text,_contact_name text,
  _phone text,_idempotency_key uuid) returns public.procurement_suppliers
language plpgsql security definer set search_path='' as $$
declare actor public.organization_memberships; previous public.procurement_suppliers; created public.procurement_suppliers;
begin
  select * into actor from public.organization_memberships where organization_id=_organization_id and user_id=auth.uid()
    and status='active' and role not in ('client','consultant');
  if not found or not (actor.role in ('super_admin','project_manager') or exists(
    select 1 from public.project_members pm join public.projects p on p.id=pm.project_id
    where pm.membership_id=actor.id and pm.access_kind='employee' and p.organization_id=_organization_id
      and p.archived_at is null and (actor.role='procurement_officer'
        or public.has_project_responsibility(p.id,'procurement')))) then
    raise exception using errcode='42501',message='Project procurement access required'; end if;
  if _idempotency_key is null or length(trim(coalesce(_name,''))) not between 2 and 160
    or length(coalesce(_contact_name,''))>160 or length(coalesce(_phone,''))>40 then
    raise exception using errcode='22023',message='Invalid supplier details'; end if;
  perform pg_advisory_xact_lock(hashtextextended(_organization_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.procurement_suppliers where organization_id=_organization_id and idempotency_key=_idempotency_key;
  if found then
    if previous.name=trim(_name) and previous.contact_name=trim(coalesce(_contact_name,''))
      and previous.phone=trim(coalesce(_phone,'')) then return previous; end if;
    raise exception using errcode='40001',message='Supplier key reused with changed details';
  end if;
  insert into public.procurement_suppliers(organization_id,name,contact_name,phone,created_by,idempotency_key)
    values(_organization_id,trim(_name),trim(coalesce(_contact_name,'')),trim(coalesce(_phone,'')),actor.id,_idempotency_key)
    returning * into created;
  insert into public.audit_events(organization_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(_organization_id,actor.id,'procurement_supplier',created.id,'created',to_jsonb(created));
  return created;
end;$$;

create or replace function public.set_procurement_pm_limit(_organization_id uuid,_limit_ngn numeric)
returns public.procurement_pm_limits language plpgsql security definer set search_path='' as $$
declare actor public.organization_memberships; old_row public.procurement_pm_limits; saved public.procurement_pm_limits;
begin
  select * into actor from public.organization_memberships where organization_id=_organization_id and user_id=auth.uid()
    and status='active' and role='super_admin';
  if not found then raise exception using errcode='42501',message='Super Admin required'; end if;
  if _limit_ngn is not null and (_limit_ngn<0 or _limit_ngn>99999999999999.99 or _limit_ngn<>round(_limit_ngn,2)) then
    raise exception using errcode='22023',message='Invalid NGN approval limit'; end if;
  select * into old_row from public.procurement_pm_limits where organization_id=_organization_id for update;
  if found and old_row.limit_ngn is not distinct from _limit_ngn then return old_row; end if;
  insert into public.procurement_pm_limits(organization_id,limit_ngn,updated_by)
    values(_organization_id,_limit_ngn,actor.id)
    on conflict(organization_id) do update set limit_ngn=excluded.limit_ngn,
      updated_by=excluded.updated_by,updated_at=clock_timestamp() returning * into saved;
  insert into public.audit_events(organization_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(_organization_id,actor.id,'procurement_pm_limit',_organization_id,'limit_changed',
      case when old_row.organization_id is null then null else to_jsonb(old_row) end,to_jsonb(saved));
  return saved;
end;$$;

create or replace function public.create_purchase_order(_project_id uuid,_supplier_id uuid,_lines jsonb,
  _notes text,_idempotency_key uuid) returns public.purchase_orders
language plpgsql security definer set search_path='' as $$
declare project_row public.projects; actor public.organization_memberships; previous public.purchase_orders;
  created public.purchase_orders; line jsonb; item public.material_request_items; req public.material_requests;
  ordered numeric; qty numeric; price numeric; total numeric:=0; normalized jsonb:='[]'::jsonb;
begin
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  select * into actor from public.organization_memberships where organization_id=project_row.organization_id
    and user_id=auth.uid() and status='active' and role not in ('client','consultant');
  if not found or not (actor.role='super_admin' or
    (actor.role in ('project_manager','procurement_officer') and exists(select 1 from public.project_members pm
      where pm.project_id=_project_id and pm.membership_id=actor.id and pm.access_kind='employee')) or
    public.has_project_responsibility(_project_id,'procurement')) then
    raise exception using errcode='42501',message='Project procurement access required'; end if;
  if _idempotency_key is null or jsonb_typeof(_lines)<>'array' or jsonb_array_length(_lines)=0
    or jsonb_array_length(_lines)>100 or length(coalesce(_notes,''))>2000 then
    raise exception using errcode='22023',message='Invalid purchase order'; end if;
  if not exists(select 1 from public.procurement_suppliers s where s.id=_supplier_id
    and s.organization_id=project_row.organization_id) then
    raise exception using errcode='22023',message='Supplier belongs to another organization'; end if;
  perform pg_advisory_xact_lock(hashtextextended(project_row.organization_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.purchase_orders where organization_id=project_row.organization_id
    and idempotency_key=_idempotency_key;
  if found then
    if previous.project_id=_project_id and previous.supplier_id=_supplier_id and previous.notes=coalesce(_notes,'')
      and (select coalesce(jsonb_agg(jsonb_build_object('requestItemId',l.request_item_id,
        'quantity',l.quantity,'unitPriceNgn',l.unit_price_ngn) order by l.request_item_id),'[]'::jsonb)
        from public.purchase_order_lines l where l.order_id=previous.id)=
        (select coalesce(jsonb_agg(jsonb_build_object('requestItemId',(x->>'requestItemId')::uuid,
        'quantity',(x->>'quantity')::numeric,'unitPriceNgn',(x->>'unitPriceNgn')::numeric)
        order by (x->>'requestItemId')::uuid),'[]'::jsonb) from jsonb_array_elements(_lines) x)
      then return previous; end if;
    raise exception using errcode='40001',message='Order key reused with changed details';
  end if;
  if (select count(distinct x->>'requestItemId') from jsonb_array_elements(_lines) x)<>jsonb_array_length(_lines) then
    raise exception using errcode='22023',message='Duplicate material request item'; end if;
  -- Sort locks so concurrent orders cannot each reserve the same approved quantity.
  for line in select x from jsonb_array_elements(_lines) x order by (x->>'requestItemId')::uuid loop
    if (line->>'requestItemId') is null or (line->>'quantity') is null or (line->>'unitPriceNgn') is null then
      raise exception using errcode='22023',message='Incomplete purchase order line'; end if;
    qty:=(line->>'quantity')::numeric; price:=(line->>'unitPriceNgn')::numeric;
    if qty<=0 or qty>99999999999.999 or qty<>round(qty,3) or price<=0 or price>99999999999999.99
      or price<>round(price,2) then raise exception using errcode='22023',message='Invalid quantity or NGN unit price'; end if;
    select * into item from public.material_request_items where id=(line->>'requestItemId')::uuid for update;
    select * into req from public.material_requests where id=item.request_id;
    if item.id is null or req.project_id<>_project_id or req.organization_id<>project_row.organization_id
      or req.status not in ('partially_approved','approved','partially_fulfilled','fulfilled') then
      raise exception using errcode='22023',message='Line requires an approved project material request'; end if;
    select coalesce(sum(l.quantity),0) into ordered from public.purchase_order_lines l
      join public.purchase_orders o on o.id=l.order_id where l.request_item_id=item.id
      and o.status in ('pending_approval','approved');
    if ordered+qty>item.approved_quantity-item.fulfilled_quantity then
      raise exception using errcode='23514',message='Purchase quantity exceeds unfulfilled approved request'; end if;
    total:=total+round(qty*price,2);
    if total>99999999999999.99 then raise exception using errcode='22023',message='Order amount exceeds NGN range'; end if;
    normalized:=normalized||jsonb_build_array(jsonb_build_object('request_id',req.id,'request_item_id',item.id,
      'material_id',item.material_id,'quantity',qty,'unit_price_ngn',price));
  end loop;
  insert into public.purchase_orders(organization_id,project_id,supplier_id,created_by,total_ngn,notes,idempotency_key)
    values(project_row.organization_id,_project_id,_supplier_id,actor.id,total,coalesce(_notes,''),_idempotency_key)
    returning * into created;
  insert into public.purchase_order_lines(organization_id,project_id,order_id,request_id,request_item_id,material_id,quantity,unit_price_ngn)
    select project_row.organization_id,_project_id,created.id,(x->>'request_id')::uuid,(x->>'request_item_id')::uuid,
      (x->>'material_id')::uuid,(x->>'quantity')::numeric,(x->>'unit_price_ngn')::numeric
    from jsonb_array_elements(normalized) x;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor.id,'purchase_order',created.id,'created',
      jsonb_build_object('order',to_jsonb(created),'lines',normalized));
  return created;
end;$$;

create or replace function public.decide_purchase_order(_order_id uuid,_decision text,_reason text,
  _idempotency_key uuid) returns public.purchase_orders
language plpgsql security definer set search_path='' as $$
declare order_row public.purchase_orders; actor public.organization_memberships; setting_row public.procurement_pm_limits;
  line public.purchase_order_lines; item public.material_request_items; ordered numeric; finance_id uuid;
begin
  select * into order_row from public.purchase_orders where id=_order_id for update;
  if not found then raise exception using errcode='P0002',message='Purchase order unavailable'; end if;
  select * into actor from public.organization_memberships where organization_id=order_row.organization_id
    and user_id=auth.uid() and status='active' and role in ('super_admin','project_manager');
  if not found then raise exception using errcode='42501',message='Purchase order approver required'; end if;
  if actor.id=order_row.created_by then raise exception using errcode='42501',message='Self approval is prohibited'; end if;
  if _idempotency_key is null or _decision not in ('approve','reject') or length(coalesce(_reason,''))>2000 then
    raise exception using errcode='22023',message='Invalid purchase order decision'; end if;
  if order_row.status<>'pending_approval' then
    if order_row.decision_key=_idempotency_key and order_row.status=(case when _decision='approve' then 'approved' else 'rejected' end)
      and order_row.decision_reason=coalesce(_reason,'') then return order_row; end if;
    raise exception using errcode='40001',message='Purchase order already decided'; end if;
  if actor.role='project_manager' then
    if not exists(select 1 from public.project_members pm where pm.project_id=order_row.project_id
      and pm.membership_id=actor.id and pm.access_kind='employee') then
      raise exception using errcode='42501',message='Project manager must be assigned to project'; end if;
    select * into setting_row from public.procurement_pm_limits where organization_id=order_row.organization_id;
    if setting_row.limit_ngn is null or order_row.total_ngn>setting_row.limit_ngn then
      raise exception using errcode='42501',message='Purchase order exceeds project manager approval limit'; end if;
  end if;
  if _decision='approve' then
    for line in select * from public.purchase_order_lines where order_id=_order_id order by request_item_id loop
      select * into item from public.material_request_items where id=line.request_item_id for update;
      select coalesce(sum(l.quantity),0) into ordered from public.purchase_order_lines l
        join public.purchase_orders o on o.id=l.order_id where l.request_item_id=item.id
        and o.status in ('pending_approval','approved');
      if ordered>item.approved_quantity-item.fulfilled_quantity then
        raise exception using errcode='23514',message='Approved request no longer covers purchase order'; end if;
    end loop;
    insert into public.project_financial_entries(organization_id,project_id,entry_kind,category,amount_ngn,
      effective_date,description,counterparty,idempotency_key,created_by)
      select order_row.organization_id,order_row.project_id,'commitment','materials',order_row.total_ngn,
        current_date,'Purchase order '||order_row.id::text,s.name,order_row.id,actor.id
      from public.procurement_suppliers s where s.id=order_row.supplier_id returning id into finance_id;
  end if;
  update public.purchase_orders set status=case when _decision='approve' then 'approved' else 'rejected' end,
    approved_by=case when _decision='approve' then actor.id else null end,decided_at=clock_timestamp(),
    decision_reason=coalesce(_reason,''),decision_key=_idempotency_key,
    finance_entry_id=finance_id where id=_order_id returning * into order_row;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(order_row.organization_id,order_row.project_id,actor.id,'purchase_order',order_row.id,_decision,to_jsonb(order_row));
  return order_row;
end;$$;

create or replace function public.record_purchase_delivery(_order_line_id uuid,_store_id uuid,_quantity numeric,
  _delivered_on date,_supplier_reference text,_evidence_path text,_idempotency_key uuid)
returns public.purchase_deliveries language plpgsql security definer set search_path='' as $$
declare line public.purchase_order_lines; order_row public.purchase_orders; store_row public.inventory_stores;
  actor public.organization_memberships; previous public.purchase_deliveries; created public.purchase_deliveries;
  movement_id uuid; event_id uuid; delivered numeric; expected_prefix text;
begin
  select * into line from public.purchase_order_lines where id=_order_line_id;
  if not found then raise exception using errcode='P0002',message='Purchase order line unavailable'; end if;
  select * into order_row from public.purchase_orders where id=line.order_id;
  select * into store_row from public.inventory_stores where id=_store_id;
  if order_row.status<>'approved' or store_row.organization_id<>line.organization_id
    or (store_row.project_id is not null and store_row.project_id<>line.project_id) then
    raise exception using errcode='22023',message='Approved order and matching organization store required'; end if;
  if not public.can_operate_inventory_store(_store_id) then
    raise exception using errcode='42501',message='Store receipt access denied'; end if;
  select * into actor from public.organization_memberships where organization_id=line.organization_id
    and user_id=auth.uid() and status='active';
  if _idempotency_key is null or _quantity is null or _quantity<=0 or _quantity<>round(_quantity,3)
    or _delivered_on is null or _delivered_on>current_date or length(trim(coalesce(_supplier_reference,''))) not between 1 and 160 then
    raise exception using errcode='22023',message='Invalid delivery'; end if;
  expected_prefix:=line.organization_id::text||'/'||line.project_id::text||'/'||line.order_id::text||'/'||_idempotency_key::text||'/';
  if _evidence_path is null or left(_evidence_path,length(expected_prefix))<>expected_prefix
    or length(_evidence_path)<=length(expected_prefix) or _evidence_path like '%..%'
    or not exists(select 1 from storage.objects o where o.bucket_id='purchase-delivery-evidence' and o.name=_evidence_path) then
    raise exception using errcode='22023',message='Verified private delivery evidence required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(line.organization_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.purchase_deliveries where organization_id=line.organization_id
    and idempotency_key=_idempotency_key;
  if found then
    if previous.order_line_id=_order_line_id and previous.store_id=_store_id and previous.quantity=_quantity
      and previous.delivered_on=_delivered_on and previous.supplier_reference=trim(_supplier_reference)
      and previous.evidence_path=_evidence_path then return previous; end if;
    raise exception using errcode='40001',message='Delivery key reused with changed details'; end if;
  select * into line from public.purchase_order_lines where id=_order_line_id for update;
  if line.received_quantity+_quantity>line.quantity then
    raise exception using errcode='23514',message='Delivery exceeds purchase order line'; end if;
  update public.purchase_order_lines set received_quantity=received_quantity+_quantity where id=line.id;
  if store_row.project_id is not null then
    insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,
      movement_type,quantity,reference,notes,idempotency_key)
      values(line.organization_id,line.project_id,_store_id,line.material_id,actor.id,'receipt',_quantity,
        trim(_supplier_reference),'Purchase order delivery '||line.order_id::text,_idempotency_key)
      returning id into movement_id;
  else
    perform public.change_store_balance(_store_id,line.material_id,line.organization_id,_quantity);
    insert into public.inventory_store_events(organization_id,store_id,material_id,actor_membership_id,
      event_kind,quantity,reference,notes)
      values(line.organization_id,_store_id,line.material_id,actor.id,'central_receipt',_quantity,
        trim(_supplier_reference),'Purchase order delivery '||line.order_id::text)
      returning id into event_id;
  end if;
  insert into public.purchase_deliveries(organization_id,project_id,order_id,order_line_id,store_id,quantity,delivered_on,
    supplier_reference,evidence_path,received_by,inventory_movement_id,inventory_store_event_id,idempotency_key)
    values(line.organization_id,line.project_id,line.order_id,line.id,_store_id,_quantity,_delivered_on,
      trim(_supplier_reference),_evidence_path,actor.id,movement_id,event_id,_idempotency_key)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(line.organization_id,line.project_id,actor.id,'purchase_delivery',created.id,'recorded',to_jsonb(created));
  return created;
end;$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('purchase-delivery-evidence','purchase-delivery-evidence',false,20971520,
  array['application/pdf','image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
create policy purchase_delivery_evidence_upload on storage.objects for insert to authenticated
with check(bucket_id='purchase-delivery-evidence' and exists(select 1 from public.purchase_orders o
  where o.organization_id::text=split_part(storage.objects.name,'/',1)
    and o.project_id::text=split_part(storage.objects.name,'/',2)
    and o.id::text=split_part(storage.objects.name,'/',3)
    and o.status='approved' and split_part(storage.objects.name,'/',4)<>''
    and split_part(storage.objects.name,'/',5)<>'' and position('..' in storage.objects.name)=0
    and (public.has_org_role(o.organization_id,array['super_admin','project_manager'])
      or public.has_project_responsibility(o.project_id,'procurement')
      or public.has_project_responsibility(o.project_id,'storekeeping')
      or exists(select 1 from public.organization_memberships m join public.project_members pm on pm.membership_id=m.id
        where m.user_id=auth.uid() and m.status='active' and m.role='storekeeper'
          and pm.project_id=o.project_id and pm.access_kind='employee'))));
create policy purchase_delivery_evidence_read on storage.objects for select to authenticated
using(bucket_id='purchase-delivery-evidence' and exists(select 1 from public.purchase_orders o
  where o.organization_id::text=split_part(storage.objects.name,'/',1)
    and o.project_id::text=split_part(storage.objects.name,'/',2)
    and o.id::text=split_part(storage.objects.name,'/',3)
    and (public.can_read_operational_project(o.project_id)
      or public.has_project_responsibility(o.project_id,'procurement')
      or public.has_project_responsibility(o.project_id,'storekeeping'))));
create or replace function public.guard_purchase_delivery_evidence_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.bucket_id='purchase-delivery-evidence' and exists(select 1 from public.purchase_deliveries d
    where d.evidence_path=old.name) then
    raise exception using errcode='23503',message='Recorded delivery evidence cannot be deleted'; end if;
  return old;
end;$$;
create trigger purchase_delivery_evidence_delete_guard before delete on storage.objects
  for each row execute function public.guard_purchase_delivery_evidence_delete();
revoke all on function public.create_procurement_supplier(uuid,text,text,text,uuid),
  public.set_procurement_pm_limit(uuid,numeric),public.create_purchase_order(uuid,uuid,jsonb,text,uuid),
  public.decide_purchase_order(uuid,text,text,uuid),
  public.record_purchase_delivery(uuid,uuid,numeric,date,text,text,uuid),
  public.guard_purchase_delivery_evidence_delete() from public,anon,authenticated;
grant execute on function public.create_procurement_supplier(uuid,text,text,text,uuid),
  public.set_procurement_pm_limit(uuid,numeric),public.create_purchase_order(uuid,uuid,jsonb,text,uuid),
  public.decide_purchase_order(uuid,text,text,uuid),
  public.record_purchase_delivery(uuid,uuid,numeric,date,text,text,uuid) to authenticated;
