-- Authoritative inventory balances and project material requests.
-- Offline clients may keep request drafts locally, but stock changes happen only
-- through online, audited server transactions.

create table if not exists public.material_catalog (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  unit text not null check (length(trim(unit)) between 1 and 24),
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id),
  foreign key (created_by, organization_id) references public.organization_memberships(id, organization_id) on delete restrict
);

create table if not exists public.inventory_balances (
  project_id uuid not null references public.projects(id) on delete restrict,
  material_id uuid not null references public.material_catalog(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (project_id, material_id),
  foreign key (project_id, organization_id) references public.projects(id, organization_id) on delete restrict,
  foreign key (material_id, organization_id) references public.material_catalog(id, organization_id) on delete restrict
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null,
  material_id uuid not null,
  actor_membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  movement_type text not null check (movement_type in ('receipt','consumption','adjustment_in','adjustment_out','request_fulfillment')),
  quantity numeric(14,3) not null check (quantity > 0),
  reference text not null default '',
  notes text not null default '',
  material_request_item_id uuid,
  idempotency_key uuid not null,
  daily_report_id uuid references public.daily_reports(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (organization_id, actor_membership_id, idempotency_key),
  foreign key (project_id, organization_id) references public.projects(id, organization_id) on delete restrict,
  foreign key (material_id, organization_id) references public.material_catalog(id, organization_id) on delete restrict
);

create table if not exists public.material_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null,
  requested_by uuid not null references public.organization_memberships(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','pending_approval','partially_approved','approved','partially_fulfilled','fulfilled','rejected','cancelled')),
  idempotency_key uuid not null,
  purpose text not null default '',
  needed_by date,
  submitted_at timestamptz,
  decided_at timestamptz,
  fulfilled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, requested_by, idempotency_key),
  foreign key (project_id, organization_id) references public.projects(id, organization_id) on delete restrict,
  constraint material_request_submission_state check ((status = 'draft' and submitted_at is null) or (status <> 'draft' and submitted_at is not null))
);

create table if not exists public.material_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.material_requests(id) on delete restrict,
  material_id uuid not null references public.material_catalog(id) on delete restrict,
  requested_quantity numeric(14,3) not null check (requested_quantity > 0),
  approved_quantity numeric(14,3) not null default 0 check (approved_quantity >= 0 and approved_quantity <= requested_quantity),
  rejected_quantity numeric(14,3) not null default 0 check (rejected_quantity >= 0 and approved_quantity + rejected_quantity <= requested_quantity),
  fulfilled_quantity numeric(14,3) not null default 0 check (fulfilled_quantity >= 0 and fulfilled_quantity <= approved_quantity),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (request_id, material_id)
);

create table if not exists public.material_request_decisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.material_requests(id) on delete restrict,
  request_item_id uuid not null references public.material_request_items(id) on delete restrict,
  actor_membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  idempotency_key uuid not null,
  decision text not null check (decision in ('approve','reject')),
  quantity numeric(14,3) not null check (quantity >= 0),
  comments text not null default '',
  created_at timestamptz not null default now()
  ,unique (actor_membership_id, idempotency_key)
);

alter table public.inventory_movements
  add constraint inventory_movement_request_item_fk
  foreign key (material_request_item_id) references public.material_request_items(id) on delete restrict;

create index if not exists inventory_movements_project_recent on public.inventory_movements(project_id, created_at desc);
create index if not exists material_requests_project_recent on public.material_requests(project_id, created_at desc);
create index if not exists material_requests_pending on public.material_requests(organization_id, submitted_at desc) where status in ('pending_approval','partially_approved','approved','partially_fulfilled');

create or replace function public.prevent_inventory_history_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception using errcode = '55000', message = 'Inventory movements and approval decisions are immutable';
end;
$$;

create or replace function public.guard_material_catalog_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_role(new.organization_id,array['super_admin','project_manager','storekeeper']) then
    raise exception using errcode='42501',message='Only an active inventory manager can change the material catalog';
  end if;
  if tg_op='INSERT' then
    if not exists(select 1 from public.organization_memberships m where m.id=new.created_by and m.organization_id=new.organization_id and m.user_id=auth.uid() and m.status='active') then
      raise exception using errcode='42501',message='The catalog creator must be the signed-in organization member';
    end if;
  elsif new.organization_id<>old.organization_id or new.created_by<>old.created_by then
    raise exception using errcode='55000',message='Material catalog ownership cannot be changed';
  end if;
  new.updated_at:=clock_timestamp();
  return new;
