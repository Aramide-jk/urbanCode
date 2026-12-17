-- Private object storage for site report photos.
-- The metadata row is created before upload so Storage RLS can bind an object
-- to an assigned draft report and the report's own photo UUID.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'site-photos',
  'site-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy site_photos_insert_assigned_draft
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'site-photos'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and exists (
    select 1
    from public.daily_report_photos p
    join public.daily_reports r on r.id = p.report_id
    join public.organization_memberships m on m.id = p.uploaded_by
    where p.storage_path = storage.objects.name
      and p.report_id::text = split_part(storage.objects.name, '/', 1)
      and p.id::text = split_part(storage.objects.name, '/', 2)
      and p.content_type in ('image/jpeg', 'image/png', 'image/webp')
      and p.visibility_status = 'pending_review'
      and r.status = 'draft'
      and r.author_membership_id = p.uploaded_by
      and m.user_id = auth.uid()
      and m.status = 'active'
      and public.can_submit_project_report(r.project_id)
  )
);

-- The metadata SELECT policy on daily_report_photos is intentionally relied on
-- here as an invoker: only users who can read that photo row can read its object.
create policy site_photos_select_visible_metadata
on storage.objects
for select
to authenticated
using (
  bucket_id = 'site-photos'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and exists (
    select 1
    from public.daily_report_photos p
    where p.storage_path = storage.objects.name
      and p.report_id::text = split_part(storage.objects.name, '/', 1)
      and p.id::text = split_part(storage.objects.name, '/', 2)
  )
);

create policy site_photos_delete_own_draft
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'site-photos'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and exists (
    select 1
    from public.daily_report_photos p
    join public.daily_reports r on r.id = p.report_id
    join public.organization_memberships m on m.id = p.uploaded_by
    where p.storage_path = storage.objects.name
      and p.report_id::text = split_part(storage.objects.name, '/', 1)
      and p.id::text = split_part(storage.objects.name, '/', 2)
      and p.visibility_status = 'pending_review'
      and r.status = 'draft'
      and r.author_membership_id = p.uploaded_by
      and m.user_id = auth.uid()
      and m.status = 'active'
      and public.can_submit_project_report(r.project_id)
  )
);

-- No UPDATE policy is created. Storage upserts/overwrites therefore fail for
-- authenticated users; new photo bytes require a new metadata/object identity.

create or replace function public.require_uploaded_site_photos_before_report_submit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The status UPDATE already holds this row, but explicitly locking here keeps
  -- the serialization contract visible and protects this guard if its caller changes.
  perform 1 from public.daily_reports where id = new.id for update;
  if old.status = 'draft' and new.status = 'pending_review' and exists (
    select 1
    from public.daily_report_photos p
    where p.report_id = new.id
      and (
        p.storage_path <> p.report_id::text || '/' || p.id::text
        or p.content_type not in ('image/jpeg', 'image/png', 'image/webp')
        or not exists (
          select 1
          from storage.objects o
          where o.bucket_id = 'site-photos'
            and o.name = p.storage_path
            and o.metadata ->> 'mimetype' = p.content_type
        )
      )
  ) then
    raise exception using errcode = '23514', message = 'Site photos must finish uploading before this report can be submitted';
  end if;
  return new;
end;
$$;

revoke execute on function public.require_uploaded_site_photos_before_report_submit()
  from public, anon, authenticated, service_role;

drop trigger if exists require_uploaded_site_photos_before_report_submit on public.daily_reports;
create trigger require_uploaded_site_photos_before_report_submit
  before update of status on public.daily_reports
  for each row execute function public.require_uploaded_site_photos_before_report_submit();

create or replace function public.guard_site_photo_metadata_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_id uuid;
  photo_report public.daily_reports;
  photo_uploader uuid;
  photo_path text;
  photo_id uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'A signed-in report author is required';
  end if;

  if tg_op = 'INSERT' then
    report_id := new.report_id;
    photo_uploader := new.uploaded_by;
    photo_path := new.storage_path;
    photo_id := new.id;
  else
    report_id := old.report_id;
    photo_uploader := old.uploaded_by;
    photo_path := old.storage_path;
    photo_id := old.id;
  end if;

  select * into photo_report
  from public.daily_reports r
  where r.id = report_id
  for update;
  if not found or photo_report.status <> 'draft' then
    raise exception using errcode = '55000', message = 'Photos can only be changed while the report is a draft';
  end if;
  if photo_path <> report_id::text || '/' || photo_id::text
    or photo_uploader <> photo_report.author_membership_id
    or not exists (
      select 1 from public.organization_memberships m
      where m.id = photo_uploader
        and m.organization_id = photo_report.organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
    )
    or not public.can_submit_project_report(photo_report.project_id) then
    raise exception using errcode = '42501', message = 'Only the assigned report author can change these draft photos';
  end if;

  if tg_op = 'INSERT' then
    if new.visibility_status <> 'pending_review'
      or new.content_type not in ('image/jpeg', 'image/png', 'image/webp')
      or new.byte_size > 8388608 then
      raise exception using errcode = '22023', message = 'Photo must be JPEG, PNG, or WebP and no larger than 8 MB';
    end if;
    return new;
  end if;

  if old.visibility_status <> 'pending_review' then
    raise exception using errcode = '55000', message = 'Only pending draft photos can be deleted';
  end if;
  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'site-photos' and o.name = photo_path
  ) then
    raise exception using errcode = '55000', message = 'Delete the stored photo object before deleting its metadata';
  end if;
  return old;
