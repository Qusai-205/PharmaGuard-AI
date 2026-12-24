-- Supabase owner migration. Secrets never returned by the public app.
create extension if not exists pg_net;
create table public.automation_state(id integer primary key, signature text, run_id text, lease_until bigint not null, checked text, error text);
insert into public.automation_state values(1,null,null,0,null,null);
create table public.connector_keys(purpose text primary key,digest text not null);
create table public.pos_sync_state(id integer primary key,sync_id text,captured_at text,received text,rows integer,digest text);
insert into public.pos_sync_state values(1,null,null,null,0,null);
alter table public.automation_state enable row level security;
alter table public.connector_keys enable row level security;
alter table public.pos_sync_state enable row level security;
revoke all on public.automation_state,public.connector_keys,public.pos_sync_state from public,anon,authenticated;
grant select,update on public.automation_state,public.pos_sync_state to pharmaguard_runtime;
grant select on public.connector_keys to pharmaguard_runtime;
create policy automation_runtime on public.automation_state for all to pharmaguard_runtime using(true) with check(true);
create policy sync_runtime on public.pos_sync_state for all to pharmaguard_runtime using(true) with check(true);
create policy key_runtime on public.connector_keys for select to pharmaguard_runtime using(true);
create table pharmaguard_private.connector_secrets(purpose text primary key, secret text not null);
alter table pharmaguard_private.connector_secrets enable row level security;
revoke all on pharmaguard_private.connector_secrets from public,anon,authenticated,pharmaguard_runtime;
insert into pharmaguard_private.connector_secrets
select p,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') from (values ('cron'),('pos')) as x(p);
insert into public.connector_keys select purpose,encode(sha256(convert_to(secret,'UTF8')),'hex') from pharmaguard_private.connector_secrets;
create function pharmaguard_private.trigger_analysis() returns bigint
language sql security definer set search_path='' as $$
  select net.http_post(url:='https://pharmaguard-ai-indol.vercel.app/api/automation/tick',
  headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),
  body:='{}'::jsonb,timeout_milliseconds:=110000)
  from pharmaguard_private.connector_secrets where purpose='cron';
$$;
revoke all on function pharmaguard_private.trigger_analysis() from public,anon,authenticated,pharmaguard_runtime;
