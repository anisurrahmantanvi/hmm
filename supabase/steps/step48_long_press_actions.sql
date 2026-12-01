-- Long-press actions: delete a message or a chat for me only, emoji on Safe Deal messages, hide a closed deal from my list.
-- Nothing here removes data for the other person.

create table if not exists public.message_hidden (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.message_hidden enable row level security;
revoke all on public.message_hidden from anon, authenticated;
grant select, delete on public.message_hidden to authenticated;
drop policy if exists message_hidden_select on public.message_hidden;
create policy message_hidden_select on public.message_hidden for select to authenticated using (user_id = auth.uid());
drop policy if exists message_hidden_delete on public.message_hidden;
create policy message_hidden_delete on public.message_hidden for delete to authenticated using (user_id = auth.uid());

create or replace function public.hide_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  select chat_id into c from public.messages where id = p_message;
  if c is null or not public.is_chat_member(c) then raise exception 'Message not found.'; end if;
  insert into public.message_hidden (user_id, message_id) values (me, p_message) on conflict do nothing;
end $$;
revoke execute on function public.hide_message(uuid) from public, anon;
grant execute on function public.hide_message(uuid) to authenticated;

create table if not exists public.chat_cleared (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  chat_id uuid not null references public.chats(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (user_id, chat_id)
);
alter table public.chat_cleared enable row level security;
revoke all on public.chat_cleared from anon, authenticated;
grant select on public.chat_cleared to authenticated;
drop policy if exists chat_cleared_select on public.chat_cleared;
create policy chat_cleared_select on public.chat_cleared for select to authenticated using (user_id = auth.uid());

create or replace function public.clear_chat(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  if not public.is_chat_member(p_chat) then raise exception 'Chat not found.'; end if;
  insert into public.chat_cleared (user_id, chat_id, cleared_at) values (me, p_chat, now())
    on conflict (user_id, chat_id) do update set cleared_at = excluded.cleared_at;
end $$;
revoke execute on function public.clear_chat(uuid) from public, anon;
grant execute on function public.clear_chat(uuid) to authenticated;

-- Emoji on Safe Deal messages (messages themselves stay: they are the record of the deal).
create table if not exists public.deal_message_reactions (
  message_id uuid not null references public.deal_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.deal_message_reactions enable row level security;
revoke all on public.deal_message_reactions from anon, authenticated;
grant select on public.deal_message_reactions to authenticated;
drop policy if exists deal_message_reactions_select on public.deal_message_reactions;
create policy deal_message_reactions_select on public.deal_message_reactions for select to authenticated
  using (exists (select 1 from public.deal_messages m where m.id = message_id and public.is_deal_member(m.deal_id)));

create or replace function public.react_deal_message(p_message uuid, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d uuid; st text;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  select m.deal_id, x.status into d, st from public.deal_messages m join public.deals x on x.id = m.deal_id where m.id = p_message;
  if d is null or not public.is_deal_member(d) then raise exception 'Message not found.'; end if;
  if st <> 'open' then raise exception 'This deal is closed.'; end if;
  if p_emoji is null or btrim(p_emoji) = '' then
    delete from public.deal_message_reactions where message_id = p_message and user_id = me;
  else
    insert into public.deal_message_reactions (message_id, user_id, emoji) values (p_message, me, left(btrim(p_emoji), 16))
      on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;
revoke execute on function public.react_deal_message(uuid, text) from public, anon;
grant execute on function public.react_deal_message(uuid, text) to authenticated;

-- Hide a CLOSED deal from my own list.
create table if not exists public.deal_hidden (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, deal_id)
);
alter table public.deal_hidden enable row level security;
revoke all on public.deal_hidden from anon, authenticated;
grant select on public.deal_hidden to authenticated;
drop policy if exists deal_hidden_select on public.deal_hidden;
create policy deal_hidden_select on public.deal_hidden for select to authenticated using (user_id = auth.uid());

create or replace function public.hide_deal(p_deal uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); st text;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  if not public.is_deal_member(p_deal) then raise exception 'Deal not found.'; end if;
  select status into st from public.deals where id = p_deal;
  if st <> 'closed' then raise exception 'Only a closed deal can be removed from your list.'; end if;
  insert into public.deal_hidden (user_id, deal_id) values (me, p_deal) on conflict do nothing;
end $$;
revoke execute on function public.hide_deal(uuid) from public, anon;
grant execute on function public.hide_deal(uuid) to authenticated;
