-- 0055: 18+ flag for reels (author ticks it when uploading; shown behind a cover, like posts).
alter table public.reels add column if not exists sensitive boolean not null default false;
grant select (sensitive), insert (sensitive) on public.reels to authenticated;
create or replace function public.admin_set_reel_sensitive(p_reel uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_app_admin() then raise exception 'admins only'; end if;
  update public.reels set sensitive = p_on where id = p_reel;
  insert into public.admin_log (admin_id, action, target_type, target_id, note) values (auth.uid(), case when p_on then 'mark_sensitive' else 'unmark_sensitive' end, 'reel', p_reel, null);
end;
$$;
revoke all on function public.admin_set_reel_sensitive(uuid, boolean) from public, anon;
grant execute on function public.admin_set_reel_sensitive(uuid, boolean) to authenticated;
