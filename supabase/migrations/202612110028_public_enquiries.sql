-- Public website leads are separate from internal project inquiries. No public reads.
create table if not exists public.public_enquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('contact', 'quotation', 'consultation')),
  name text not null,
  email text,
  phone text not null,
  details jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists public_enquiries_recent_email_idx on public.public_enquiries (lower(email), created_at desc);
create index if not exists public_enquiries_recent_phone_idx on public.public_enquiries (phone, created_at desc);
alter table public.public_enquiries enable row level security;
revoke all on public.public_enquiries from anon, authenticated;
grant select on public.public_enquiries to authenticated;

create policy public_enquiries_managers_read on public.public_enquiries for select to authenticated
  using (exists (
    select 1 from public.organization_memberships m
    where m.user_id = auth.uid() and m.status = 'active'
      and m.role in ('super_admin', 'project_manager')
  ));

create or replace function public.submit_public_enquiry(
  _kind text, _name text, _email text, _phone text, _details jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare _id uuid;
begin
  _name := trim(coalesce(_name, ''));
  _email := lower(trim(coalesce(_email, '')));
  _phone := trim(coalesce(_phone, ''));
  if _kind not in ('contact', 'quotation', 'consultation')
     or length(_name) not between 2 and 120
     or length(_phone) not between 7 and 30
     or (_email <> '' and (_email !~ '^[^@ ]+@[^@ ]+\.[^@ ]+$' or length(_email) > 254))
     or _details is null or jsonb_typeof(_details) <> 'object'
     or octet_length(_details::text) > 8000 then
    raise exception 'Invalid public enquiry' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(_phone));
  -- Bound direct RPC calls as well as website submissions.
  if (select count(*) from public.public_enquiries
      where created_at > now() - interval '1 hour'
        and (phone = _phone or (_email <> '' and lower(email) = _email))) >= 3 then
    raise exception 'Too many enquiries' using errcode = 'P0001';
  end if;
  insert into public.public_enquiries(kind, name, email, phone, details)
    values (_kind, _name, nullif(_email, ''), _phone, _details)
    returning id into _id;
  return _id;
end;
$$;
revoke all on function public.submit_public_enquiry(text,text,text,text,jsonb) from public;
grant execute on function public.submit_public_enquiry(text,text,text,text,jsonb) to anon, authenticated;
