-- A fulfilled request is stock issued from a store, not proof of consumption.
-- The original fulfillment movement remains the stock debit and this issue record
-- tracks stock held with a recipient until it is consumed or returned.
create table public.material_issues (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  project_id uuid not null, store_id uuid not null, material_id uuid not null,
  request_item_id uuid not null references public.material_request_items(id) on delete restrict,
  movement_id uuid not null unique references public.inventory_movements(id) on delete restrict,
  issued_by uuid not null, recipient_membership_id uuid,
  activity text not null default '' check(length(activity)<=300),
  quantity numeric(14,3) not null check(quantity>0),
  consumed_quantity numeric(14,3) not null default 0 check(consumed_quantity>=0),
  returned_quantity numeric(14,3) not null default 0 check(returned_quantity>=0),
  created_at timestamptz not null default now(),
  check(consumed_quantity+returned_quantity<=quantity),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(material_id,organization_id) references public.material_catalog(id,organization_id) on delete restrict,
  foreign key(issued_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(recipient_membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index material_issues_project_recent on public.material_issues(project_id,created_at desc);
create table public.material_issue_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  issue_id uuid not null references public.material_issues(id) on delete restrict,
  actor_membership_id uuid not null, event_kind text not null check(event_kind in ('consumed','returned')),
  quantity numeric(14,3) not null check(quantity>0), idempotency_key uuid not null,
  reference text not null default '', notes text not null default '', created_at timestamptz not null default now(),
  unique(organization_id,actor_membership_id,idempotency_key),
  foreign key(actor_membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create index material_issue_events_issue on public.material_issue_events(issue_id,created_at);
create trigger material_issue_events_immutable before update or delete on public.material_issue_events
  for each row execute function public.prevent_inventory_history_mutation();

alter table public.inventory_movements drop constraint inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check
  check(movement_type in ('receipt','consumption','adjustment_in','adjustment_out','request_fulfillment','transfer_dispatch','transfer_receipt','issue_return'));

create or replace function public.apply_inventory_movement()
returns trigger language plpgsql security definer set search_path=''
as $$
declare current_balance numeric(14,3);delta numeric(14,3);
begin
  delta:=case when new.movement_type in ('receipt','adjustment_in','transfer_receipt','issue_return') then new.quantity else -new.quantity end;
  insert into public.inventory_balances(project_id,material_id,organization_id,quantity)
    values(new.project_id,new.material_id,new.organization_id,0) on conflict(project_id,material_id) do nothing;
  select quantity into current_balance from public.inventory_balances
    where project_id=new.project_id and material_id=new.material_id for update;
  if current_balance+delta<0 then raise exception using errcode='23514',message='Insufficient authoritative stock for this movement'; end if;
  update public.inventory_balances set quantity=current_balance+delta,updated_at=clock_timestamp()
    where project_id=new.project_id and material_id=new.material_id;
  return new;
end;$$;
create or replace function public.apply_project_store_movement()
returns trigger language plpgsql security definer set search_path=''
as $$
declare target_store public.inventory_stores;delta numeric;
begin
  if new.store_id is null then
    select * into target_store from public.inventory_stores where project_id=new.project_id and is_default;
  else
    select * into target_store from public.inventory_stores where id=new.store_id and project_id=new.project_id
      and organization_id=new.organization_id and store_kind='project';
  end if;
  if not found then raise exception using errcode='23514',message='Project store unavailable for movement'; end if;
  delta:=case when new.movement_type in ('receipt','adjustment_in','transfer_receipt','issue_return') then new.quantity else -new.quantity end;
  perform public.change_store_balance(target_store.id,new.material_id,new.organization_id,delta);
  return new;
end;$$;

create or replace function public.track_material_issue()
returns trigger language plpgsql security definer set search_path=''
as $$
declare target_store uuid;
begin
  if new.movement_type<>'request_fulfillment' then return new; end if;
  target_store:=new.store_id;
  if target_store is null then
    select s.id into target_store from public.inventory_stores s where s.project_id=new.project_id and s.is_default;
  end if;
  insert into public.material_issues(organization_id,project_id,store_id,material_id,request_item_id,movement_id,issued_by,quantity)
    values(new.organization_id,new.project_id,target_store,new.material_id,new.material_request_item_id,new.id,new.actor_membership_id,new.quantity);
  return new;
end;$$;
create trigger inventory_fulfillment_tracks_issue after insert on public.inventory_movements
  for each row execute function public.track_material_issue();

-- The new entry point assigns a real recipient in the same transaction as the
-- existing approval/fulfillment checks and stock debit. Revoke the legacy RPC.
create or replace function public.issue_material_request_item(_request_id uuid,_item_id uuid,_store_id uuid,
  _recipient_membership_id uuid,_activity text,_quantity numeric,_idempotency_key uuid,
  _reference text default '',_notes text default '')
returns public.material_issues language plpgsql security definer set search_path=''
as $$
declare req public.material_requests; item public.material_request_items; store_row public.inventory_stores;
  recipient public.organization_memberships; actor public.organization_memberships;
  issue public.material_issues; movement public.inventory_movements;
begin
  select * into req from public.material_requests where id=_request_id for update;
  if not found then raise exception using errcode='P0002',message='Material request unavailable'; end if;
  select * into store_row from public.inventory_stores where id=_store_id and project_id=req.project_id and organization_id=req.organization_id;
  if not found then raise exception using errcode='22023',message='Choose a store on this project'; end if;
  if not public.can_operate_inventory_store(_store_id) then raise exception using errcode='42501',message='Store issue access denied'; end if;
  select * into recipient from public.organization_memberships where id=_recipient_membership_id and organization_id=req.organization_id
    and status='active' and role in ('site_engineer','site_manager');
  if not found or not exists(select 1 from public.project_members pm where pm.project_id=req.project_id
    and pm.membership_id=_recipient_membership_id and pm.access_kind='employee') then
    raise exception using errcode='22023',message='Choose an assigned site engineer or manager as recipient';
  end if;
  if length(trim(coalesce(_activity,''))) not between 2 and 300 then raise exception using errcode='22023',message='Describe the work activity'; end if;
  if _idempotency_key is null or _quantity is null or _quantity<=0 or _quantity>999999999 then
    raise exception using errcode='22023',message='Enter a positive issue quantity and retry key'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=req.organization_id and status='active';
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(req.organization_id::text||':'||actor.id::text||':'||_idempotency_key::text,0));
  select * into movement from public.inventory_movements where organization_id=req.organization_id
    and actor_membership_id=actor.id and idempotency_key=_idempotency_key;
  if found then
    if movement.project_id<>req.project_id or movement.store_id is distinct from _store_id
      or movement.material_request_item_id is distinct from _item_id or movement.movement_type<>'request_fulfillment'
      or movement.quantity<>_quantity or movement.reference<>coalesce(_reference,'') or movement.notes<>coalesce(_notes,'') then
      raise exception using errcode='40001',message='Issue key already used with different details'; end if;
    select * into issue from public.material_issues where movement_id=movement.id;
    if issue.recipient_membership_id<>_recipient_membership_id or issue.activity<>trim(_activity) then
      raise exception using errcode='40001',message='Issue key already used with different recipient or activity'; end if;
    return issue;
  end if;
  if req.status not in ('approved','partially_approved','partially_fulfilled') then
    raise exception using errcode='55000',message='This request is not ready for issue'; end if;
  select * into item from public.material_request_items where id=_item_id and request_id=req.id for update;
  if not found or _quantity>item.approved_quantity-item.fulfilled_quantity then
    raise exception using errcode='22023',message='Issue exceeds the approved remaining quantity'; end if;
  insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,movement_type,
    quantity,idempotency_key,reference,notes,material_request_item_id)
    values(req.organization_id,req.project_id,_store_id,item.material_id,actor.id,'request_fulfillment',
      _quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''),item.id) returning * into movement;
  select * into issue from public.material_issues where movement_id=movement.id;
  update public.material_issues set recipient_membership_id=_recipient_membership_id,activity=trim(_activity)
    where id=issue.id returning * into issue;
  update public.material_request_items set fulfilled_quantity=fulfilled_quantity+_quantity where id=item.id;
  update public.material_requests r set status=case
    when not exists(select 1 from public.material_request_items i where i.request_id=req.id
      and (i.fulfilled_quantity<i.approved_quantity or i.approved_quantity+i.rejected_quantity<i.requested_quantity)) then 'fulfilled'
    else 'partially_fulfilled' end,
    fulfilled_at=case when not exists(select 1 from public.material_request_items i where i.request_id=req.id
      and (i.fulfilled_quantity<i.approved_quantity or i.approved_quantity+i.rejected_quantity<i.requested_quantity))
      then clock_timestamp() else null end,updated_at=clock_timestamp() where r.id=req.id;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(req.organization_id,req.project_id,actor.id,'material_issue',issue.id,'issued',
      jsonb_build_object('quantity',_quantity,'store_id',_store_id,'recipient_membership_id',_recipient_membership_id,'activity',trim(_activity)));
  return issue;
end;$$;

create or replace function public.record_material_issue_event(_issue_id uuid,_event_kind text,_quantity numeric,
  _idempotency_key uuid,_reference text default '',_notes text default '')
returns public.material_issues language plpgsql security definer set search_path=''
as $$
declare issue public.material_issues; actor public.organization_memberships; previous public.material_issue_events;
begin
  select * into issue from public.material_issues where id=_issue_id for update;
  if not found then raise exception using errcode='P0002',message='Material issue unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=issue.organization_id and status='active';
  if not found or _idempotency_key is null or _event_kind not in ('consumed','returned') or _quantity is null
    or _quantity<=0 or _quantity>999999999 then raise exception using errcode='22023',message='Invalid material issue action'; end if;
  if _event_kind='consumed' then
    if actor.role not in ('site_engineer','site_manager','super_admin','project_manager')
      or (actor.id<>issue.recipient_membership_id and actor.role not in ('super_admin','project_manager'))
      then raise exception using errcode='42501',message='Only the recipient or project leadership may record use'; end if;
  elsif not public.can_operate_inventory_store(issue.store_id) then
    raise exception using errcode='42501',message='Only the storekeeper or project leadership may receive unused stock';
  end if;
  select * into previous from public.material_issue_events where organization_id=issue.organization_id
    and actor_membership_id=actor.id and idempotency_key=_idempotency_key;
  if found then
    if previous.issue_id<>_issue_id or previous.event_kind<>_event_kind or previous.quantity<>_quantity
      or previous.reference<>coalesce(_reference,'') or previous.notes<>coalesce(_notes,'') then
      raise exception using errcode='40001',message='Issue action key already used with different details'; end if;
    return issue;
  end if;
  if _quantity>issue.quantity-issue.consumed_quantity-issue.returned_quantity then
    raise exception using errcode='23514',message='Issue action exceeds stock still held on site'; end if;
  if _event_kind='returned' then
    insert into public.inventory_movements(organization_id,project_id,store_id,material_id,actor_membership_id,movement_type,
      quantity,idempotency_key,reference,notes)
      values(issue.organization_id,issue.project_id,issue.store_id,issue.material_id,actor.id,'issue_return',
        _quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''));
    update public.material_issues set returned_quantity=returned_quantity+_quantity where id=issue.id returning * into issue;
  else
    update public.material_issues set consumed_quantity=consumed_quantity+_quantity where id=issue.id returning * into issue;
  end if;
  insert into public.material_issue_events(organization_id,issue_id,actor_membership_id,event_kind,quantity,idempotency_key,reference,notes)
    values(issue.organization_id,issue.id,actor.id,_event_kind,_quantity,_idempotency_key,coalesce(_reference,''),coalesce(_notes,''));
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(issue.organization_id,issue.project_id,actor.id,'material_issue',issue.id,_event_kind,
      jsonb_build_object('quantity',_quantity,'reference',coalesce(_reference,'')));
  return issue;
end;$$;

alter table public.material_issues enable row level security;
alter table public.material_issue_events enable row level security;
create policy material_issues_read on public.material_issues for select to authenticated using(public.can_read_operational_project(project_id));
create policy material_issue_events_read on public.material_issue_events for select to authenticated using(
  exists(select 1 from public.material_issues i where i.id=issue_id and public.can_read_operational_project(i.project_id)));
grant select on public.material_issues,public.material_issue_events to authenticated;
revoke execute on function public.fulfill_material_request_item(uuid,uuid,numeric,uuid,text,text) from authenticated;
revoke all on function public.issue_material_request_item(uuid,uuid,uuid,uuid,text,numeric,uuid,text,text),
  public.record_material_issue_event(uuid,text,numeric,uuid,text,text) from public,anon,authenticated;
grant execute on function public.issue_material_request_item(uuid,uuid,uuid,uuid,text,numeric,uuid,text,text),
  public.record_material_issue_event(uuid,text,numeric,uuid,text,text) to authenticated;
