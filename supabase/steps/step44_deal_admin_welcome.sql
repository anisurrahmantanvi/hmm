-- When an admin is added to a new deal, the admin also posts a welcome message in the chat.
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
    insert into public.deal_messages (deal_id, sender_id, kind, content) values (d, a.user_id, 'text',
      'Welcome! I am the Hmm admin and I am here as the mediator of this deal. Please keep everything about the deal in this chat. Type @admin if you need help or want the deal closed. Reminder: Hmm does not hold or move money.');
  end loop;
  perform public.deal_say(d, 'Reminder: Hmm does not hold or move money. The admin can read this chat and help in a dispute, but cannot guarantee payment or delivery.');
  return query select d, t;
end $$;
revoke execute on function public.create_deal(text, text, text) from public, anon;
grant execute on function public.create_deal(text, text, text) to authenticated;