end;
$$;
create trigger material_catalog_guard before insert or update on public.material_catalog for each row execute function public.guard_material_catalog_write();

create or replace function public.can_read_operational_project(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p join public.organization_memberships m on m.organization_id=p.organization_id
    where p.id=_project_id and m.user_id=auth.uid() and m.status='active'
      and m.role in ('super_admin','project_manager','site_manager','site_engineer','storekeeper','quantity_surveyor')
      and (m.role in ('super_admin','project_manager') or exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.membership_id=m.id and pm.access_kind='employee'))
  );
$$;
create trigger inventory_movements_immutable before update or delete on public.inventory_movements for each row execute function public.prevent_inventory_history_mutation();
create trigger material_request_decisions_immutable before update or delete on public.material_request_decisions for each row execute function public.prevent_inventory_history_mutation();

create or replace function public.apply_inventory_movement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare current_balance numeric(14,3); delta numeric(14,3);
begin
  delta := case when new.movement_type in ('receipt','adjustment_in') then new.quantity else -new.quantity end;
  insert into public.inventory_balances(project_id, material_id, organization_id, quantity)
  values (new.project_id, new.material_id, new.organization_id, 0)
  on conflict (project_id, material_id) do nothing;
  select quantity into current_balance from public.inventory_balances
    where project_id = new.project_id and material_id = new.material_id for update;
  if current_balance + delta < 0 then
    raise exception using errcode = '23514', message = 'Insufficient authoritative stock for this movement';
  end if;
  update public.inventory_balances set quantity = current_balance + delta, updated_at = clock_timestamp()
    where project_id = new.project_id and material_id = new.material_id;
  return new;
end;
$$;
create trigger inventory_movement_updates_balance after insert on public.inventory_movements for each row execute function public.apply_inventory_movement();

create or replace function public.save_material_request(
  _project_id uuid, _idempotency_key uuid, _purpose text, _needed_by date,
  _items jsonb, _submit boolean default false, _expected_updated_at timestamptz default null
)
returns public.material_requests language plpgsql security definer set search_path = '' as $$
declare project_row public.projects; req public.material_requests; actor_id uuid;
  entry jsonb; material_uuid uuid; quantity_value numeric; notes_value text; canonical_items jsonb; saved_items jsonb;
