create or replace function public.can_operate_inventory_store(_store_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from public.inventory_stores s
    join public.organization_memberships m on m.organization_id=s.organization_id
    where s.id=_store_id and m.user_id=auth.uid() and m.status='active'
      and (m.role in ('super_admin','project_manager')
        or (m.role='storekeeper' and (s.project_id is null or exists(select 1 from public.project_members pm
          where pm.project_id=s.project_id and pm.membership_id=m.id and pm.access_kind='employee')))));
$$;

create or replace function public.create_inventory_store(_project_id uuid,_name text)
returns public.inventory_stores language plpgsql security definer set search_path=''
as $$
declare actor public.organization_memberships; project_row public.projects; created public.inventory_stores;
begin
  if length(trim(coalesce(_name,''))) not between 2 and 120 then raise exception using errcode='22023',message='Store name must be 2–120 characters'; end if;
  if _project_id is not null then
    select * into project_row from public.projects where id=_project_id and archived_at is null;
    if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
    select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=project_row.organization_id
      and status='active' and role in ('super_admin','project_manager');
  else
    select * into actor from public.organization_memberships where user_id=auth.uid() and status='active'
      and role in ('super_admin','project_manager') order by created_at limit 1;
  end if;
  if not found then raise exception using errcode='42501',message='Only project leadership can create stores'; end if;
  insert into public.inventory_stores(organization_id,project_id,name,store_kind,created_by)
    values(actor.organization_id,_project_id,trim(_name),case when _project_id is null then 'central' else 'project' end,actor.id)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,_project_id,actor.id,'inventory_store',created.id,'created',to_jsonb(created));
  return created;
end;$$;

create or replace function public.record_store_receipt(_store_id uuid,_material_id uuid,_quantity numeric,
  _idempotency_key uuid,_reference text default '',_notes text default '')
returns public.inventory_store_balances language plpgsql security definer set search_path=''
as $$
declare store_row public.inventory_stores; actor public.organization_memberships; previous public.inventory_movements;
  balance public.inventory_store_balances;
begin
  select * into store_row from public.inventory_stores where id=_store_id;
  if not found then raise exception using errcode='P0002',message='Store unavailable'; end if;
  if not public.can_operate_inventory_store(_store_id) then raise exception using errcode='42501',message='Store receipt access denied'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=store_row.organization_id and status='active';
  if _idempotency_key is null or _quantity is null or _quantity<=0 or _quantity>999999999
    or not exists(select 1 from public.material_catalog c where c.id=_material_id and c.organization_id=store_row.organization_id and c.active)
    then raise exception using errcode='22023',message='Invalid store receipt'; end if;
  if store_row.project_id is not null then
    select * into previous from public.inventory_movements where organization_id=store_row.organization_id
      and actor_membership_id=actor.id and idempotency_key=_idempotency_key;
    if found then
      if previous.store_id is distinct from _store_id or previous.material_id<>_material_id or previous.movement_type<>'receipt'
        or previous.quantity<>_quantity or previous.reference<>coalesce(_reference,'') or previous.notes<>coalesce(_notes,'')
        then raise exception using errcode='40001',message='Receipt key already used with different details'; end if;
      select * into balance from public.inventory_store_balances where store_id=_store_id and material_id=_material_id;return balance;
    end if;
    insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes)
      values(store_row.organization_id,store_row.project_id,_store_id,_material_id,actor.id,'receipt',_quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''));
  else
    perform pg_advisory_xact_lock(hashtextextended(store_row.organization_id::text||':'||actor.id::text||':'||_idempotency_key::text,0));
    if exists(select 1 from public.inventory_store_events e where e.id=_idempotency_key) then
      if not exists(select 1 from public.inventory_store_events e where e.id=_idempotency_key
        and e.store_id=_store_id and e.material_id=_material_id and e.actor_membership_id=actor.id
        and e.event_kind='central_receipt' and e.reference=coalesce(_reference,'')
        and e.notes=coalesce(_notes,'') and e.quantity=_quantity) then
        raise exception using errcode='40001',message='Receipt key already used with different details';
      end if;
      select * into balance from public.inventory_store_balances where store_id=_store_id and material_id=_material_id;return balance;
    end if;
    perform public.change_store_balance(_store_id,_material_id,store_row.organization_id,_quantity);
    insert into public.inventory_store_events(id,organization_id,store_id,material_id,actor_membership_id,event_kind,quantity,reference,notes)
      values(_idempotency_key,store_row.organization_id,_store_id,_material_id,actor.id,'central_receipt',_quantity,coalesce(_reference,''),coalesce(_notes,''));
  end if;
  select * into balance from public.inventory_store_balances where store_id=_store_id and material_id=_material_id;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(store_row.organization_id,store_row.project_id,actor.id,'inventory_store_receipt',balance.store_id,'recorded',
      jsonb_build_object('material_id',_material_id,'quantity',_quantity,'reference',coalesce(_reference,'')));
  return balance;
