-- 0059: failed-attempt counter for sign-in by username (used only by the login-username edge function with the service role)
create table if not exists public.login_throttle (
  key text primary key,
  fails int not null default 0,
  first_at timestamptz not null default now()
);
alter table public.login_throttle enable row level security;
revoke all on public.login_throttle from anon, authenticated;