begin
  if auth.uid() is null or _idempotency_key is null or pg_catalog.jsonb_typeof(_items) <> 'array' or pg_catalog.jsonb_array_length(_items) > 100 then
    raise exception using errcode = '22023', message = 'A valid material request and idempotency key are required';
  end if;
  select * into project_row from public.projects where id = _project_id and archived_at is null;
  if not found then raise exception using errcode = 'P0002', message = 'Project not found'; end if;
  select m.id into actor_id from public.organization_memberships m
    where m.organization_id = project_row.organization_id and m.user_id = auth.uid() and m.status = 'active'
      and m.role in ('super_admin','project_manager','site_manager','site_engineer','storekeeper') limit 1;
  if actor_id is null or not public.can_access_project(_project_id) then
    raise exception using errcode = '42501', message = 'You are not assigned to prepare requests for this project';
  end if;
  for entry in select value from pg_catalog.jsonb_array_elements(_items) as item_entries(value) loop
    if pg_catalog.jsonb_typeof(entry) <> 'object' or pg_catalog.jsonb_typeof(entry->'material_id') <> 'string'
      or pg_catalog.jsonb_typeof(entry->'requested_quantity') <> 'number' then
      raise exception using errcode = '22023', message = 'Each request line needs a material and quantity';
    end if;
    material_uuid := (entry->>'material_id')::uuid;
    quantity_value := (entry->>'requested_quantity')::numeric;
    if quantity_value <= 0 or quantity_value > 999999999 then raise exception using errcode = '22023', message = 'Requested quantities must be positive and within range'; end if;
    if not exists(select 1 from public.material_catalog c where c.id = material_uuid and c.organization_id = project_row.organization_id and c.active) then
      raise exception using errcode = '22023', message = 'A selected material is unavailable';
    end if;
  end loop;
  if exists(select 1 from pg_catalog.jsonb_array_elements(_items) as item_entries(value) group by value->>'material_id' having count(*) > 1) then
    raise exception using errcode = '22023', message = 'Each material can appear only once in a request';
  end if;
  select coalesce(pg_catalog.jsonb_agg(jsonb_build_object('material_id',(value->>'material_id')::uuid,
    'requested_quantity',(value->>'requested_quantity')::numeric,'notes',coalesce(value->>'notes',''))
    order by (value->>'material_id')::uuid),'[]'::jsonb) into canonical_items
    from pg_catalog.jsonb_array_elements(_items) as item_entries(value);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(project_row.organization_id::text||':'||actor_id::text||':'||_idempotency_key::text,0));
  select * into req from public.material_requests r where r.organization_id=project_row.organization_id and r.requested_by=actor_id and r.idempotency_key=_idempotency_key for update;
  if found then
    select coalesce(pg_catalog.jsonb_agg(jsonb_build_object('material_id',i.material_id,'requested_quantity',i.requested_quantity,'notes',i.notes) order by i.material_id),'[]'::jsonb)
      into saved_items from public.material_request_items i where i.request_id=req.id;
    if req.project_id<>_project_id then raise exception using errcode='42501',message='This idempotency key belongs to another request'; end if;
    if req.status<>'draft' then
      if req.purpose is not distinct from coalesce(_purpose,'') and req.needed_by is not distinct from _needed_by and saved_items=canonical_items then return req; end if;
      raise exception using errcode='40001',message='This request was already submitted with different content';
    end if;
    if _expected_updated_at is null then
      if req.purpose is not distinct from coalesce(_purpose,'') and req.needed_by is not distinct from _needed_by and saved_items=canonical_items and not _submit then return req; end if;
      raise exception using errcode='40001',message='Reload the draft before changing it';
    end if;
    if req.updated_at<>_expected_updated_at then raise exception using errcode='40001',message='This draft changed; reload it before saving'; end if;
    update public.material_requests set purpose=coalesce(_purpose,''),needed_by=_needed_by,updated_at=clock_timestamp(),status=case when _submit then 'pending_approval' else 'draft' end,submitted_at=case when _submit then clock_timestamp() else null end where id=req.id returning * into req;
    delete from public.material_request_items where request_id=req.id;
  else
    if _expected_updated_at is not null then raise exception using errcode='40001',message='This draft no longer exists; reload before saving'; end if;
    if _submit and pg_catalog.jsonb_array_length(_items)=0 then raise exception using errcode='22023',message='Add at least one material before submitting'; end if;
    insert into public.material_requests(organization_id,project_id,requested_by,status,idempotency_key,purpose,needed_by,submitted_at)
      values(project_row.organization_id,_project_id,actor_id,case when _submit then 'pending_approval' else 'draft' end,_idempotency_key,coalesce(_purpose,''),_needed_by,case when _submit then clock_timestamp() else null end) returning * into req;
  end if;
  if _submit and pg_catalog.jsonb_array_length(_items)=0 then raise exception using errcode='22023',message='Add at least one material before submitting'; end if;
  insert into public.material_request_items(request_id,material_id,requested_quantity,notes)
    select req.id,(value->>'material_id')::uuid,(value->>'requested_quantity')::numeric,coalesce(value->>'notes','')
      from pg_catalog.jsonb_array_elements(_items) as item_entries(value);
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(req.organization_id,req.project_id,actor_id,'material_request',req.id,case when _submit then 'submitted' else 'draft_saved' end,jsonb_build_object('item_count',pg_catalog.jsonb_array_length(_items),'status',req.status));
  return req;
end;
$$;

create or replace function public.record_inventory_receipt(_project_id uuid,_material_id uuid,_quantity numeric,_idempotency_key uuid,_reference text default '',_notes text default '')
returns public.inventory_balances language plpgsql security definer set search_path = '' as $$
declare project_row public.projects; actor_id uuid; balance public.inventory_balances; previous public.inventory_movements;
begin
  if auth.uid() is null or _quantity<=0 or _idempotency_key is null then raise exception using errcode='22023',message='A positive receipt quantity and retry key are required'; end if;
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project not found'; end if;
  select m.id into actor_id from public.organization_memberships m where m.organization_id=project_row.organization_id and m.user_id=auth.uid() and m.status='active' and m.role in ('super_admin','project_manager','storekeeper') limit 1;
  if actor_id is null or not public.can_access_project(_project_id) then raise exception using errcode='42501',message='Only an assigned storekeeper or project leader can record a receipt'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(project_row.organization_id::text||':'||actor_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.inventory_movements where organization_id=project_row.organization_id and actor_membership_id=actor_id and idempotency_key=_idempotency_key;
  if found then
    if previous.project_id<>_project_id or previous.material_id<>_material_id or previous.movement_type<>'receipt' or previous.quantity<>_quantity or previous.reference<>coalesce(_reference,'') or previous.notes<>coalesce(_notes,'') then
      raise exception using errcode='40001',message='This retry key was already used for a different inventory receipt';
    end if;
    select * into balance from public.inventory_balances where project_id=_project_id and material_id=_material_id;
    return balance;
  end if;
  insert into public.inventory_movements(organization_id,project_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes)
    values(project_row.organization_id,_project_id,_material_id,actor_id,'receipt',_quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''));
  select * into balance from public.inventory_balances where project_id=_project_id and material_id=_material_id;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor_id,'inventory_balance',_material_id,'receipt',jsonb_build_object('quantity',_quantity,'reference',coalesce(_reference,'')));
  return balance;
