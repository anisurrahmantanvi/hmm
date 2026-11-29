-- Brand text back to iConnecto in Safe Deal messages. Same logic as 0045-0047; only the wording changes.
create or replace function public.close_deal(p_deal uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; r text;
begin
  select role into r from public.deal_members where deal_id = p_deal and user_id = me;
  if r is distinct from 'admin' then raise exception 'Only an iConnecto admin can close a deal. Ask the admin with @admin.'; end if;
  update public.deals set status = 'closed', closed_at = now() where id = p_deal and status = 'open';
  if found then
    select username into uname from public.profiles where id = me;
    perform public.deal_say(p_deal, 'Deal closed by admin @' || uname || '. No more messages can be sent.');
  end if;
end $$;
revoke execute on function public.close_deal(uuid) from public, anon;
grant execute on function public.close_deal(uuid) to authenticated;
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
    perform public.deal_say(d, 'iConnecto admin @' || a.username || ' joined as mediator.');
    insert into public.deal_messages (deal_id, sender_id, kind, content) values (d, a.user_id, 'text',
      'Welcome! I am the iConnecto admin and I am here as the mediator of this deal. Please keep everything about the deal in this chat. Type @admin if you need help or want the deal closed. Reminder: iConnecto does not hold or move money.');
  end loop;
  perform public.deal_say(d, 'Reminder: iConnecto does not hold or move money. The admin can read this chat and help in a dispute, but cannot guarantee payment or delivery.');
  return query select d, t;
end $$;
revoke execute on function public.create_deal(text, text, text) from public, anon;
grant execute on function public.create_deal(text, text, text) to authenticated;
alter table public.deals add column if not exists listing_id uuid references public.dealsafe_listings(id) on delete set null;
alter table public.deals add column if not exists stage text not null default 'agreed';
do $$ begin
  alter table public.deals add constraint deals_stage_check check (stage in ('agreed','paid','delivered','completed'));
exception when duplicate_object then null; end $$;
create index if not exists deals_listing_idx on public.deals (listing_id) where listing_id is not null;

create or replace function public.start_listing_deal(p_listing uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l public.dealsafe_listings; d uuid; t text; buyer text; seller text; a record; ex uuid; amt text;
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  select * into l from public.dealsafe_listings where id = p_listing and status = 'published';
  if not found or public.is_blocked_between(me, l.seller_id) then raise exception 'This listing is not available.'; end if;
  if l.seller_id = me then raise exception 'You cannot start a Safe Deal on your own listing.'; end if;
  select x.id into ex from public.deals x where x.listing_id = p_listing and x.creator_id = me and x.status = 'open' limit 1;
  if ex is not null then return ex; end if;
  if (select count(*) from public.deals x where x.creator_id = me and x.status = 'open') >= 10 then
    raise exception 'You already have 10 open deals. Close one first.';
  end if;
  amt := case when l.price_paisa > 0 then '৳' || rtrim(to_char(l.price_paisa / 100.0, 'FM999,999,999,990.00'), '.0') else 'Free / ask' end;
  t := public.make_deal_token();
  insert into public.deals (creator_id, title, terms, amount_note, token, listing_id)
    values (me, left(btrim(l.title), 120), 'Safe Deal for the listing "' || left(btrim(l.title), 100) || '". Agree on delivery and payment here.', amt, t, l.id) returning deals.id into d;
  insert into public.deal_members (deal_id, user_id, role) values (d, me, 'creator'), (d, l.seller_id, 'party');
  select username into buyer from public.profiles where profiles.id = me;
  select username into seller from public.profiles where profiles.id = l.seller_id;
  perform public.deal_say(d, 'Safe Deal started by @' || buyer || ' for a listing by @' || seller || '.');
  for a in select ap.user_id, pr.username from public.app_admins ap join public.profiles pr on pr.id = ap.user_id where ap.user_id <> me and ap.user_id <> l.seller_id loop
    insert into public.deal_members (deal_id, user_id, role) values (d, a.user_id, 'admin') on conflict do nothing;
    perform public.deal_say(d, 'iConnecto admin @' || a.username || ' joined as mediator.');
    insert into public.deal_messages (deal_id, sender_id, kind, content) values (d, a.user_id, 'text',
      'Welcome! I am the iConnecto admin and I am here as the mediator of this deal. Please keep everything about the deal in this chat. Type @admin if you need help or want the deal closed. Reminder: iConnecto does not hold or move money.');
  end loop;
  perform public.deal_say(d, 'Reminder: iConnecto does not hold or move money. The admin can read this chat and help in a dispute, but cannot guarantee payment or delivery.');
  return d;
end $$;
revoke execute on function public.start_listing_deal(uuid) from public, anon;
grant execute on function public.start_listing_deal(uuid) to authenticated;

create or replace function public.set_deal_stage(p_deal uuid, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r text; d public.deals; uname text;
begin
  select role into r from public.deal_members where deal_id = p_deal and user_id = me;
  if r is null then raise exception 'You are not part of this deal.'; end if;
  select * into d from public.deals where id = p_deal;
  if d.status <> 'open' then raise exception 'This deal is closed.'; end if;
  select username into uname from public.profiles where id = me;
  if p_stage = 'paid' and d.stage = 'agreed' and r in ('creator', 'party') then
    update public.deals set stage = 'paid' where id = p_deal;
    perform public.deal_say(p_deal, '@' || uname || ' says the payment was sent. iConnecto has not checked this.');
  elsif p_stage = 'delivered' and d.stage in ('agreed', 'paid') and r in ('creator', 'party') then
    update public.deals set stage = 'delivered' where id = p_deal;
    perform public.deal_say(p_deal, '@' || uname || ' says the item or service was delivered. iConnecto has not checked this.');
  elsif p_stage = 'completed' and r = 'admin' then
    update public.deals set stage = 'completed', status = 'closed', closed_at = now() where id = p_deal;
    perform public.deal_say(p_deal, 'Admin @' || uname || ' marked this deal as completed. iConnecto did not handle any money. No more messages can be sent.');
  else
    raise exception 'That step is not available now.';
  end if;
end $$;
revoke execute on function public.set_deal_stage(uuid, text) from public, anon;
grant execute on function public.set_deal_stage(uuid, text) to authenticated;
update public.deal_messages set content = replace(content, 'Hmm', 'iConnecto') where content like '%Hmm%' and (kind = 'system' or sender_id in (select user_id from public.app_admins));
