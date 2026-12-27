-- Project budgets and contract references are restricted even when a staff member
-- queries PostgREST directly with the public Supabase key.
revoke select on public.projects from authenticated;
grant select (id, organization_id, code, title, category, location, year, status,
  status_label, services_delivered, description, current_phase,
  completion_percentage, planned_start, target_completion, created_by,
  created_at, updated_at, archived_at, project_type, client_id)
  on public.projects to authenticated;

create or replace function public.management_project_rows(_project_id uuid default null)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) from public.projects p
  where p.archived_at is null and (_project_id is null or p.id = _project_id)
    and exists (select 1 from public.organization_memberships m
      where m.organization_id = p.organization_id and m.user_id = auth.uid()
        and m.status = 'active' and m.role in ('super_admin','project_manager'))
  order by p.created_at desc;
$$;
revoke all on function public.management_project_rows(uuid) from public, anon;
grant execute on function public.management_project_rows(uuid) to authenticated;
