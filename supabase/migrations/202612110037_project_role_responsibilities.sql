-- A project role carries its matching operational responsibility on that
-- project. Explicit responsibilities assigned by an administrator still work.
create or replace function public.has_project_responsibility(_project_id uuid, _responsibility text)
returns boolean language sql stable security definer set search_path = '' as $$
  select _responsibility in ('procurement', 'accounting', 'storekeeping', 'site_reporting')
    and (
      (_responsibility = 'procurement' and public.has_project_role(_project_id, array['procurement_officer']::text[]))
      or (_responsibility = 'accounting' and public.has_project_role(_project_id, array['accountant']::text[]))
      or (_responsibility = 'storekeeping' and public.has_project_role(_project_id, array['storekeeper']::text[]))
      or (_responsibility = 'site_reporting' and public.has_project_role(_project_id, array['site_manager', 'site_engineer']::text[]))
      or exists (
        select 1 from public.projects p
        join public.organization_memberships m on m.organization_id = p.organization_id
        join public.project_members pm on pm.project_id = p.id and pm.membership_id = m.id
          and pm.organization_id = p.organization_id and pm.access_kind = 'employee'
        join public.project_member_responsibilities r on r.project_id = p.id
          and r.membership_id = m.id and r.organization_id = p.organization_id
        where p.id = _project_id and p.archived_at is null
          and m.user_id = auth.uid() and m.status = 'active' and m.removed_at is null
          and m.role not in ('client', 'consultant')
          and r.responsibility = _responsibility
      )
    );
$$;
