-- A payment settles verified earned wages. Money paid before it is earned is an advance.
create or replace function public.validate_artisan_payment_balance()
returns trigger language plpgsql security definer set search_path=''
as $$
declare earned numeric; settled numeric;
begin
  if new.cash_kind <> 'payment' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.artisan_id::text,0));
  select coalesce(sum(w.earned_ngn),0) into earned
    from public.artisan_work_entries w where w.artisan_id=new.artisan_id and w.status='verified';
  select coalesce(sum(case when c.cash_kind in ('payment','advance') then c.amount_ngn
    when c.cash_kind='reversal' then -c.amount_ngn else 0 end),0) into settled
    from public.artisan_cash_entries c where c.artisan_id=new.artisan_id;
  if new.amount_ngn > earned-settled then
    raise exception using errcode='23514',message='Payment exceeds verified outstanding wages; record excess as an advance';
  end if;
  return new;
end;$$;
create trigger validate_artisan_payment_before_insert before insert on public.artisan_cash_entries
  for each row execute function public.validate_artisan_payment_balance();
revoke execute on function public.validate_artisan_payment_balance() from public,anon,authenticated;
