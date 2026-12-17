-- Project balances remain the aggregate authority for project stores. Each project
-- gets a default store; central stores have their own balances and never appear as projects.
create table public.inventory_stores (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid, name text not null check(length(trim(name)) between 2 and 120),
  store_kind text not null check(store_kind in ('central','project')),
  is_default boolean not null default false,
  created_by uuid not null, created_at timestamptz not null default now(),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  check((store_kind='central' and project_id is null and not is_default) or (store_kind='project' and project_id is not null)),
  unique(id,organization_id)
);
create unique index inventory_stores_one_default on public.inventory_stores(project_id) where is_default;
create index inventory_stores_project on public.inventory_stores(project_id);
create table public.inventory_store_balances (
  store_id uuid not null, organization_id uuid not null, material_id uuid not null,
  quantity numeric(14,3) not null default 0 check(quantity>=0),updated_at timestamptz not null default now(),
  primary key(store_id,material_id),
  foreign key(store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(material_id,organization_id) references public.material_catalog(id,organization_id) on delete restrict
);
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete restrict,
  source_store_id uuid not null,destination_store_id uuid not null,material_id uuid not null,
  quantity numeric(14,3) not null check(quantity>0),
  status text not null default 'pending_dispatch' check(status in ('pending_dispatch','in_transit','received','cancelled')),
  reference text not null default '',notes text not null default '',idempotency_key uuid not null,
  created_by uuid not null,dispatched_by uuid,received_by uuid,
  created_at timestamptz not null default now(),dispatched_at timestamptz,received_at timestamptz,
  foreign key(source_store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(destination_store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(material_id,organization_id) references public.material_catalog(id,organization_id) on delete restrict,
  foreign key(created_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(dispatched_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  foreign key(received_by,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  unique(organization_id,idempotency_key),check(source_store_id<>destination_store_id)
);
create index stock_transfers_org_recent on public.stock_transfers(organization_id,created_at desc);
create table public.inventory_store_events (
  id uuid primary key default gen_random_uuid(),organization_id uuid not null,store_id uuid not null,
  material_id uuid not null,actor_membership_id uuid not null,
  event_kind text not null check(event_kind in ('central_receipt','transfer_dispatch','transfer_receipt')),
  quantity numeric(14,3) not null check(quantity>0),transfer_id uuid references public.stock_transfers(id) on delete restrict,
  reference text not null default '',notes text not null default '',created_at timestamptz not null default now(),
  foreign key(store_id,organization_id) references public.inventory_stores(id,organization_id) on delete restrict,
  foreign key(material_id,organization_id) references public.material_catalog(id,organization_id) on delete restrict,
  foreign key(actor_membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict
);
create trigger inventory_store_events_immutable before update or delete on public.inventory_store_events
  for each row execute function public.prevent_inventory_history_mutation();

alter table public.inventory_movements add column store_id uuid references public.inventory_stores(id) on delete restrict;
alter table public.inventory_movements drop constraint inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check
  check(movement_type in ('receipt','consumption','adjustment_in','adjustment_out','request_fulfillment','transfer_dispatch','transfer_receipt'));

create or replace function public.change_store_balance(_store_id uuid,_material_id uuid,_organization_id uuid,_delta numeric)
returns void language plpgsql security definer set search_path=''
as $$
declare current_balance numeric;
begin
  insert into public.inventory_store_balances(store_id,material_id,organization_id,quantity)
    values(_store_id,_material_id,_organization_id,0) on conflict(store_id,material_id) do nothing;
  select quantity into current_balance from public.inventory_store_balances
    where store_id=_store_id and material_id=_material_id for update;
  if current_balance+_delta<0 then raise exception using errcode='23514',message='Insufficient stock in the selected store'; end if;
  update public.inventory_store_balances set quantity=current_balance+_delta,updated_at=clock_timestamp()
    where store_id=_store_id and material_id=_material_id;
end;$$;

create or replace function public.create_default_project_store()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.inventory_stores(organization_id,project_id,name,store_kind,is_default,created_by)
    values(new.organization_id,new.id,'Main site store','project',true,new.created_by);
  return new;
end;$$;
create trigger project_default_store_after_insert after insert on public.projects
  for each row execute function public.create_default_project_store();
insert into public.inventory_stores(organization_id,project_id,name,store_kind,is_default,created_by)
select p.organization_id,p.id,'Main site store','project',true,p.created_by from public.projects p
where not exists(select 1 from public.inventory_stores s where s.project_id=p.id and s.is_default);
insert into public.inventory_store_balances(store_id,organization_id,material_id,quantity)
select s.id,b.organization_id,b.material_id,b.quantity from public.inventory_balances b
join public.inventory_stores s on s.project_id=b.project_id and s.is_default
on conflict(store_id,material_id) do nothing;

create or replace function public.apply_inventory_movement()
returns trigger language plpgsql security definer set search_path=''
as $$
declare current_balance numeric(14,3);delta numeric(14,3);
begin
  delta:=case when new.movement_type in ('receipt','adjustment_in','transfer_receipt') then new.quantity else -new.quantity end;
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
  delta:=case when new.movement_type in ('receipt','adjustment_in','transfer_receipt') then new.quantity else -new.quantity end;
  perform public.change_store_balance(target_store.id,new.material_id,new.organization_id,delta);
  return new;
end;$$;
create trigger inventory_movement_updates_project_store after insert on public.inventory_movements
  for each row execute function public.apply_project_store_movement();

alter table public.inventory_stores enable row level security;
alter table public.inventory_store_balances enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.inventory_store_events enable row level security;
create policy inventory_stores_read on public.inventory_stores for select to authenticated using(
  (project_id is not null and public.can_read_operational_project(project_id))
  or (project_id is null and public.has_org_role(organization_id,array['super_admin','project_manager','storekeeper'])));
create policy inventory_store_balances_read on public.inventory_store_balances for select to authenticated using(
  exists(select 1 from public.inventory_stores s where s.id=store_id));
create policy stock_transfers_read on public.stock_transfers for select to authenticated using(
  exists(select 1 from public.inventory_stores s where s.id=source_store_id)
  or exists(select 1 from public.inventory_stores s where s.id=destination_store_id));
create policy inventory_store_events_read on public.inventory_store_events for select to authenticated using(
  exists(select 1 from public.inventory_stores s where s.id=store_id));
revoke all on public.inventory_stores,public.inventory_store_balances,public.stock_transfers,public.inventory_store_events from anon,authenticated;
grant select on public.inventory_stores,public.inventory_store_balances,public.stock_transfers,public.inventory_store_events to authenticated;
revoke execute on function public.change_store_balance(uuid,uuid,uuid,numeric),public.create_default_project_store(),public.apply_project_store_movement() from public,anon,authenticated;
