-- Hmm 0044: Safe Deal rooms. A deal room is a private chat between two people (the creator and one person who enters the
-- invite token) with a Hmm administrator added automatically as a mediator/witness.
-- NO MONEY is held or moved by the app (no escrow): the administrator can read the chat and help settle a dispute, nothing more.
-- Messages cannot be edited or deleted by anyone, so the record stays intact. Idempotent.
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  terms text not null default '' check (char_length(terms) <= 2000),
  amount_note text check (amount_note is null or char_length(amount_note) <= 60),
  token text not null unique,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists deals_creator_idx on public.deals (creator_id, created_at desc);

create table if not exists public.deal_members (
  deal_id uuid not null references public.deals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('creator', 'party', 'admin')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (deal_id, user_id)
);
create index if not exists deal_members_user_idx on public.deal_members (user_id, joined_at desc);

create table if not exists public.deal_messages (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'system')),
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists deal_messages_deal_idx on public.deal_messages (deal_id, created_at);

create table if not exists public.deal_attempts (
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists deal_attempts_idx on public.deal_attempts (user_id, created_at desc);

alter table public.deals enable row level security;
alter table public.deal_members enable row level security;
alter table public.deal_messages enable row level security;
alter table public.deal_attempts enable row level security;
revoke all on public.deals, public.deal_members, public.deal_messages, public.deal_attempts from anon, authenticated;
grant select on public.deals, public.deal_members to authenticated;
grant select, insert on public.deal_messages to authenticated;

create or replace function public.is_deal_member(p_deal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.deal_members where deal_id = p_deal and user_id = auth.uid());
$$;
revoke execute on function public.is_deal_member(uuid) from public, anon;
grant execute on function public.is_deal_member(uuid) to authenticated;

drop policy if exists deals_select on public.deals;
create policy deals_select on public.deals for select to authenticated using (public.is_deal_member(id));
drop policy if exists deal_members_select on public.deal_members;
create policy deal_members_select on public.deal_members for select to authenticated using (public.is_deal_member(deal_id));
drop policy if exists deal_messages_select on public.deal_messages;
create policy deal_messages_select on public.deal_messages for select to authenticated using (public.is_deal_member(deal_id));
drop policy if exists deal_messages_insert on public.deal_messages;
create policy deal_messages_insert on public.deal_messages for insert to authenticated
  with check (
    sender_id = auth.uid() and kind = 'text' and public.is_deal_member(deal_id)
    and exists (select 1 from public.deals d where d.id = deal_id and d.status = 'open')
  );

create or replace function public.deal_say(p_deal uuid, p_text text) returns void
language sql security definer set search_path = public as $$
  insert into public.deal_messages (deal_id, sender_id, kind, content) values (p_deal, null, 'system', p_text);
$$;
revoke execute on function public.deal_say(uuid, text) from public, anon, authenticated;

create or replace function public.make_deal_token() returns text
language plpgsql volatile security definer set search_path = public as $$
declare alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea; t text; i int;
begin
  loop
    b := uuid_send(gen_random_uuid());
    t := '';
    for i in 0..9 loop
      t := t || substr(alphabet, (get_byte(b, case when i < 6 then i else i + 3 end) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.deals where token = t);
  end loop;
  return t;
end $$;
revoke execute on function public.make_deal_token() from public, anon, authenticated;

create or replace function public.create_deal(p_title text, p_terms text default '', p_amount text default null)
returns table (id uuid, token text)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d uuid; t text; uname text; a record;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  if (select count(*) from public.deals x where x.creator_id = me and x.status = 'open') >= 10 then
    raise exception 'You already have 10 open deals. Close one first.';
  end if;
  t := public.make_deal_token();
  insert into public.deals (creator_id, title, terms, amount_note, token)
    values (me, btrim(p_title), coalesce(btrim(p_terms), ''), nullif(btrim(coalesce(p_amount, '')), ''), t) returning deals.id into d;
  insert into public.deal_members (deal_id, user_id, role) values (d, me, 'creator');
  select username into uname from public.profiles where profiles.id = me;
  perform public.deal_say(d, 'Safe Deal created by @' || uname || '. Share the invite token with the other person.');
  for a in select ap.user_id, pr.username from public.app_admins ap join public.profiles pr on pr.id = ap.user_id where ap.user_id <> me loop
    insert into public.deal_members (deal_id, user_id, role) values (d, a.user_id, 'admin') on conflict do nothing;
    perform public.deal_say(d, 'Hmm admin @' || a.username || ' joined as mediator.');
  end loop;
  perform public.deal_say(d, 'Reminder: Hmm does not hold or move money. The admin can read this chat and help in a dispute, but cannot guarantee payment or delivery.');
  return query select d, t;
end $$;
revoke execute on function public.create_deal(text, text, text) from public, anon;
grant execute on function public.create_deal(text, text, text) to authenticated;

create or replace function public.join_deal(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d public.deals; uname text; parties int;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  delete from public.deal_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.deal_attempts where user_id = me and created_at > now() - interval '15 minutes') >= 10 then
    raise exception 'Too many tries. Please wait a few minutes.';
  end if;
  insert into public.deal_attempts (user_id) values (me);
  select * into d from public.deals where token = upper(btrim(coalesce(p_token, ''))) and status = 'open';
  if not found or public.is_blocked_between(me, d.creator_id) then raise exception 'This token is not valid.'; end if;
  if exists (select 1 from public.deal_members where deal_id = d.id and user_id = me) then return d.id; end if;
  select count(*) into parties from public.deal_members where deal_id = d.id and role in ('creator', 'party');
  if parties >= 2 then raise exception 'This token is not valid.'; end if;
  insert into public.deal_members (deal_id, user_id, role) values (d.id, me, 'party');
  select username into uname from public.profiles where id = me;
  perform public.deal_say(d.id, '@' || uname || ' joined the deal.');
  return d.id;
end $$;
revoke execute on function public.join_deal(text) from public, anon;
grant execute on function public.join_deal(text) to authenticated;

create or replace function public.close_deal(p_deal uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; r text;
begin
  select role into r from public.deal_members where deal_id = p_deal and user_id = me;
  if r is null or r = 'party' then raise exception 'Only the deal creator or an admin can close a deal.'; end if;
  update public.deals set status = 'closed', closed_at = now() where id = p_deal and status = 'open';
  if found then
    select username into uname from public.profiles where id = me;
    perform public.deal_say(p_deal, 'Deal closed by @' || uname || '. No more messages can be sent.');
  end if;
end $$;
revoke execute on function public.close_deal(uuid) from public, anon;
grant execute on function public.close_deal(uuid) to authenticated;

create or replace function public.mark_deal_read(p_deal uuid) returns void
language sql security definer set search_path = public as $$
  update public.deal_members set last_read_at = now() where deal_id = p_deal and user_id = auth.uid();
$$;
revoke execute on function public.mark_deal_read(uuid) from public, anon;
grant execute on function public.mark_deal_read(uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.deal_messages; exception when duplicate_object then null; end;
  end if;
end $$;
