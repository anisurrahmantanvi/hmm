-- 0056: AI scan of new posts for sexual content (Gemini vision, run by the scan-post Edge Function).
-- Explicit -> the post is covered automatically (posts.sensitive) and queued for an admin. Suggestive -> queued only.
-- Nothing is deleted and nobody is suspended automatically: an admin decides.
create table if not exists public.ai_flags (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  verdict text not null check (verdict in ('explicit', 'suggestive', 'blocked')),
  confidence numeric,
  reason text,
  status text not null default 'open' check (status in ('open', 'confirmed', 'cleared')),
  created_at timestamptz not null default now(),
  unique (post_id)
);
create index if not exists ai_flags_status_idx on public.ai_flags (status, created_at desc);
alter table public.ai_flags enable row level security;
revoke all on public.ai_flags from anon, authenticated;

create or replace function public.admin_ai_flags() returns table (id uuid, post_id uuid, verdict text, confidence numeric, reason text, created_at timestamptz, author text, excerpt text, media text)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  return query
    select f.id, f.post_id, f.verdict, f.confidence, f.reason, f.created_at, p.username::text, left(po.content, 160), po.media_urls[1]
    from public.ai_flags f join public.posts po on po.id = f.post_id join public.profiles p on p.id = po.author_id
    where f.status = 'open' order by f.created_at desc limit 50;
end;
$$;
revoke all on function public.admin_ai_flags() from public, anon;
grant execute on function public.admin_ai_flags() to authenticated;

-- action: 'clear' = not a problem (remove the cover), 'confirm' = it is adult content (keep the cover, close the flag)
create or replace function public.admin_resolve_ai_flag(p_flag uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  if p_action not in ('clear', 'confirm') then raise exception 'bad action'; end if;
  update public.ai_flags set status = case when p_action = 'clear' then 'cleared' else 'confirmed' end where id = p_flag returning post_id into pid;
  if pid is null then return; end if;
  update public.posts set sensitive = (p_action = 'confirm') where id = pid;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), 'ai_flag_' || p_action, 'post', pid, null);
end;
$$;
revoke all on function public.admin_resolve_ai_flag(uuid, text) from public, anon;
grant execute on function public.admin_resolve_ai_flag(uuid, text) to authenticated;

-- Ask the Edge Function to scan each new post that has a photo or some text. A failure here never blocks the post.
create or replace function public.scan_post_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare s text;
begin
  if coalesce(cardinality(new.media_urls), 0) = 0 and char_length(coalesce(new.content, '')) < 20 then return new; end if;
  select value into s from public.app_private where key = 'push_secret';
  if s is null or s = '' then return new; end if;
  perform net.http_post(
    url := 'https://hcfehacsfirzwjqqcabb.supabase.co/functions/v1/scan-post',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
    body := jsonb_build_object('id', new.id)
  );
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.scan_post_notify() from public, anon, authenticated;
drop trigger if exists scan_on_post on public.posts;
create trigger scan_on_post after insert on public.posts for each row execute function public.scan_post_notify();
