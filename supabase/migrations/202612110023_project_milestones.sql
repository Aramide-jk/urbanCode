-- Milestone plans are edited by project leadership. Completion requires an
-- approved report from the same project, so a draft cannot become official progress.
alter table public.project_milestones
  add column if not exists evidence_report_id uuid references public.daily_reports(id) on delete restrict;

create or replace function public.save_project_milestone(
  _project_id uuid, _milestone_id uuid, _title text, _description text,
  _planned_start date, _planned_completion date, _expected_updated_at timestamptz default null
)
returns public.project_milestones
language plpgsql security definer set search_path = '' as $$
declare
  project_row public.projects;
  existing public.project_milestones;
  saved public.project_milestones;
  actor uuid;
  next_sequence integer;
begin
  select * into project_row from public.projects where id = _project_id and archived_at is null for update;
  if not found then raise exception using errcode='P0002', message='Project not found'; end if;
  select m.id into actor from public.organization_memberships m
   where m.organization_id=project_row.organization_id and m.user_id=auth.uid() and m.status='active'
     and (m.role='super_admin' or (m.role='project_manager' and exists (
       select 1 from public.project_members pm where pm.project_id=_project_id
         and pm.membership_id=m.id and pm.access_kind='employee')))
   limit 1;
  if actor is null then raise exception using errcode='42501', message='Only assigned project leadership can manage milestones'; end if;
  if _title is null or length(trim(_title))<2 or length(trim(_title))>160
     or length(coalesce(_description,''))>3000
     or (_planned_start is not null and _planned_completion is not null and _planned_completion<_planned_start) then
    raise exception using errcode='22023', message='Invalid milestone details';
  end if;
  if _milestone_id is null then
    select coalesce(max(sequence),0)+1 into next_sequence from public.project_milestones where project_id=_project_id;
    insert into public.project_milestones(project_id,title,description,sequence,planned_start,planned_completion)
    values(_project_id,trim(_title),coalesce(_description,''),next_sequence,_planned_start,_planned_completion)
    returning * into saved;
    insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor,'project_milestone',saved.id,'created',to_jsonb(saved));
    return saved;
  end if;
  select * into existing from public.project_milestones where id=_milestone_id and project_id=_project_id for update;
  if not found then raise exception using errcode='P0002', message='Milestone not found'; end if;
  if _expected_updated_at is null or existing.updated_at<>_expected_updated_at then
    raise exception using errcode='40001', message='Milestone changed; reload before editing';
  end if;
  if existing.title=trim(_title) and existing.description=coalesce(_description,'')
     and existing.planned_start is not distinct from _planned_start
     and existing.planned_completion is not distinct from _planned_completion then return existing; end if;
  update public.project_milestones
     set title=trim(_title),description=coalesce(_description,''),planned_start=_planned_start,
         planned_completion=_planned_completion,updated_at=pg_catalog.clock_timestamp()
   where id=existing.id returning * into saved;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
  values(project_row.organization_id,_project_id,actor,'project_milestone',saved.id,'plan_corrected',to_jsonb(existing),to_jsonb(saved));
  return saved;
end;
$$;

create or replace function public.complete_project_milestone(
  _project_id uuid, _milestone_id uuid, _evidence_report_id uuid, _expected_updated_at timestamptz
)
returns public.project_milestones
language plpgsql security definer set search_path = '' as $$
declare
  project_row public.projects;
  existing public.project_milestones;
  saved public.project_milestones;
  actor uuid;
begin
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002', message='Project not found'; end if;
  select m.id into actor from public.organization_memberships m
   where m.organization_id=project_row.organization_id and m.user_id=auth.uid() and m.status='active'
     and (m.role='super_admin' or (m.role='project_manager' and exists (
       select 1 from public.project_members pm where pm.project_id=_project_id
         and pm.membership_id=m.id and pm.access_kind='employee')))
   limit 1;
  if actor is null then raise exception using errcode='42501', message='Only assigned project leadership can complete milestones'; end if;
  select * into existing from public.project_milestones where id=_milestone_id and project_id=_project_id for update;
  if not found then raise exception using errcode='P0002', message='Milestone not found'; end if;
  if _expected_updated_at is null or existing.updated_at<>_expected_updated_at then
    raise exception using errcode='40001', message='Milestone changed; reload before completing';
  end if;
  if existing.status='completed' then raise exception using errcode='55000', message='Milestone is already completed'; end if;
  if not exists (select 1 from public.daily_reports r where r.id=_evidence_report_id
    and r.project_id=_project_id and r.organization_id=project_row.organization_id and r.status='approved') then
    raise exception using errcode='23514', message='An approved report from this project is required';
  end if;
  update public.project_milestones set status='completed',completed_at=now(),
    evidence_report_id=_evidence_report_id,updated_at=pg_catalog.clock_timestamp()
   where id=existing.id returning * into saved;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,before_data,after_data)
  values(project_row.organization_id,_project_id,actor,'project_milestone',saved.id,'completed',to_jsonb(existing),to_jsonb(saved));
  return saved;
end;
$$;

revoke execute on function public.save_project_milestone(uuid,uuid,text,text,date,date,timestamptz),
  public.complete_project_milestone(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.save_project_milestone(uuid,uuid,text,text,date,date,timestamptz),
  public.complete_project_milestone(uuid,uuid,uuid,timestamptz) to authenticated;
