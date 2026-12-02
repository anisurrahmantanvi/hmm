-- Moderation: suspend/ban accounts and mark posts as sensitive (adult) content.

create table if not exists public.user_suspensions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text,
  until timestamptz,                 -- null = permanent
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.user_suspensions enable row level security;
revoke all on public.user_suspensions from anon, authenticated;
grant select on public.user_suspensions to authenticated;
drop policy if exists user_suspensions_select_own on public.user_suspensions;
create policy user_suspensions_select_own on public.user_suspensions for select to authenticated using (user_id = auth.uid());

create or replace function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_suspensions s where s.user_id = p_user and (s.until is null or s.until > now()))
$$;
revoke execute on function public.is_suspended(uuid) from public, anon;
grant execute on function public.is_suspended(uuid) to authenticated;

create or replace function public.block_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := nullif(to_jsonb(new) ->> tg_argv[0], '')::uuid;
begin
  if uid is not null and public.is_suspended(uid) then
    raise exception 'Your account is suspended. You can not post, comment or send messages right now.' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t record;
begin
  for t in select * from (values ('posts','author_id'),('comments','author_id'),('messages','sender_id'),('reels','author_id'),('stories','user_id'),('deal_messages','sender_id')) v(tbl, col) loop
    execute format('drop trigger if exists block_suspended_ins on public.%I', t.tbl);
    execute format('create trigger block_suspended_ins before insert on public.%I for each row execute function public.block_suspended(%L)', t.tbl, t.col);
  end loop;
end $$;

create or replace function public.admin_suspend_user(p_user uuid, p_days integer default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'Not allowed.'; end if;
  if p_user = auth.uid() or exists (select 1 from public.app_admins where user_id = p_user) then raise exception 'You can not suspend an admin.'; end if;
  insert into public.user_suspensions (user_id, reason, until, created_by)
    values (p_user, left(p_reason, 300), case when p_days is null then null else now() + make_interval(days => p_days) end, auth.uid())
    on conflict (user_id) do update set reason = excluded.reason, until = excluded.until, created_by = excluded.created_by, created_at = now();
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), 'suspend_user', 'user', p_user, left(coalesce(p_reason, '') || ' (' || coalesce(p_days::text || ' days', 'permanent') || ')', 300));
end $$;

create or replace function public.admin_unsuspend_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'Not allowed.'; end if;
  delete from public.user_suspensions where user_id = p_user;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), 'unsuspend_user', 'user', p_user, null);
end $$;

create or replace function public.admin_suspended_ids() returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'Not allowed.'; end if;
  return query select user_id from public.user_suspensions where until is null or until > now();
end $$;

-- Sensitive (18+) posts: the author can mark it when posting, an admin can mark any post.
alter table public.posts add column if not exists sensitive boolean not null default false;
grant insert (sensitive) on public.posts to authenticated;

create or replace function public.admin_set_sensitive(p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'Not allowed.'; end if;
  update public.posts set sensitive = p_on where id = p_post;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), case when p_on then 'mark_sensitive' else 'unmark_sensitive' end, 'post', p_post, null);
end $$;

revoke execute on function public.admin_suspend_user(uuid, integer, text) from public, anon;
revoke execute on function public.admin_unsuspend_user(uuid) from public, anon;
revoke execute on function public.admin_suspended_ids() from public, anon;
revoke execute on function public.admin_set_sensitive(uuid, boolean) from public, anon;
grant execute on function public.admin_suspend_user(uuid, integer, text) to authenticated;
grant execute on function public.admin_unsuspend_user(uuid) to authenticated;
grant execute on function public.admin_suspended_ids() to authenticated;
grant execute on function public.admin_set_sensitive(uuid, boolean) to authenticated;