end;$$;

create or replace function public.create_stock_transfer(_source_store_id uuid,_destination_store_id uuid,
  _material_id uuid,_quantity numeric,_reference text,_notes text,_idempotency_key uuid)
returns public.stock_transfers language plpgsql security definer set search_path=''
as $$
declare source_store public.inventory_stores; destination_store public.inventory_stores;
  actor public.organization_memberships; previous public.stock_transfers; created public.stock_transfers;
begin
  select * into source_store from public.inventory_stores where id=_source_store_id;
  select * into destination_store from public.inventory_stores where id=_destination_store_id;
  if source_store.id is null or destination_store.id is null or source_store.organization_id<>destination_store.organization_id
    or _source_store_id=_destination_store_id then raise exception using errcode='22023',message='Choose two stores in the same organization'; end if;
  if not public.can_operate_inventory_store(_source_store_id) then raise exception using errcode='42501',message='Transfer source access denied'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=source_store.organization_id and status='active';
  if _idempotency_key is null or _quantity is null or _quantity<=0 or _quantity>999999999
    or not exists(select 1 from public.material_catalog c where c.id=_material_id and c.organization_id=source_store.organization_id and c.active)
    then raise exception using errcode='22023',message='Invalid transfer'; end if;
  select * into previous from public.stock_transfers where organization_id=source_store.organization_id and idempotency_key=_idempotency_key;
  if found then
    if previous.source_store_id=_source_store_id and previous.destination_store_id=_destination_store_id
      and previous.material_id=_material_id and previous.quantity=_quantity and previous.reference=coalesce(_reference,'')
      and previous.notes=coalesce(_notes,'') then return previous; end if;
    raise exception using errcode='40001',message='Transfer key already used with different details';
  end if;
  insert into public.stock_transfers(organization_id,source_store_id,destination_store_id,material_id,quantity,reference,notes,idempotency_key,created_by)
    values(source_store.organization_id,_source_store_id,_destination_store_id,_material_id,_quantity,coalesce(_reference,''),coalesce(_notes,''),_idempotency_key,actor.id)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,source_store.project_id,actor.id,'stock_transfer',created.id,'created',to_jsonb(created));
  return created;
end;$$;

