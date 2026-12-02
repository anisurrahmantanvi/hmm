-- 0054: announcements from the admin ("new feature, check it out") -> in-app card + phone push to everyone.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 180),
  url text check (url is null or (char_length(url) <= 200 and url like '/%')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);
create index if not exists announcements_by_idx on public.announcements (created_by);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to authenticated;
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated using (true);

create or replace function public.admin_broadcast(p_title text, p_body text, p_url text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); nid uuid;
begin
  if me is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  if exists (select 1 from public.announcements where created_by = me and created_at > now() - interval '1 minute') then
    raise exception 'Please wait a minute before sending another announcement.';
  end if;
  insert into public.announcements (title, body, url, created_by)
  values (btrim(p_title), btrim(p_body), nullif(btrim(coalesce(p_url, '')), ''), me) returning id into nid;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (me, 'broadcast', 'announcement', nid, left(btrim(p_title), 100));
  return nid;
end;
$$;
revoke all on function public.admin_broadcast(text, text, text) from public, anon;
grant execute on function public.admin_broadcast(text, text, text) to authenticated;

drop trigger if exists push_on_announcement on public.announcements;
create trigger push_on_announcement after insert on public.announcements
  for each row execute function public.push_notify('announcement');