end;
$$;

revoke execute on function public.guard_site_photo_metadata_mutation()
  from public, anon, authenticated, service_role;

drop trigger if exists guard_site_photo_metadata_insert on public.daily_report_photos;
create trigger guard_site_photo_metadata_insert
  before insert on public.daily_report_photos
  for each row execute function public.guard_site_photo_metadata_mutation();
drop trigger if exists guard_site_photo_metadata_delete on public.daily_report_photos;
create trigger guard_site_photo_metadata_delete
  before delete on public.daily_report_photos
  for each row execute function public.guard_site_photo_metadata_mutation();

create or replace function public.guard_site_photo_object_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo public.daily_report_photos;
  photo_report public.daily_reports;
  photo_uuid uuid;
  photo_report_uuid uuid;
begin
  if new.bucket_id is distinct from 'site-photos' then return new; end if;
  if auth.uid() is null
    or new.name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '42501', message = 'A valid assigned draft photo is required';
  end if;

  select * into photo
  from public.daily_report_photos p
  where p.storage_path = new.name
    and p.report_id::text = split_part(new.name, '/', 1)
    and p.id::text = split_part(new.name, '/', 2);
  if not found then
    raise exception using errcode = '42501', message = 'A matching photo record is required before upload';
  end if;
  photo_uuid := photo.id;
  photo_report_uuid := photo.report_id;
  select * into photo_report
  from public.daily_reports r
  where r.id = photo_report_uuid
  for update;
  if not found or photo_report.status <> 'draft' then
    raise exception using errcode = '55000', message = 'Photos can only be uploaded while the report is a draft';
  end if;
  -- Re-read and lock metadata after the parent lock. A concurrent metadata
  -- delete may have won while this upload was waiting on the report row.
  select * into photo
  from public.daily_report_photos p
  where p.id = photo_uuid
    and p.report_id = photo_report_uuid
    and p.storage_path = new.name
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
      where m.id = photo.uploaded_by
        and m.organization_id = photo_report.organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
    )
    or not public.can_submit_project_report(photo_report.project_id) then
    raise exception using errcode = '42501', message = 'Only the assigned report author can upload this draft photo';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_site_photo_object_insert()
  from public, anon, authenticated, service_role;

drop trigger if exists guard_site_photo_object_insert on storage.objects;
create trigger guard_site_photo_object_insert
  before insert on storage.objects
  for each row execute function public.guard_site_photo_object_insert();

create or replace function public.guard_site_photo_object_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  photo public.daily_report_photos;
  photo_report public.daily_reports;
begin
  if old.bucket_id is distinct from 'site-photos' then return old; end if;
  if auth.uid() is null
    or old.name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '42501', message = 'Only an owned draft site photo can be deleted';
  end if;

  select * into photo
  from public.daily_report_photos p
  where p.storage_path = old.name
    and p.report_id::text = split_part(old.name, '/', 1)
    and p.id::text = split_part(old.name, '/', 2);
  if not found then
    raise exception using errcode = '42501', message = 'Photo object has no matching metadata and cannot be deleted here';
  end if;
  select * into photo_report
  from public.daily_reports r
  where r.id = photo.report_id
  for update;
  if not found or photo_report.status <> 'draft' then
    raise exception using errcode = '55000', message = 'Photo objects cannot be deleted after report submission';
  end if;
  if photo.visibility_status <> 'pending_review'
    or photo.uploaded_by <> photo_report.author_membership_id
    or not exists (
      select 1 from public.organization_memberships m
      where m.id = photo.uploaded_by
        and m.organization_id = photo_report.organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
    )
    or not public.can_submit_project_report(photo_report.project_id) then
    raise exception using errcode = '42501', message = 'Only the assigned report author can delete this draft photo';
  end if;
  return old;
end;
$$;

revoke execute on function public.guard_site_photo_object_delete()
  from public, anon, authenticated, service_role;

drop trigger if exists guard_site_photo_object_delete on storage.objects;
create trigger guard_site_photo_object_delete
  before delete on storage.objects
  for each row execute function public.guard_site_photo_object_delete();

-- Rollback: drop the trigger and trigger function, then drop the three
-- site_photos_* Storage policies and delete the site-photos bucket.
-- Also drop guard_site_photo_metadata_insert/delete, guard_site_photo_object_insert/delete,
-- then their matching public.guard_site_photo_* functions.
