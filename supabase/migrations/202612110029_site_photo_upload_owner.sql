-- Storage may execute its database insert without the request JWT claims that
-- PostgREST exposed during the preceding photo-metadata insert. Storage sets
-- owner_id from the authenticated upload token; validate that owner explicitly.
create or replace function public.guard_site_photo_object_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  photo public.daily_report_photos;
  photo_report public.daily_reports;
  uploader_id uuid;
begin
  if new.bucket_id is distinct from 'site-photos' then return new; end if;
  if new.name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '42501', message = 'A valid assigned draft photo is required';
  end if;
  if auth.uid() is not null and new.owner_id is not null and auth.uid()::text <> new.owner_id then
    raise exception using errcode = '42501', message = 'Photo owner does not match the signed-in user';
  end if;
  if coalesce(auth.uid()::text, new.owner_id, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '42501', message = 'A signed-in photo owner is required';
  end if;
  uploader_id := coalesce(auth.uid()::text, new.owner_id)::uuid;

  select * into photo from public.daily_report_photos p
  where p.storage_path = new.name
    and p.report_id::text = split_part(new.name, '/', 1)
    and p.id::text = split_part(new.name, '/', 2);
  if not found then
    raise exception using errcode = '42501', message = 'A matching photo record is required before upload';
  end if;
  select * into photo_report from public.daily_reports r
  where r.id = photo.report_id for update;
  if not found or photo_report.status <> 'draft' then
    raise exception using errcode = '55000', message = 'Photos can only be uploaded while the report is a draft';
  end if;
  perform 1 from public.daily_report_photos p
  where p.id = photo.id and p.report_id = photo_report.id and p.storage_path = new.name
  for key share;
  if not found then
    raise exception using errcode = '42501', message = 'Photo metadata was removed before upload';
  end if;
  if photo.visibility_status <> 'pending_review'
    or photo.content_type not in ('image/jpeg', 'image/png', 'image/webp')
    or photo.byte_size > 8388608
    or photo.uploaded_by <> photo_report.author_membership_id
    or new.metadata ->> 'mimetype' is distinct from photo.content_type
    or not exists (
      select 1 from public.organization_memberships m
      join public.project_members pm on pm.membership_id = m.id
        and pm.project_id = photo_report.project_id and pm.access_kind = 'employee'
      where m.id = photo.uploaded_by
        and m.organization_id = photo_report.organization_id
        and m.user_id = uploader_id and m.status = 'active'
        and m.role in ('super_admin','project_manager','site_manager','site_engineer')
    ) then
    raise exception using errcode = '42501', message = 'Only the assigned report author can upload this draft photo';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_site_photo_object_insert() from public, anon, authenticated, service_role;

-- Mirror the trigger rule in Storage RLS. A Storage write may expose the
-- uploader through owner_id even if request JWT claims are absent in SQL.
create or replace function public.can_upload_site_photo_object(_path text, _owner_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.daily_report_photos p
    join public.daily_reports r on r.id = p.report_id
    join public.organization_memberships m on m.id = p.uploaded_by
    join public.project_members pm on pm.membership_id = m.id
      and pm.project_id = r.project_id and pm.access_kind = 'employee'
    where p.storage_path = _path
      and p.report_id::text = split_part(_path, '/', 1)
      and p.id::text = split_part(_path, '/', 2)
      and p.visibility_status = 'pending_review'
      and p.content_type in ('image/jpeg','image/png','image/webp')
      and r.status = 'draft' and r.author_membership_id = p.uploaded_by
      and m.organization_id = r.organization_id and m.status = 'active'
      and m.user_id::text = _owner_id
      and m.role in ('super_admin','project_manager','site_manager','site_engineer')
  );
$$;
revoke execute on function public.can_upload_site_photo_object(text,text) from public, anon;
grant execute on function public.can_upload_site_photo_object(text,text) to authenticated;

drop policy if exists site_photos_insert_assigned_draft_owner on storage.objects;
create policy site_photos_insert_assigned_draft_owner
on storage.objects for insert to authenticated with check (
  bucket_id = 'site-photos'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and owner_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (auth.uid() is null or auth.uid()::text = owner_id)
  and public.can_upload_site_photo_object(name,owner_id)
);
