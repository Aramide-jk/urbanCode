create table if not exists public.portfolio_projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  slug text not null unique,
  title text not null,
  category text not null check (category in ('Residential','Commercial','Healthcare','Estate','Renovation','Interiors')),
  location text not null,
  year integer not null,
  status_label text not null default 'Project',
  services_delivered text not null,
  description text not null default '',
  hero_image text,
  gallery_images text[] not null default '{}',
  pending_image_removals text[] not null default '{}',
  is_featured boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.portfolio_projects add column if not exists pending_image_removals text[] not null default '{}';
create index if not exists portfolio_published_idx on public.portfolio_projects(is_published,is_featured,created_at desc);
alter table public.portfolio_projects enable row level security;
create policy portfolio_public_read on public.portfolio_projects for select to anon, authenticated using (is_published);
create policy portfolio_admin_read on public.portfolio_projects for select to authenticated using (public.has_org_role(organization_id,array['super_admin','project_manager']));
create policy portfolio_admin_insert on public.portfolio_projects for insert to authenticated with check (public.has_org_role(organization_id,array['super_admin','project_manager']));
create policy portfolio_admin_update on public.portfolio_projects for update to authenticated using (public.has_org_role(organization_id,array['super_admin','project_manager'])) with check (public.has_org_role(organization_id,array['super_admin','project_manager']));
grant select on public.portfolio_projects to anon,authenticated;
grant insert,update on public.portfolio_projects to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('portfolio-drafts','portfolio-drafts',false,10485760,array['image/jpeg','image/png','image/webp']),
       ('portfolio-images','portfolio-images',true,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=excluded.public,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create policy portfolio_images_public_read on storage.objects for select to anon,authenticated using (bucket_id='portfolio-images');
create policy portfolio_images_admin_insert on storage.objects for insert to authenticated with check (
  bucket_id in ('portfolio-drafts','portfolio-images') and exists (
    select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.status='active' and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
create policy portfolio_drafts_admin_read on storage.objects for select to authenticated using (
  bucket_id='portfolio-drafts' and exists (
    select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.status='active' and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
create policy portfolio_images_admin_delete on storage.objects for delete to authenticated using (
  bucket_id='portfolio-images' and exists (
    select 1 from public.organization_memberships m where m.user_id=auth.uid() and m.status='active' and m.role in ('super_admin','project_manager')
      and storage.objects.name like m.organization_id::text || '/%'
  )
);
