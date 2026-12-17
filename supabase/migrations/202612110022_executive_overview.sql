-- Executive dashboard RPC. It returns one organization's operational snapshot
-- and never trusts user-editable auth metadata for role or organization.
create or replace function public.executive_operations_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org_id uuid;
  org_count integer;
  active_sites integer;
  locations jsonb;
  pending_updates integer;
  workers_today bigint;
  unverified_today integer;
  low_stock integer;
  low_stock_preview jsonb;
  critical_issues integer;
  project_rows jsonb;
begin
  select count(*), (array_agg(m.organization_id order by m.created_at,m.id))[1]
    into org_count,org_id
    from public.organization_memberships m
   where m.user_id=auth.uid() and m.status='active' and m.role='super_admin';
  if org_count<>1 or org_id is null then
    raise exception using errcode='42501',message='Exactly one active Super Admin organization membership is required';
  end if;

  select count(*) into active_sites
    from public.projects p
   where p.organization_id=org_id and p.archived_at is null and p.status='in_construction';

  select coalesce(jsonb_agg(x.city order by x.city),'[]'::jsonb) into locations
    from (
      select distinct nullif(trim(split_part(p.location,',',1)),'') as city
        from public.projects p
       where p.organization_id=org_id and p.archived_at is null and p.status='in_construction'
    ) x where x.city is not null;

  select (
    (select count(*) from public.daily_reports r join public.projects p on p.id=r.project_id and p.organization_id=r.organization_id
      where r.organization_id=org_id and p.archived_at is null and r.status='pending_review')
    +
    (select count(*) from public.daily_reports r join public.projects p on p.id=r.project_id and p.organization_id=r.organization_id
      where r.organization_id=org_id and p.archived_at is null and r.status='approved' and r.shared_at is null
        and exists(select 1 from public.project_members pm join public.organization_memberships cm
            on cm.id=pm.membership_id and cm.organization_id=pm.organization_id
          where pm.project_id=p.id and pm.organization_id=org_id and pm.access_kind='client'
            and cm.status='active' and cm.role='client'))
  )::integer into pending_updates;

  with latest_approved as (
    select distinct on (r.project_id) r.id
      from public.daily_reports r join public.projects p on p.id=r.project_id and p.organization_id=r.organization_id
     where r.organization_id=org_id and p.archived_at is null and p.status='in_construction'
       and r.status='approved' and r.report_date=(now() at time zone 'Africa/Lagos')::date
     order by r.project_id,r.reviewed_at desc,r.id desc
  )
  select coalesce(sum(w.headcount),0) into workers_today
    from latest_approved r join public.daily_report_workforce w on w.report_id=r.id;

  select count(*) into unverified_today
    from public.daily_reports r join public.projects p on p.id=r.project_id and p.organization_id=r.organization_id
   where r.organization_id=org_id and p.archived_at is null and p.status='in_construction'
     and r.status='pending_review' and r.report_date=(now() at time zone 'Africa/Lagos')::date;

  select count(*) into low_stock
    from public.inventory_balances b
    join public.projects p on p.id=b.project_id and p.organization_id=b.organization_id
    join public.material_catalog c on c.id=b.material_id and c.organization_id=b.organization_id
   where b.organization_id=org_id and p.archived_at is null and p.status='in_construction'
     and c.active and c.reorder_level>0 and b.quantity<=c.reorder_level;

  select coalesce(jsonb_agg(jsonb_build_object(
      'material_name',x.material_name,'location',x.location,'quantity',x.quantity,'reorder_level',x.reorder_level
    ) order by x.quantity/x.reorder_level,x.location,x.material_name),'[]'::jsonb)
    into low_stock_preview
    from (
      select c.name as material_name,p.location,b.quantity,c.reorder_level
        from public.inventory_balances b
        join public.projects p on p.id=b.project_id and p.organization_id=b.organization_id
        join public.material_catalog c on c.id=b.material_id and c.organization_id=b.organization_id
       where b.organization_id=org_id and p.archived_at is null and p.status='in_construction'
         and c.active and c.reorder_level>0 and b.quantity<=c.reorder_level
       order by b.quantity/c.reorder_level,p.location,c.name
       limit 5
    ) x;

  select count(*) into critical_issues
    from public.project_issues i join public.projects p on p.id=i.project_id and p.organization_id=i.organization_id
   where i.organization_id=org_id and p.archived_at is null and p.status='in_construction'
     and i.urgency in ('high','critical') and i.status in ('open','in_progress');

  select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'title',p.title,'location',p.location,'status',p.status,'client_name',
      coalesce(c.name,client_profile.full_name),'site_engineer_name',site_engineer.full_name,
      'current_phase',p.current_phase,'completion_percentage',p.completion_percentage,
      'target_completion',p.target_completion,'portal_active',exists(
        select 1 from public.project_members pm2 join public.organization_memberships cm2
          on cm2.id=pm2.membership_id and cm2.organization_id=pm2.organization_id
         where pm2.project_id=p.id and pm2.organization_id=org_id and pm2.access_kind='client'
           and cm2.status='active' and cm2.role='client')
    ) order by p.status,p.title,p.id),'[]'::jsonb)
    into project_rows
    from public.projects p
    left join public.clients c on c.id=p.client_id and c.organization_id=p.organization_id
    left join lateral (
      select pr.full_name
        from public.project_members pm join public.organization_memberships cm
          on cm.id=pm.membership_id and cm.organization_id=pm.organization_id
        join public.profiles pr on pr.id=cm.user_id
       where pm.project_id=p.id and pm.organization_id=org_id and pm.access_kind='client'
         and cm.status='active' and cm.role='client'
       order by pm.assigned_at,pm.membership_id limit 1
    ) client_profile on true
    left join lateral (
      select pr.full_name
        from public.project_members pm join public.organization_memberships em
          on em.id=pm.membership_id and em.organization_id=pm.organization_id
        join public.profiles pr on pr.id=em.user_id
       where pm.project_id=p.id and pm.organization_id=org_id and pm.access_kind='employee'
         and em.status='active' and em.role='site_engineer'
       order by pm.assigned_at,pm.membership_id limit 1
    ) site_engineer on true
   where p.organization_id=org_id and p.archived_at is null and p.status in ('in_construction','on_hold');

  return jsonb_build_object(
    'as_of',now(),
    'active_sites_count',active_sites,
    'active_locations',locations,
    'pending_updates_count',pending_updates,
    'verified_workers_today',workers_today,
    'unverified_reports_today',unverified_today,
    'low_stock_count',low_stock,
    'low_stock_preview',low_stock_preview,
    'open_critical_issues',critical_issues,
    'projects',project_rows
  );
end;
$$;

revoke all on function public.executive_operations_overview() from public,anon,authenticated,service_role;
grant execute on function public.executive_operations_overview() to authenticated;
