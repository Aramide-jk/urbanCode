-- Give clients the complete, client-safe details of approved, shared reports.
-- Keep the projection narrow: internal review, stock and finance identifiers
-- remain private.
create or replace function public.client_project_updates(_project_id uuid)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'project_id', r.project_id,
    'report_date', r.report_date,
    'activities', r.activities,
    'challenges', r.challenges,
    'safety_observations', r.safety_observations,
    'weather', r.weather,
    'temperature_c', r.temperature_c,
    'reported_phase', r.reported_phase,
    'reported_progress_percentage', r.reported_progress_percentage,
    'shared_at', r.shared_at,
    'workforce', coalesce((
      select jsonb_agg(jsonb_build_object(
        'trade_name', w.trade_name,
        'activity_description', w.activity_description,
        'headcount', w.headcount
      ) order by w.trade_name)
      from public.daily_report_workforce w where w.report_id = r.id
    ), '[]'::jsonb),
    'materials', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', c.name,
        'unit', c.unit,
        'quantity', m.quantity,
        'notes', m.notes
      ) order by c.name)
      from public.daily_report_materials m
      join public.material_catalog c on c.id = m.material_id
      where m.report_id = r.id
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', photo.id,
        'file_name', photo.file_name,
        'created_at', photo.created_at
      ) order by photo.created_at)
      from public.daily_report_photos photo
      where photo.report_id = r.id and photo.visibility_status = 'approved'
    ), '[]'::jsonb)
  )
  from public.daily_reports r
  where r.project_id = _project_id
    and r.status = 'approved'
    and r.client_visible
    and public.has_project_access_kind(r.project_id, 'client')
  order by r.report_date desc, r.created_at desc;
$$;

revoke execute on function public.client_project_updates(uuid) from public, anon, authenticated;
grant execute on function public.client_project_updates(uuid) to authenticated;
