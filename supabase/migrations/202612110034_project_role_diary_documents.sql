-- Project scoped operational roles may open site reports and project documents.
-- Each permission still requires an active employee assignment through
-- has_project_role. Client visibility remains governed by its existing rule.
create or replace function public.can_submit_project_report(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.organization_id = p.organization_id
    join public.project_members pm on pm.project_id = p.id and pm.membership_id = m.id
      and pm.organization_id = p.organization_id and pm.access_kind = 'employee'
    where p.id = _project_id and p.archived_at is null
      and m.user_id = auth.uid() and m.status = 'active' and m.removed_at is null
      and (m.role in ('super_admin', 'project_manager', 'site_manager', 'site_engineer')
        or exists (
          select 1 from public.project_member_roles pr
          where pr.project_id = p.id and pr.membership_id = m.id
            and pr.organization_id = p.organization_id
            and pr.role in ('site_manager', 'site_engineer')
        ))
  );
$$;

create or replace function public.can_manage_project_documents(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_project_role(
    _project_id, array['project_manager', 'site_manager', 'site_engineer', 'architect', 'structural_engineer']::text[]
  );
$$;

create or replace function public.can_review_project_documents(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_project_role(
    _project_id, array['project_manager', 'site_engineer', 'architect']::text[]
  );
$$;

create or replace function public.can_read_project_document(_document_id uuid, _revision_id uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_documents d
    where d.id = _document_id
      and (
        public.can_manage_project_documents(d.project_id)
        or public.has_project_role(d.project_id, array['quantity_surveyor', 'storekeeper']::text[])
        or (public.has_project_access_kind(d.project_id, 'client') and exists (
          select 1 from public.document_revisions r
          where r.document_id = d.id and r.status = 'approved' and r.client_visible
            and (_revision_id is null or r.id = _revision_id)
        ))
      )
  );
$$;
