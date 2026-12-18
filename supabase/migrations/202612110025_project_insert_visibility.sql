-- Managers can read every project in their own organization. This direct
-- organization check also lets INSERT ... RETURNING see the newly created row.
-- A lookup by project ID in a STABLE function can miss that row during the
-- same statement, causing an otherwise authorized insert to fail RLS.
alter policy projects_read_internal on public.projects
  using (
    public.has_org_role(organization_id, array['super_admin', 'project_manager'])
    or (
      public.can_access_project(id)
      and public.has_org_role(organization_id, array[
        'site_manager', 'site_engineer', 'storekeeper', 'architect',
        'structural_engineer', 'quantity_surveyor'
      ])
    )
  );
