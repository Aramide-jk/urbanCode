-- Test fixture only. Never apply this to a Supabase project.
-- Supplies the minimum Auth/Storage surface for isolated PostgreSQL SQL checks.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema storage;
create table auth.users (
  id uuid primary key, email text, email_confirmed_at timestamptz,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text not null, metadata jsonb, unique(bucket_id, name)
);
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to authenticated, anon, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
