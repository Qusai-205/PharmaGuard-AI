-- Run once as Supabase owner after provisioning the runtime role.
create extension if not exists pg_cron;
create table public.daily_stock(
  sku text references public.products(sku) on delete cascade,
  day text not null, available bigint not null check(available>=0),
  min_available bigint not null check(min_available>=0),
  primary key(sku,day)
);
alter table public.daily_stock enable row level security;
revoke all on public.daily_stock from public,anon,authenticated;
grant select on public.daily_stock to pharmaguard_runtime;
create policy runtime_stock_read on public.daily_stock for select to pharmaguard_runtime using(true);
create schema if not exists pharmaguard_private;
revoke all on schema pharmaguard_private from public,anon,authenticated;
create function pharmaguard_private.capture_stock(item text default null)
returns void language sql security definer set search_path='' as $$
  insert into public.daily_stock(sku,day,available,min_available)
  select p.sku,d.local_day,coalesce(sum(b.quantity),0),coalesce(sum(b.quantity),0)
  from public.products p cross join
    (select (statement_timestamp() at time zone 'Asia/Amman')::date::text local_day) d
  left join public.batches b on b.sku=p.sku and b.expiry>=d.local_day
  where item is null or p.sku=item
  group by p.sku,d.local_day
  on conflict(sku,day) do update set available=excluded.available,
    min_available=least(public.daily_stock.min_available,excluded.available);
$$;
create function pharmaguard_private.batch_changed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op <> 'DELETE' then perform pharmaguard_private.capture_stock(new.sku); end if;
  if tg_op='DELETE' or (tg_op='UPDATE' and new.sku<>old.sku) then
    perform pharmaguard_private.capture_stock(old.sku);
  end if;
  return null;
end $$;
revoke all on all functions in schema pharmaguard_private from public,anon,authenticated;
create constraint trigger snapshot_batch after insert or update or delete on public.batches
deferrable initially deferred for each row execute function pharmaguard_private.batch_changed();
select pharmaguard_private.capture_stock();
select cron.schedule('pharmaguard_daily_stock','0 21 * * *','select pharmaguard_private.capture_stock()');
