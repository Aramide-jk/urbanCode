-- Safe to apply whether migration 026 was already run or is being installed now.
alter table public.portfolio_projects
  add column if not exists pending_image_removals text[] not null default '{}';

drop policy if exists portfolio_images_admin_insert on storage.objects;
create policy portfolio_images_admin_insert on storage.objects for insert to authenticated with check (
  bucket_id in ('portfolio-drafts','portfolio-images') and exists (
    select 1 from public.organization_memberships m
    where m.user_id=auth.uid() and m.status='active'
      and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
drop policy if exists portfolio_drafts_admin_read on storage.objects;
create policy portfolio_drafts_admin_read on storage.objects for select to authenticated using (
  bucket_id='portfolio-drafts' and exists (
    select 1 from public.organization_memberships m
    where m.user_id=auth.uid() and m.status='active'
      and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
drop policy if exists portfolio_images_admin_delete on storage.objects;
create policy portfolio_images_admin_delete on storage.objects for delete to authenticated using (
  bucket_id='portfolio-images' and exists (
    select 1 from public.organization_memberships m
    where m.user_id=auth.uid() and m.status='active'
      and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
