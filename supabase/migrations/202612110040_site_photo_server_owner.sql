-- Storage is receiving this app's server upload without a user JWT or owner_id.
-- The API authenticates the report author before using a server-only service key.
-- Assign that author as the object owner before the existing guard trigger runs.
-- The guard still verifies the draft, file metadata, active project assignment,
-- and allowed site-reporting role. This trigger alone never authorizes an upload.
create or replace function public.assign_site_photo_server_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.bucket_id is distinct from 'site-photos'
    or new.owner_id is not null
    or auth.uid() is not null
    or coalesce(auth.role(), '') <> 'service_role' then
    return new;
  end if;

  select m.user_id::text into new.owner_id
  from public.daily_report_photos p
  join public.daily_reports r on r.id = p.report_id
  join public.organization_memberships m on m.id = p.uploaded_by
    and m.organization_id = r.organization_id
  join public.project_members pm on pm.membership_id = m.id
    and pm.organization_id = r.organization_id
    and pm.project_id = r.project_id and pm.access_kind = 'employee'
  where p.storage_path = new.name
    and p.report_id::text = split_part(new.name, '/', 1)
    and p.id::text = split_part(new.name, '/', 2)
    and r.status = 'draft' and r.author_membership_id = p.uploaded_by
    and m.status = 'active';
  return new;
end;
$$;
revoke execute on function public.assign_site_photo_server_owner() from public, anon, authenticated, service_role;

drop trigger if exists assign_site_photo_server_owner on storage.objects;
create trigger assign_site_photo_server_owner
  before insert on storage.objects
  for each row execute function public.assign_site_photo_server_owner();
