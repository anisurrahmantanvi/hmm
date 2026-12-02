-- 0052: security + performance hardening (additive, behaviour-preserving)

-- 1) Trigger-only SECURITY DEFINER functions must not be callable via /rest/v1/rpc.
--    Triggers fire regardless of EXECUTE privilege, so this is safe.
do $$
declare f text;
begin
  foreach f in array array['block_suspended','call_sessions_log','friends_cleanup_on_block','login_events_prune',
    'messages_set_expiry','page_follow_count','page_notify_comment','page_notify_follow','page_notify_like',
    'profiles_private_off','reel_counts'] loop
    execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
  end loop;
end $$;

-- 2) Pin search_path on the 3 mutable functions.
alter function public.touch_updated_at() set search_path = public;
alter function public.dealsafe_touch_updated() set search_path = public;
alter function public._ic_add_constraint(regclass, text, text) set search_path = public;

-- 3) RLS: wrap auth.uid()/auth.role() in (select ...) so it is evaluated once per query, not per row.
do $$
declare r record; u text; w text; sql text;
begin
  for r in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname='public' loop
    u := case when r.qual is null then null
         else regexp_replace(r.qual, '(?<!select )auth\.(uid|role)\(\)', '(select auth.\1())', 'gi') end;
    w := case when r.with_check is null then null
         else regexp_replace(r.with_check, '(?<!select )auth\.(uid|role)\(\)', '(select auth.\1())', 'gi') end;
    if u is distinct from r.qual or w is distinct from r.with_check then
      sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
      if u is not null then sql := sql || ' using (' || u || ')'; end if;
      if w is not null then sql := sql || ' with check (' || w || ')'; end if;
      execute sql;
    end if;
  end loop;
end $$;

-- 4) Index every foreign key that has no covering index.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname,
           (select string_agg(quote_ident(a.attname), ',' order by k.ord)
              from unnest(c.conkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum) cols
    from pg_constraint c
    join pg_namespace n on n.oid=c.connamespace
    where c.contype='f' and n.nspname='public'
      and not exists (select 1 from pg_index i where i.indrelid=c.conrelid
            and (i.indkey::int2[])[0:cardinality(c.conkey)-1] = c.conkey)
  loop
    execute format('create index if not exists %I on %s (%s)', 'idx_fk_'||left(r.conname,50), r.tbl, r.cols);
  end loop;
end $$;
