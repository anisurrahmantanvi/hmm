-- 0058: defence-in-depth hardening (additive; no data touched)

-- 1) No table-level extras for API roles (TRUNCATE bypasses RLS; TRIGGER/REFERENCES are never needed from the API)
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
-- anon (signed-out) must not have any table privilege; RLS-protected data is for signed-in users only
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 2) Trigger functions are called by the database itself, never through /rest/v1/rpc
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- 3) Future functions in public are not callable by signed-out users unless explicitly granted
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public revoke all on tables from anon;

-- 4) Abuse brake: per-user write-rate limits (generous; service-role/edge-function writes are skipped)
create schema if not exists app_guard;
create or replace function app_guard.rate_limit_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  col text := tg_argv[0];
  max_n int := tg_argv[1]::int;
  win interval := tg_argv[2]::interval;
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then return new; end if;
  if (to_jsonb(new) ->> col)::uuid is distinct from uid then return new; end if;
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - $2', tg_table_schema, tg_table_name, col)
    into n using uid, win;
  if n >= max_n then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Too many requests, please slow down';
  end if;
  return new;
end $$;
revoke all on function app_guard.rate_limit_guard() from public, anon, authenticated;

drop trigger if exists zz_rate_limit on public.posts;
create trigger zz_rate_limit before insert on public.posts for each row execute function app_guard.rate_limit_guard('author_id','20','10 minutes');
drop trigger if exists zz_rate_limit on public.comments;
create trigger zz_rate_limit before insert on public.comments for each row execute function app_guard.rate_limit_guard('author_id','60','10 minutes');
drop trigger if exists zz_rate_limit on public.messages;
create trigger zz_rate_limit before insert on public.messages for each row execute function app_guard.rate_limit_guard('sender_id','90','1 minute');
drop trigger if exists zz_rate_limit on public.reels;
create trigger zz_rate_limit before insert on public.reels for each row execute function app_guard.rate_limit_guard('author_id','10','1 hour');
drop trigger if exists zz_rate_limit on public.stories;
create trigger zz_rate_limit before insert on public.stories for each row execute function app_guard.rate_limit_guard('user_id','30','1 hour');
drop trigger if exists zz_rate_limit on public.reports;
create trigger zz_rate_limit before insert on public.reports for each row execute function app_guard.rate_limit_guard('reporter_id','20','1 hour');
