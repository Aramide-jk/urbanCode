-- Client/team conversation only. Do not write confidential internal notes here.
create table public.project_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, project_id uuid not null,
  author_membership_id uuid not null,
  sender_name text not null,
  body text not null check(length(trim(body)) between 1 and 4000),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  foreign key(project_id,organization_id) references public.projects(id,organization_id) on delete restrict,
  foreign key(author_membership_id,organization_id) references public.organization_memberships(id,organization_id) on delete restrict,
  unique(organization_id,idempotency_key)
);
create index project_messages_project_time on public.project_messages(project_id,created_at desc,id desc);
alter table public.project_messages enable row level security;
create policy project_messages_read_assigned on public.project_messages for select to authenticated
  using(public.can_access_project(project_id));
revoke all on public.project_messages from anon,authenticated;
grant select on public.project_messages to authenticated;

create or replace function public.send_project_message(_project_id uuid,_body text,_idempotency_key uuid)
returns public.project_messages language plpgsql security definer set search_path=''
as $$
declare project_row public.projects; actor public.organization_memberships;
  existing public.project_messages; recorded public.project_messages; display_name text;
begin
  select * into project_row from public.projects where id=_project_id and archived_at is null;
  if not found then raise exception using errcode='P0002',message='Project unavailable'; end if;
  select * into actor from public.organization_memberships where user_id=auth.uid()
    and organization_id=project_row.organization_id and status='active';
  if not found or not public.can_access_project(_project_id) then
    raise exception using errcode='42501',message='Project message access denied';
  end if;
  if _idempotency_key is null or length(trim(coalesce(_body,''))) not between 1 and 4000 then
    raise exception using errcode='22023',message='Invalid project message';
  end if;
  select * into existing from public.project_messages
    where organization_id=project_row.organization_id and idempotency_key=_idempotency_key;
  if found then
    if existing.project_id=_project_id and existing.author_membership_id=actor.id and existing.body=trim(_body) then return existing; end if;
    raise exception using errcode='23505',message='Message request key already used';
  end if;
  select nullif(trim(full_name),'') into display_name from public.profiles where id=actor.user_id;
  insert into public.project_messages(organization_id,project_id,author_membership_id,sender_name,body,idempotency_key)
    values(project_row.organization_id,_project_id,actor.id,coalesce(display_name,'UrbanCode member'),trim(_body),_idempotency_key)
    returning * into recorded;
  insert into public.audit_events(organization_id,project_id,actor_membership_id,entity_type,entity_id,action,after_data)
    values(project_row.organization_id,_project_id,actor.id,'project_message',recorded.id,'sent',
      jsonb_build_object('sender_name',recorded.sender_name,'created_at',recorded.created_at));
  return recorded;
end;$$;
revoke all on function public.send_project_message(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.send_project_message(uuid,text,uuid) to authenticated;
