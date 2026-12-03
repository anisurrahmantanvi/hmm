-- 0057: separate daily limit for AI image creation/editing (images cost far more than chat).
alter table public.ai_usage add column if not exists images integer not null default 0;
create or replace function public.ai_take_image_quota(p_user uuid, p_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.ai_usage (user_id, day, count, images) values (p_user, (now() at time zone 'utc')::date, 0, 1)
  on conflict (user_id, day) do update set images = public.ai_usage.images + 1
  where public.ai_usage.images < p_limit
  returning images into n;
  return n is not null;
end;
$$;
revoke all on function public.ai_take_image_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.ai_take_image_quota(uuid, integer) to service_role;
