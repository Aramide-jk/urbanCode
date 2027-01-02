-- Project-scoped site roles may save material lines on their own daily report.
-- Author and project assignment checks remain in can_submit_project_report.
create or replace function public.save_daily_report_materials(
  _report_id uuid,_materials jsonb,_expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare report_row public.daily_reports; entry jsonb; material_uuid uuid; issue_uuid uuid; quantity_value numeric;
  before_materials jsonb; after_materials jsonb; actor_role text;
begin
  select * into report_row from public.daily_reports where id=_report_id for update;
  if not found then raise exception using errcode='P0002',message='Report not found'; end if;
  select m.role into actor_role from public.organization_memberships m
    where m.id=report_row.author_membership_id and m.user_id=auth.uid() and m.status='active';
  if actor_role is null or not public.can_submit_project_report(report_row.project_id) then
    raise exception using errcode='42501',message='Only the assigned report author may record its materials'; end if;
  if report_row.status<>'draft' then raise exception using errcode='55000',message='Submitted materials cannot be changed'; end if;
  if _materials is null or jsonb_typeof(_materials)<>'array' or jsonb_array_length(_materials)>100 then
    raise exception using errcode='22023',message='Materials must be a list of at most 100 entries'; end if;
  for entry in select value from jsonb_array_elements(_materials) as items(value) loop
    if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'material_id') is distinct from 'string'
      or jsonb_typeof(entry->'quantity') is distinct from 'number' then
      raise exception using errcode='22023',message='Each material needs an ID and positive quantity'; end if;
    material_uuid:=(entry->>'material_id')::uuid;
    if entry ? 'notes' and jsonb_typeof(entry->'notes') is distinct from 'string' then
      raise exception using errcode='22023',message='Material notes must be text'; end if;
    if entry ? 'issue_id' and jsonb_typeof(entry->'issue_id') not in ('string','null') then
      raise exception using errcode='22023',message='Choose a valid material issue'; end if;
    issue_uuid:=nullif(entry->>'issue_id','')::uuid;
    quantity_value:=(entry->>'quantity')::numeric;
    if quantity_value<=0 or quantity_value>999999999 or scale(quantity_value)>3
      or length(coalesce(entry->>'notes',''))>1000 then
      raise exception using errcode='22023',message='Material quantity or notes exceed supported limits'; end if;
    if not exists(select 1 from public.material_catalog c where c.id=material_uuid
      and c.organization_id=report_row.organization_id and c.active) then
      raise exception using errcode='22023',message='Material is not active in this organization'; end if;
    if issue_uuid is not null and not exists(select 1 from public.material_issues i where i.id=issue_uuid
      and i.project_id=report_row.project_id and i.material_id=material_uuid
      and i.recipient_membership_id=report_row.author_membership_id) then
      raise exception using errcode='22023',message='The selected issue does not belong to this report author and material'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(_materials) as items(value)
    group by value->>'material_id' having count(*)>1) then
    raise exception using errcode='22023',message='Each material may appear only once'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('material_id',material_id,'quantity',quantity,
    'notes',notes,'issue_id',material_issue_id) order by material_id),'[]'::jsonb)
    into before_materials from public.daily_report_materials where report_id=_report_id;
  select coalesce(jsonb_agg(jsonb_build_object('material_id',(value->>'material_id')::uuid,
    'quantity',(value->>'quantity')::numeric,'notes',coalesce(value->>'notes',''),
    'issue_id',nullif(value->>'issue_id','')::uuid) order by (value->>'material_id')::uuid),'[]'::jsonb)
    into after_materials from jsonb_array_elements(_materials) as items(value);
  if before_materials=after_materials then
    return jsonb_build_object('revision',report_row.materials_revision,'materials',after_materials); end if;
  if (_expected_revision is null and report_row.materials_revision<>0)
    or (_expected_revision is not null and _expected_revision<>report_row.materials_revision) then
    raise exception using errcode='40001',message='Material entries changed on the server; reload before editing'; end if;
  delete from public.daily_report_materials where report_id=_report_id;
  insert into public.daily_report_materials(report_id,material_id,quantity,notes,material_issue_id)
    select _report_id,(value->>'material_id')::uuid,(value->>'quantity')::numeric,
      coalesce(value->>'notes',''),nullif(value->>'issue_id','')::uuid
    from jsonb_array_elements(_materials) as items(value);
  update public.daily_reports set materials_revision=materials_revision+1 where id=_report_id returning * into report_row;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
    values(report_row.organization_id,report_row.project_id,report_row.author_membership_id,'daily_report',report_row.id,
      'materials_saved',jsonb_build_object('materials',before_materials),jsonb_build_object('materials',after_materials));
  return jsonb_build_object('revision',report_row.materials_revision,'materials',after_materials);
end;$$;
