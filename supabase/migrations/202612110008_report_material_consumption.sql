-- Offline material entries remain provisional until a report is verified.
-- Approval reconciles them atomically against authoritative project stock.

alter table public.daily_reports add column if not exists materials_revision integer not null default 0
  check (materials_revision >= 0);

create table if not exists public.daily_report_materials (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.daily_reports(id) on delete restrict,
  material_id uuid not null references public.material_catalog(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0 and quantity <= 999999999),
  notes text not null default '' check (length(notes) <= 1000),
  reconciled_movement_id uuid unique references public.inventory_movements(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(report_id, material_id)
);
create index if not exists daily_report_materials_report_idx on public.daily_report_materials(report_id);

create or replace function public.save_daily_report_materials(
  _report_id uuid, _materials jsonb, _expected_revision integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare report_row public.daily_reports; entry jsonb; material_uuid uuid; quantity_value numeric;
  before_materials jsonb; after_materials jsonb; actor_role text;
begin
  select * into report_row from public.daily_reports where id = _report_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Report not found'; end if;
  select m.role into actor_role from public.organization_memberships m
  where m.id = report_row.author_membership_id and m.user_id = auth.uid() and m.status = 'active';
  if actor_role is null or actor_role not in ('super_admin', 'project_manager', 'site_manager', 'site_engineer')
    or not public.can_submit_project_report(report_row.project_id) then
    raise exception using errcode = '42501', message = 'Only the assigned report author may record its materials';
  end if;
  if report_row.status <> 'draft' then raise exception using errcode = '55000', message = 'Submitted materials cannot be changed'; end if;
  if _materials is null or jsonb_typeof(_materials) <> 'array' or jsonb_array_length(_materials) > 100 then
    raise exception using errcode = '22023', message = 'Materials must be a list of at most 100 entries';
  end if;
  for entry in select value from jsonb_array_elements(_materials) as items(value) loop
    if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry -> 'material_id') is distinct from 'string'
      or jsonb_typeof(entry -> 'quantity') is distinct from 'number' then
      raise exception using errcode = '22023', message = 'Each material needs an ID and positive quantity';
    end if;
    material_uuid := (entry ->> 'material_id')::uuid;
    if entry ? 'notes' and jsonb_typeof(entry -> 'notes') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Material notes must be text';
    end if;
    quantity_value := (entry ->> 'quantity')::numeric;
    if quantity_value <= 0 or quantity_value > 999999999 or scale(quantity_value) > 3
      or length(coalesce(entry ->> 'notes', '')) > 1000 then
      raise exception using errcode = '22023', message = 'Material quantity or notes exceed supported limits';
    end if;
    if not exists (select 1 from public.material_catalog c where c.id = material_uuid
      and c.organization_id = report_row.organization_id and c.active) then
      raise exception using errcode = '22023', message = 'Material is not active in this organization';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(_materials) as items(value)
    group by value ->> 'material_id' having count(*) > 1) then
    raise exception using errcode = '22023', message = 'Each material may appear only once';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('material_id', material_id,
    'quantity', quantity, 'notes', notes) order by material_id), '[]'::jsonb)
  into before_materials from public.daily_report_materials where report_id = _report_id;
  select coalesce(jsonb_agg(jsonb_build_object('material_id', (value ->> 'material_id')::uuid,
    'quantity', (value ->> 'quantity')::numeric, 'notes', coalesce(value ->> 'notes', ''))
    order by (value ->> 'material_id')::uuid), '[]'::jsonb)
  into after_materials from jsonb_array_elements(_materials) as items(value);
  if before_materials = after_materials then
    return jsonb_build_object('revision', report_row.materials_revision, 'materials', after_materials);
  end if;
  if _expected_revision is null and report_row.materials_revision <> 0
    or _expected_revision is not null and _expected_revision <> report_row.materials_revision then
    raise exception using errcode = '40001', message = 'Material entries changed on the server; reload before editing';
  end if;
  delete from public.daily_report_materials where report_id = _report_id;
  insert into public.daily_report_materials(report_id, material_id, quantity, notes)
  select _report_id, (value ->> 'material_id')::uuid, (value ->> 'quantity')::numeric,
    coalesce(value ->> 'notes', '') from jsonb_array_elements(_materials) as items(value);
  update public.daily_reports set materials_revision = materials_revision + 1
    where id = _report_id returning * into report_row;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(report_row.organization_id, report_row.project_id, report_row.author_membership_id,
    'daily_report', report_row.id, 'materials_saved',
    jsonb_build_object('materials', before_materials), jsonb_build_object('materials', after_materials));
  return jsonb_build_object('revision', report_row.materials_revision, 'materials', after_materials);
end;
$$;

create or replace function public.reconcile_approved_report_materials()
returns trigger language plpgsql security definer set search_path = '' as $$
declare material_row public.daily_report_materials; movement_id uuid;
begin
  if old.status <> 'pending_review' or new.status <> 'approved' then return new; end if;
  for material_row in select * from public.daily_report_materials where report_id = new.id order by material_id loop
    insert into public.inventory_movements(organization_id, project_id, material_id,
      actor_membership_id, movement_type, quantity, reference, notes, idempotency_key, daily_report_id)
    values(new.organization_id, new.project_id, material_row.material_id,
      new.author_membership_id, 'consumption', material_row.quantity,
      'Daily report ' || new.report_date::text, material_row.notes, material_row.id, new.id)
    returning id into movement_id;
    update public.daily_report_materials set reconciled_movement_id = movement_id where id = material_row.id;
    insert into public.audit_events(organization_id, project_id, actor_membership_id,
      entity_type, entity_id, action, after_data)
    values(new.organization_id, new.project_id, new.reviewed_by,
      'daily_report_material', material_row.id, 'consumption_reconciled',
      jsonb_build_object('material_id', material_row.material_id,
        'quantity', material_row.quantity, 'movement_id', movement_id));
  end loop;
  return new;
end;
$$;
create trigger reconcile_approved_report_materials_before_approval
  before update of status on public.daily_reports
  for each row execute function public.reconcile_approved_report_materials();

alter table public.daily_report_materials enable row level security;
create policy daily_report_materials_read_staff on public.daily_report_materials for select to authenticated
  using (public.can_read_daily_report(report_id));
revoke all on public.daily_report_materials from anon, authenticated;
grant select on public.daily_report_materials to authenticated;
revoke execute on function public.save_daily_report_materials(uuid, jsonb, integer),
  public.reconcile_approved_report_materials() from public, anon, authenticated;
grant execute on function public.save_daily_report_materials(uuid, jsonb, integer) to authenticated;
