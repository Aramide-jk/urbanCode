-- Client data is exposed through narrow, security-definer projections. Base
-- project and report rows contain internal budget, site and workforce fields.

alter table public.daily_reports add column if not exists client_visible boolean not null default false;
alter table public.daily_reports add column if not exists shared_at timestamptz;
alter table public.daily_reports add column if not exists shared_by uuid references public.organization_memberships(id) on delete restrict;

create or replace function public.can_read_daily_report(_report_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_reports r
    where r.id = _report_id
      and (public.can_review_project(r.project_id) or public.has_project_access_kind(r.project_id, 'employee'))
  );
$$;

drop policy if exists projects_read_assigned on public.projects;
create policy projects_read_internal on public.projects for select to authenticated
  using (public.can_access_project(id) and public.has_org_role(organization_id,
    array['super_admin', 'project_manager', 'site_manager', 'site_engineer', 'storekeeper',
      'architect', 'structural_engineer', 'quantity_surveyor']));

drop policy if exists project_members_read_assigned on public.project_members;
create policy project_members_read_internal_or_self on public.project_members for select to authenticated
  using ((public.can_access_project(project_id) and public.has_org_role(organization_id,
    array['super_admin', 'project_manager', 'site_manager', 'site_engineer', 'storekeeper',
      'architect', 'structural_engineer', 'quantity_surveyor']))
    or exists (select 1 from public.organization_memberships m where m.id = membership_id
      and m.user_id = auth.uid() and m.status = 'active'));

create or replace function public.can_read_client_photo(_photo_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_report_photos p
    join public.daily_reports r on r.id = p.report_id
    where p.id = _photo_id and p.visibility_status = 'approved'
      and r.status = 'approved' and r.client_visible
      and public.has_project_access_kind(r.project_id, 'client')
  );
$$;

drop policy if exists report_photos_read_policy on public.daily_report_photos;
create policy report_photos_read_internal_or_published on public.daily_report_photos for select to authenticated
  using (public.can_read_client_photo(id) or exists (
    select 1 from public.daily_reports r where r.id = report_id and
      (public.can_review_project(r.project_id) or public.has_project_access_kind(r.project_id, 'employee'))
  ));

create or replace function public.client_project_summaries()
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'title', p.title, 'category', p.category,
    'project_type', p.project_type, 'location', p.location, 'year', p.year,
    'status', p.status, 'status_label', p.status_label,
    'current_phase', p.current_phase, 'completion_percentage', p.completion_percentage,
    'planned_start', p.planned_start, 'target_completion', p.target_completion
  )
  from public.projects p
  join public.project_members pm on pm.project_id = p.id and pm.access_kind = 'client'
  join public.organization_memberships m on m.id = pm.membership_id
  where m.user_id = auth.uid() and m.status = 'active' and m.role = 'client'
    and p.archived_at is null
  order by p.created_at desc;
$$;

create or replace function public.client_project_updates(_project_id uuid)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'project_id', r.project_id, 'report_date', r.report_date,
    'activities', r.activities, 'reported_phase', r.reported_phase,
    'reported_progress_percentage', r.reported_progress_percentage,
    'shared_at', r.shared_at,
    'photos', coalesce((select jsonb_agg(jsonb_build_object(
      'id', photo.id, 'file_name', photo.file_name, 'created_at', photo.created_at
    ) order by photo.created_at) from public.daily_report_photos photo
      where photo.report_id = r.id and photo.visibility_status = 'approved'), '[]'::jsonb)
  )
  from public.daily_reports r
  where r.project_id = _project_id and r.status = 'approved' and r.client_visible
    and public.has_project_access_kind(r.project_id, 'client')
  order by r.report_date desc, r.created_at desc;
$$;

create or replace function public.set_report_client_visibility(_report_id uuid, _visible boolean)
returns public.daily_reports language plpgsql security definer set search_path = '' as $$
declare report_row public.daily_reports; actor uuid;
begin
  select * into report_row from public.daily_reports where id = _report_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Report not found'; end if;
  select m.id into actor from public.organization_memberships m
  where m.organization_id = report_row.organization_id and m.user_id = auth.uid() and m.status = 'active'
    and (m.role = 'super_admin' or (m.role = 'project_manager' and exists (
      select 1 from public.project_members pm where pm.project_id = report_row.project_id
        and pm.membership_id = m.id and pm.access_kind = 'employee')));
  if actor is null then raise exception using errcode = '42501', message = 'Only project leadership may publish reports'; end if;
  if _visible is null or (_visible and report_row.status <> 'approved') then
    raise exception using errcode = '22023', message = 'Only verified reports may be published';
  end if;
  if report_row.client_visible = _visible then return report_row; end if;
  update public.daily_reports set client_visible = _visible,
    shared_at = case when _visible then now() else null end,
    shared_by = case when _visible then actor else null end
  where id = report_row.id returning * into report_row;
  insert into public.audit_events(organization_id, project_id, actor_membership_id, entity_type, entity_id, action, before_data, after_data)
  values(report_row.organization_id, report_row.project_id, actor, 'daily_report', report_row.id, 'client_visibility_changed',
    jsonb_build_object('client_visible', not _visible), jsonb_build_object('client_visible', _visible));
  return report_row;
end;
$$;

revoke execute on function public.can_read_client_photo(uuid), public.client_project_summaries(),
  public.client_project_updates(uuid), public.set_report_client_visibility(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.can_read_client_photo(uuid), public.client_project_summaries(),
  public.client_project_updates(uuid), public.set_report_client_visibility(uuid, boolean)
  to authenticated;