create or replace function public.dispatch_stock_transfer(_transfer_id uuid)
returns public.stock_transfers language plpgsql security definer set search_path=''
as $$
declare transfer_row public.stock_transfers; source_store public.inventory_stores; actor public.organization_memberships;
begin
  select * into transfer_row from public.stock_transfers where id=_transfer_id for update;
  if not found then raise exception using errcode='P0002',message='Transfer unavailable'; end if;
  if not public.can_operate_inventory_store(transfer_row.source_store_id) then raise exception using errcode='42501',message='Transfer dispatch access denied'; end if;
  if transfer_row.status in ('in_transit','received') then return transfer_row; end if;
  if transfer_row.status<>'pending_dispatch' then raise exception using errcode='55000',message='Transfer cannot be dispatched'; end if;
  select * into source_store from public.inventory_stores where id=transfer_row.source_store_id;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=transfer_row.organization_id and status='active';
  if source_store.project_id is null then
    perform public.change_store_balance(source_store.id,transfer_row.material_id,transfer_row.organization_id,-transfer_row.quantity);
  else
    insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes)
      values(transfer_row.organization_id,source_store.project_id,source_store.id,transfer_row.material_id,actor.id,'transfer_dispatch',transfer_row.quantity,gen_random_uuid(),transfer_row.reference,transfer_row.notes);
  end if;
  insert into public.inventory_store_events(organization_id,store_id,material_id,actor_membership_id,event_kind,quantity,transfer_id,reference)
    values(transfer_row.organization_id,source_store.id,transfer_row.material_id,actor.id,'transfer_dispatch',transfer_row.quantity,transfer_row.id,transfer_row.reference);
  update public.stock_transfers set status='in_transit',dispatched_by=actor.id,dispatched_at=now() where id=transfer_row.id returning * into transfer_row;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(transfer_row.organization_id,source_store.project_id,actor.id,'stock_transfer',transfer_row.id,'dispatched',to_jsonb(transfer_row));
  return transfer_row;
end;$$;

create or replace function public.receive_stock_transfer(_transfer_id uuid)
returns public.stock_transfers language plpgsql security definer set search_path=''
as $$
declare transfer_row public.stock_transfers; destination_store public.inventory_stores; actor public.organization_memberships;
begin
  select * into transfer_row from public.stock_transfers where id=_transfer_id for update;
  if not found then raise exception using errcode='P0002',message='Transfer unavailable'; end if;
  if not public.can_operate_inventory_store(transfer_row.destination_store_id) then raise exception using errcode='42501',message='Transfer receipt access denied'; end if;
  if transfer_row.status='received' then return transfer_row; end if;
  if transfer_row.status<>'in_transit' then raise exception using errcode='55000',message='Transfer must be dispatched before receipt'; end if;
  select * into destination_store from public.inventory_stores where id=transfer_row.destination_store_id;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=transfer_row.organization_id and status='active';
  if destination_store.project_id is null then
    perform public.change_store_balance(destination_store.id,transfer_row.material_id,transfer_row.organization_id,transfer_row.quantity);
  else
    insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,movement_type,quantity,idempotency_key,reference,notes)
      values(transfer_row.organization_id,destination_store.project_id,destination_store.id,transfer_row.material_id,actor.id,'transfer_receipt',transfer_row.quantity,gen_random_uuid(),transfer_row.reference,transfer_row.notes);
  end if;
  insert into public.inventory_store_events(organization_id,store_id,material_id,actor_membership_id,event_kind,quantity,transfer_id,reference)
    values(transfer_row.organization_id,destination_store.id,transfer_row.material_id,actor.id,'transfer_receipt',transfer_row.quantity,transfer_row.id,transfer_row.reference);
  update public.stock_transfers set status='received',received_by=actor.id,received_at=now() where id=transfer_row.id returning * into transfer_row;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(transfer_row.organization_id,destination_store.project_id,actor.id,'stock_transfer',transfer_row.id,'received',to_jsonb(transfer_row));
  return transfer_row;
end;$$;

revoke all on function public.can_operate_inventory_store(uuid),public.create_inventory_store(uuid,text),
  public.record_store_receipt(uuid,uuid,numeric,uuid,text,text),
  public.create_stock_transfer(uuid,uuid,uuid,numeric,text,text,uuid),
  public.dispatch_stock_transfer(uuid),public.receive_stock_transfer(uuid) from public,anon,authenticated;
grant execute on function public.can_operate_inventory_store(uuid),public.create_inventory_store(uuid,text),
  public.record_store_receipt(uuid,uuid,numeric,uuid,text,text),
  public.create_stock_transfer(uuid,uuid,uuid,numeric,text,text,uuid),
  public.dispatch_stock_transfer(uuid),public.receive_stock_transfer(uuid) to authenticated;