end;
$$;

create or replace function public.record_inventory_consumption(_project_id uuid,_material_id uuid,_quantity numeric,_idempotency_key uuid,_reference text default '',_notes text default '')
returns public.inventory_balances language plpgsql security definer set search_path = '' as $$
declare project_row public.projects; actor_id uuid; balance public.inventory_balances; previous public.inventory_movements;
begin
  if auth.uid() is null or _quantity<=0 or _idempotency_key is null then raise exception using errcode='22023',message='A positive consumption quantity and retry key are required'; end if;
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project not found'; end if;
  select m.id into actor_id from public.organization_memberships m where m.organization_id=project_row.organization_id and m.user_id=auth.uid() and m.status='active' and m.role in ('super_admin','project_manager','site_manager','site_engineer','storekeeper') limit 1;
  if actor_id is null or not public.can_read_operational_project(_project_id) then raise exception using errcode='42501',message='Only assigned site staff can record material consumption'; end if;
  if not exists(select 1 from public.material_catalog c where c.id=_material_id and c.organization_id=project_row.organization_id and c.active) then raise exception using errcode='22023',message='The material is unavailable for this project'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(project_row.organization_id::text||':'||actor_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.inventory_movements where organization_id=project_row.organization_id and actor_membership_id=actor_id and idempotency_key=_idempotency_key;
  if found then
    if previous.project_id<>_project_id or previous.material_id<>_material_id or previous.movement_type<>'consumption' or previous.quantity<>_quantity or previous.reference<>coalesce(_reference,'') or previous.notes<>coalesce(_notes,'') then
      raise exception using errcode='40001',message='This retry key was already used for a different consumption entry';
    end if;
    select * into balance from public.inventory_balances where project_id=_project_id and material_id=_material_id;
    return balance;
  end if;
  insert into public.inventory_movements(organization_id,project_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes)
    values(project_row.organization_id,_project_id,_material_id,actor_id,'consumption',_quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''));
  select * into balance from public.inventory_balances where project_id=_project_id and material_id=_material_id;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor_id,'inventory_balance',_material_id,'consumption',jsonb_build_object('quantity',_quantity,'reference',coalesce(_reference,'')));
  return balance;
end;
$$;

