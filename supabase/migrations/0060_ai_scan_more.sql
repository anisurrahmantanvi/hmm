-- 0060: the AI sexual-content check now also looks at stories, profile photos, cover photos and reel captions.
-- Same rule as for posts: nothing is deleted automatically. A person at the admin panel decides.
alter table public.ai_flags alter column post_id drop not null;
alter table public.ai_flags add column if not exists target_type text not null default 'post';
alter table public.ai_flags add column if not exists target_id uuid;
alter table public.ai_flags add column if not exists media_url text;
update public.ai_flags set target_id = post_id where target_id is null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ai_flags_target_type_check') then
    alter table public.ai_flags add constraint ai_flags_target_type_check check (target_type in ('post', 'story', 'avatar', 'cover', 'reel'));
  end if;
end $$;
create unique index if not exists ai_flags_target_key on public.ai_flags (target_type, target_id);

drop function if exists public.admin_ai_flags();
create function public.admin_ai_flags() returns table (id uuid, post_id uuid, target_type text, target_id uuid, verdict text, confidence numeric, reason text, created_at timestamptz, author text, excerpt text, media text)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  return query
    select f.id, f.post_id, f.target_type, coalesce(f.target_id, f.post_id), f.verdict, f.confidence, f.reason, f.created_at,
      coalesce(pp.username, ps.username, pu.username, pr.username)::text,
      left(coalesce(po.content, st.body, rl.caption), 160),
      coalesce(po.media_urls[1], f.media_url)
    from public.ai_flags f
    left join public.posts po on f.target_type = 'post' and po.id = f.post_id
    left join public.profiles pp on pp.id = po.author_id
    left join public.stories st on f.target_type = 'story' and st.id = f.target_id
    left join public.profiles ps on ps.id = st.user_id
    left join public.profiles pu on f.target_type in ('avatar', 'cover') and pu.id = f.target_id
    left join public.reels rl on f.target_type = 'reel' and rl.id = f.target_id
    left join public.profiles pr on pr.id = rl.author_id
    where f.status = 'open' order by f.created_at desc limit 50;
end;
$$;
revoke all on function public.admin_ai_flags() from public, anon;
grant execute on function public.admin_ai_flags() to authenticated;

-- 'clear' = not a problem. 'confirm' = it is adult content: post/reel keep or get the cover, a story is deleted, a profile or cover photo is removed.
create or replace function public.admin_resolve_ai_flag(p_flag uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare t text; tid uuid;
begin
  if auth.uid() is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  if p_action not in ('clear', 'confirm') then raise exception 'bad action'; end if;
  update public.ai_flags set status = case when p_action = 'clear' then 'cleared' else 'confirmed' end
    where id = p_flag returning target_type, coalesce(target_id, post_id) into t, tid;
  if tid is null then return; end if;
  if t = 'post' then update public.posts set sensitive = (p_action = 'confirm') where id = tid;
  elsif t = 'reel' then update public.reels set sensitive = (p_action = 'confirm') where id = tid;
  elsif p_action = 'confirm' then
    if t = 'story' then delete from public.stories where id = tid;
    elsif t = 'avatar' then update public.profiles set avatar_url = null where id = tid;
    elsif t = 'cover' then update public.profiles set cover_url = null where id = tid;
    end if;
  end if;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), 'ai_flag_' || p_action, t, tid, null);
end;
$$;
revoke all on function public.admin_resolve_ai_flag(uuid, text) from public, anon;
grant execute on function public.admin_resolve_ai_flag(uuid, text) to authenticated;

-- Ask the scan-post Edge Function to look at new content. A failure here never blocks the person.
create or replace function public.scan_target_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare s text; kind text := tg_argv[0]; tid uuid; ok boolean := false;
begin
  if kind = 'story' then ok := new.image_url is not null or char_length(coalesce(new.body, '')) >= 20; tid := new.id;
  elsif kind = 'reel' then ok := char_length(coalesce(new.caption, '')) >= 20; tid := new.id;
  elsif kind = 'avatar' then ok := new.avatar_url is not null and new.avatar_url is distinct from old.avatar_url; tid := new.id;
  elsif kind = 'cover' then ok := new.cover_url is not null and new.cover_url is distinct from old.cover_url; tid := new.id;
  end if;
  if not ok then return new; end if;
  select value into s from public.app_private where key = 'push_secret';
  if s is null or s = '' then return new; end if;
  perform net.http_post(
    url := 'https://hcfehacsfirzwjqqcabb.supabase.co/functions/v1/scan-post',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s),
    body := jsonb_build_object('id', tid, 'type', kind)
  );
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.scan_target_notify() from public, anon, authenticated;

drop trigger if exists scan_on_story on public.stories;
create trigger scan_on_story after insert on public.stories for each row execute function public.scan_target_notify('story');
drop trigger if exists scan_on_reel on public.reels;
create trigger scan_on_reel after insert on public.reels for each row execute function public.scan_target_notify('reel');
drop trigger if exists scan_on_avatar on public.profiles;
create trigger scan_on_avatar after update of avatar_url on public.profiles for each row execute function public.scan_target_notify('avatar');
drop trigger if exists scan_on_cover on public.profiles;
create trigger scan_on_cover after update of cover_url on public.profiles for each row execute function public.scan_target_notify('cover');
