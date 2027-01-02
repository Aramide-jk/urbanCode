-- Project-scoped site staff can read artisan work and record work on assigned projects.
drop policy if exists artisans_read on public.project_artisans;
create policy artisans_read on public.project_artisans for select to authenticated
  using (public.has_project_role(project_id,array['project_manager','site_manager','site_engineer']::text[]));
drop policy if exists artisan_work_read on public.artisan_work_entries;
create policy artisan_work_read on public.artisan_work_entries for select to authenticated
  using (public.has_project_role(project_id,array['project_manager','site_manager','site_engineer']::text[]));

create or replace function public.record_artisan_work(_artisan_id uuid,_work_date date,_description text,_units numeric,_idempotency_key uuid)
returns public.artisan_work_entries language plpgsql security definer set search_path=''
as $$
declare artisan public.project_artisans; actor public.organization_memberships; existing public.artisan_work_entries; created public.artisan_work_entries;
begin
  select * into artisan from public.project_artisans where id=_artisan_id and active for share;
  if not found then raise exception 'Artisan unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid() and organization_id=artisan.organization_id
    and status='active';
  if not found or not (actor.role in ('super_admin','project_manager') or public.has_project_role(artisan.project_id,array['site_manager','site_engineer']::text[])) then raise exception 'Not assigned to record this work'; end if;
  if _idempotency_key is null then raise exception 'Idempotency key required'; end if;
  select * into existing from public.artisan_work_entries where idempotency_key=_idempotency_key;
  if found then
    if existing.artisan_id=_artisan_id and existing.work_date=_work_date and existing.description=trim(_description)
      and existing.units=_units and existing.recorded_by=actor.id then return existing; end if;
    raise exception 'Idempotency key already used';
  end if;
  if _work_date is null or _units is null or _units<=0 or _units>1000000
    or length(trim(coalesce(_description,''))) not between 3 and 1000 then raise exception 'Invalid work entry'; end if;
  insert into public.artisan_work_entries(organization_id,project_id,artisan_id,work_date,description,units,rate_ngn,recorded_by,idempotency_key)
    values(artisan.organization_id,artisan.project_id,_artisan_id,_work_date,trim(_description),_units,artisan.rate_ngn,actor.id,_idempotency_key)
    returning * into created;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(created.organization_id,created.project_id,actor.id,'artisan_work_entry',created.id,'recorded',to_jsonb(created));
  return created;
end;$$;