create or replace function public.decide_material_request_item(_request_id uuid, _item_id uuid, _decision text, _quantity numeric, _idempotency_key uuid, _comments text default '')
returns public.material_requests language plpgsql security definer set search_path = '' as $$
declare req public.material_requests; item public.material_request_items; actor_id uuid; previous public.material_request_decisions;
begin
  if auth.uid() is null or _decision not in ('approve','reject') or _quantity <= 0 or _idempotency_key is null then
    raise exception using errcode = '22023', message = 'A valid online approval decision is required';
  end if;
  select * into req from public.material_requests where id = _request_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Material request not found'; end if;
  select m.id into actor_id from public.organization_memberships m
    where m.organization_id = req.organization_id and m.user_id = auth.uid() and m.status = 'active'
      and m.role in ('super_admin','project_manager') limit 1;
  if actor_id is null then raise exception using errcode = '42501', message = 'Only authorized project leadership can approve material requests'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.material_request_decisions where actor_membership_id=actor_id and idempotency_key=_idempotency_key;
  if found then
    if previous.request_id<>req.id or previous.request_item_id<>_item_id or previous.decision<>_decision or previous.quantity<>_quantity or previous.comments<>coalesce(_comments,'') then
      raise exception using errcode='40001',message='This retry key was already used for a different approval decision';
    end if;
    return req;
  end if;
  if req.status not in ('pending_approval','partially_approved','partially_fulfilled') then
    raise exception using errcode = '55000', message = 'This request is not awaiting approval';
  end if;
  select * into item from public.material_request_items where id = _item_id and request_id = req.id for update;
  if not found or _quantity > item.requested_quantity - item.approved_quantity - item.rejected_quantity then
    raise exception using errcode = '22023', message = 'The decision quantity exceeds the remaining requested quantity';
  end if;
  if _quantity = 0 then raise exception using errcode = '22023', message = 'Record a positive approved or rejected quantity'; end if;
  if _decision = 'approve' then
    update public.material_request_items set approved_quantity = approved_quantity + _quantity where id = item.id;
  else
    update public.material_request_items set rejected_quantity = rejected_quantity + _quantity where id = item.id;
  end if;
  insert into public.material_request_decisions(request_id, request_item_id, actor_membership_id, idempotency_key, decision, quantity, comments)
    values (req.id, item.id, actor_id, _idempotency_key, _decision, _quantity, coalesce(_comments,''));
  update public.material_requests r set status = case
    when not exists(select 1 from public.material_request_items i where i.request_id = req.id and
      (i.approved_quantity + i.rejected_quantity < i.requested_quantity or i.fulfilled_quantity < i.approved_quantity))
      and exists(select 1 from public.material_request_items i where i.request_id = req.id and i.fulfilled_quantity > 0) then 'fulfilled'
    when exists(select 1 from public.material_request_items i where i.request_id = req.id and i.fulfilled_quantity > 0) then 'partially_fulfilled'
    when not exists(select 1 from public.material_request_items i where i.request_id = req.id and i.approved_quantity + i.rejected_quantity < i.requested_quantity)
      and not exists(select 1 from public.material_request_items i where i.request_id = req.id and i.approved_quantity > 0) then 'rejected'
    when not exists(select 1 from public.material_request_items i where i.request_id = req.id and i.approved_quantity + i.rejected_quantity < i.requested_quantity)
      and not exists(select 1 from public.material_request_items i where i.request_id = req.id and i.rejected_quantity > 0) then 'approved'
    else 'partially_approved' end,
    fulfilled_at = case when not exists(select 1 from public.material_request_items i where i.request_id = req.id and
      (i.approved_quantity + i.rejected_quantity < i.requested_quantity or i.fulfilled_quantity < i.approved_quantity))
      and exists(select 1 from public.material_request_items i where i.request_id = req.id and i.fulfilled_quantity > 0)
      then coalesce(r.fulfilled_at, clock_timestamp()) else null end,
    decided_at = clock_timestamp(), updated_at = clock_timestamp()
    where r.id = req.id returning * into req;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(req.organization_id,req.project_id,actor_id,'material_request',req.id,'item_decision',jsonb_build_object('item_id',item.id,'decision',_decision,'quantity',_quantity,'status',req.status));
  return req;
end;
$$;

create or replace function public.fulfill_material_request_item(_request_id uuid, _item_id uuid, _quantity numeric, _idempotency_key uuid, _reference text default '', _notes text default '')
returns public.material_requests language plpgsql security definer set search_path = '' as $$
declare req public.material_requests; item public.material_request_items; actor_id uuid; previous public.inventory_movements;
begin
  if auth.uid() is null or _quantity <= 0 or _idempotency_key is null then raise exception using errcode = '22023', message = 'A positive fulfillment quantity and retry key are required'; end if;
  select * into req from public.material_requests where id = _request_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Material request not found'; end if;
  select m.id into actor_id from public.organization_memberships m
    where m.organization_id = req.organization_id and m.user_id = auth.uid() and m.status = 'active'
      and m.role in ('super_admin','project_manager','storekeeper') limit 1;
  if actor_id is null or not public.can_read_operational_project(req.project_id) then raise exception using errcode = '42501', message = 'Only an assigned storekeeper or project leader can fulfill material requests'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(req.organization_id::text||':'||actor_id::text||':'||_idempotency_key::text,0));
  select * into previous from public.inventory_movements where organization_id=req.organization_id and actor_membership_id=actor_id and idempotency_key=_idempotency_key;
  if found then
    if previous.project_id<>req.project_id or previous.material_request_item_id is distinct from _item_id or previous.movement_type<>'request_fulfillment' or previous.quantity<>_quantity or previous.reference<>coalesce(_reference,'') or previous.notes<>coalesce(_notes,'') then
      raise exception using errcode='40001',message='This retry key was already used for a different fulfillment';
    end if;
    return req;
  end if;
  if req.status not in ('approved','partially_approved','partially_fulfilled') then raise exception using errcode = '55000', message = 'This request is not ready for fulfillment'; end if;
  select * into item from public.material_request_items where id = _item_id and request_id = req.id for update;
  if not found or _quantity > item.approved_quantity - item.fulfilled_quantity then raise exception using errcode = '22023', message = 'The fulfillment exceeds the approved remaining quantity'; end if;
  insert into public.inventory_movements(organization_id,project_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes,material_request_item_id)
    values(req.organization_id,req.project_id,item.material_id,actor_id,'request_fulfillment',_quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''),item.id);
  update public.material_request_items set fulfilled_quantity = fulfilled_quantity + _quantity where id = item.id;
  update public.material_requests r set status = case
    when not exists(select 1 from public.material_request_items i where i.request_id = req.id and (i.fulfilled_quantity < i.approved_quantity or i.approved_quantity + i.rejected_quantity < i.requested_quantity)) then 'fulfilled'
    when exists(select 1 from public.material_request_items i where i.request_id = req.id and i.fulfilled_quantity > 0) then 'partially_fulfilled'
    else r.status end, fulfilled_at = case when not exists(select 1 from public.material_request_items i where i.request_id = req.id and (i.fulfilled_quantity < i.approved_quantity or i.approved_quantity + i.rejected_quantity < i.requested_quantity)) then clock_timestamp() else null end,
    updated_at = clock_timestamp() where r.id = req.id returning * into req;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(req.organization_id,req.project_id,actor_id,'material_request',req.id,'item_fulfilled',jsonb_build_object('item_id',item.id,'quantity',_quantity,'status',req.status));
  return req;
