-- A site manager role granted on one project may review that project's work.
-- Super Admin retains organization-wide review authority.
create or replace function public.can_review_project(_project_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_project_role(_project_id, array['project_manager', 'site_manager']::text[]);
$$;
