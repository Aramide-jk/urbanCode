-- One project/day operational view. Historical activity uses project-local
-- Africa/Lagos dates; alert counts are current at as_of, not historical.
-- Rollback: drop function public.project_daily_operations_summary(uuid,date).
create or replace function public.project_daily_operations_summary(_project_id uuid, _report_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  project_row public.projects;
  verified_reports jsonb;
  verified_count integer;
  pending_count integer;
  verified_headcount bigint;
  flows jsonb;
  finance jsonb;
  requests_count integer;
  issues_count integer;
  low_stock integer;
begin
  if _project_id is null or _report_date is null then
    raise exception using errcode='22023',message='Project and report date are required';
  end if;
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id=project_row.organization_id and m.user_id=auth.uid() and m.status='active'
      and (m.role='super_admin' or (m.role='project_manager' and exists (
        select 1 from public.project_members pm where pm.project_id=project_row.id
          and pm.membership_id=m.id and pm.access_kind='employee')))
  ) then
    raise exception using errcode='42501',message='Project leadership access required';
  end if;

  select count(*) filter(where status='approved'),count(*) filter(where status='pending_review')
    into verified_count,pending_count
    from public.daily_reports r where r.project_id=_project_id and r.report_date=_report_date;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'activities',r.activities,'challenges',r.challenges,
    'safety_observations',r.safety_observations,'reported_phase',r.reported_phase,
    'reported_progress_percentage',r.reported_progress_percentage,'reviewed_at',r.reviewed_at,
    'photo_count',(select count(*) from public.daily_report_photos photo
      where photo.report_id=r.id and photo.visibility_status='approved')
  ) order by r.reviewed_at desc,r.id desc),'[]'::jsonb)
    into verified_reports
    from public.daily_reports r where r.project_id=_project_id and r.report_date=_report_date and r.status='approved';

  select coalesce(sum(w.headcount),0) into verified_headcount
    from (select r.id from public.daily_reports r where r.project_id=_project_id
      and r.report_date=_report_date and r.status='approved'
      order by r.reviewed_at desc,r.id desc limit 1) latest
    left join public.daily_report_workforce w on w.report_id=latest.id;

  with flow as (
    select i.material_id,i.quantity as issued,0::numeric as consumed,0::numeric as returned
      from public.material_issues i where i.project_id=_project_id
        and (i.created_at at time zone 'Africa/Lagos')::date=_report_date
    union all
    select i.material_id,0::numeric,
      case when e.event_kind='consumed' then e.quantity else 0 end,
      case when e.event_kind='returned' then e.quantity else 0 end
      from public.material_issue_events e join public.material_issues i on i.id=e.issue_id
      where i.project_id=_project_id and (e.created_at at time zone 'Africa/Lagos')::date=_report_date
  ), totals as (
    select material_id,sum(issued) issued,sum(consumed) consumed,sum(returned) returned
      from flow group by material_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'material_id',c.id,'name',c.name,'unit',c.unit,'issued_quantity',t.issued,
    'consumed_quantity',t.consumed,'returned_quantity',t.returned
  ) order by c.name,c.id),'[]'::jsonb) into flows
    from totals t join public.material_catalog c on c.id=t.material_id and c.organization_id=project_row.organization_id;

  with financial as (
    select coalesce(sum(case when coalesce(original.entry_kind,e.entry_kind)='commitment'
      then case when e.entry_kind='reversal' then -e.amount_ngn else e.amount_ngn end else 0 end),0) commitments,
      coalesce(sum(case when coalesce(original.entry_kind,e.entry_kind)='expense'
      then case when e.entry_kind='reversal' then -e.amount_ngn else e.amount_ngn end else 0 end),0) expenses,
      coalesce(sum(case when coalesce(original.entry_kind,e.entry_kind)='payment'
      then case when e.entry_kind='reversal' then -e.amount_ngn else e.amount_ngn end else 0 end),0) payments
      from public.project_financial_entries e
      left join public.project_financial_entries original on original.id=e.reverses_entry_id
      where e.project_id=_project_id and e.effective_date=_report_date
  ), earned as (
    select coalesce(sum(w.earned_ngn),0) amount from public.artisan_work_entries w
      where w.project_id=_project_id and w.work_date=_report_date and w.status='verified'
  ), paid as (
    select coalesce(sum(case when c.cash_kind='reversal' then -c.amount_ngn else c.amount_ngn end),0) amount
      from public.artisan_cash_entries c where c.project_id=_project_id and c.paid_on=_report_date
  )
  select jsonb_build_object('commitments_ngn',financial.commitments,'expenses_ngn',financial.expenses,
    'payments_ngn',financial.payments,'artisan_earned_ngn',earned.amount,'artisan_paid_ngn',paid.amount)
    into finance from financial cross join earned cross join paid;

  select count(*) into requests_count from public.material_requests q where q.project_id=_project_id
    and q.status in ('pending_approval','partially_approved','approved','partially_fulfilled');
  select count(*) into issues_count from public.project_issues i where i.project_id=_project_id
    and i.status in ('open','in_progress');
  select count(*) into low_stock from public.inventory_balances b
    join public.material_catalog c on c.id=b.material_id and c.organization_id=b.organization_id
    where b.project_id=_project_id and b.organization_id=project_row.organization_id
      and c.active and c.reorder_level>0 and b.quantity<=c.reorder_level;

  return jsonb_build_object('project_id',project_row.id,'project_title',project_row.title,
    'report_date',_report_date,'as_of',now(),'verified_reports',verified_reports,
    'verified_report_count',verified_count,'pending_report_count',pending_count,
    'verified_headcount',verified_headcount,'material_flow',flows,'financial_day',finance,
    'open_requests_count',requests_count,'open_issue_count',issues_count,'low_stock_count',low_stock);
end;
$$;
revoke execute on function public.project_daily_operations_summary(uuid,date) from public,anon,authenticated;
grant execute on function public.project_daily_operations_summary(uuid,date) to authenticated;