end;
$$;

alter table public.material_catalog enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.material_requests enable row level security;
alter table public.material_request_items enable row level security;
alter table public.material_request_decisions enable row level security;

create policy material_catalog_read on public.material_catalog for select to authenticated using (public.has_org_role(organization_id,array['super_admin','project_manager','site_manager','site_engineer','storekeeper','quantity_surveyor']));
create policy material_catalog_manage on public.material_catalog for all to authenticated using (public.has_org_role(organization_id,array['super_admin','project_manager','storekeeper'])) with check (public.has_org_role(organization_id,array['super_admin','project_manager','storekeeper']));
create policy inventory_balances_read on public.inventory_balances for select to authenticated using (public.can_read_operational_project(project_id));
create policy inventory_movements_read on public.inventory_movements for select to authenticated using (public.can_read_operational_project(project_id));
create policy material_requests_read on public.material_requests for select to authenticated using (public.can_read_operational_project(project_id));
create policy material_request_items_read on public.material_request_items for select to authenticated using (exists(select 1 from public.material_requests r where r.id=request_id and public.can_read_operational_project(r.project_id)));
create policy material_request_decisions_read on public.material_request_decisions for select to authenticated using (exists(select 1 from public.material_requests r where r.id=request_id and public.can_read_operational_project(r.project_id)));

revoke all on public.inventory_balances, public.inventory_movements, public.material_request_decisions from anon, authenticated;
grant select on public.inventory_balances, public.inventory_movements, public.material_request_decisions to authenticated;
grant select, insert, update, delete on public.material_catalog to authenticated;
grant select, insert, update on public.material_requests to authenticated;
grant select, insert, update on public.material_request_items to authenticated;
revoke execute on function public.prevent_inventory_history_mutation(), public.apply_inventory_movement(), public.guard_material_catalog_write() from public, anon, authenticated, service_role;
revoke execute on function public.can_read_operational_project(uuid) from public, anon;
grant execute on function public.can_read_operational_project(uuid) to authenticated;
revoke execute on function public.decide_material_request_item(uuid,uuid,text,numeric,uuid,text), public.fulfill_material_request_item(uuid,uuid,numeric,uuid,text,text) from public, anon;
revoke execute on function public.save_material_request(uuid,uuid,text,date,jsonb,boolean,timestamptz), public.record_inventory_receipt(uuid,uuid,numeric,uuid,text,text), public.record_inventory_consumption(uuid,uuid,numeric,uuid,text,text) from public, anon;
grant execute on function public.save_material_request(uuid,uuid,text,date,jsonb,boolean,timestamptz), public.record_inventory_receipt(uuid,uuid,numeric,uuid,text,text), public.record_inventory_consumption(uuid,uuid,numeric,uuid,text,text),
  public.decide_material_request_item(uuid,uuid,text,numeric,uuid,text), public.fulfill_material_request_item(uuid,uuid,numeric,uuid,text,text) to authenticated;
