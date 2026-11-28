-- Only a Hmm admin can close a Safe Deal. Users ask for it by mentioning @admin in the chat.
create or replace function public.close_deal(p_deal uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; r text;
begin
  select role into r from public.deal_members where deal_id = p_deal and user_id = me;
  if r is distinct from 'admin' then raise exception 'Only a Hmm admin can close a deal. Ask the admin with @admin.'; end if;
  update public.deals set status = 'closed', closed_at = now() where id = p_deal and status = 'open';
  if found then
    select username into uname from public.profiles where id = me;
    perform public.deal_say(p_deal, 'Deal closed by admin @' || uname || '. No more messages can be sent.');
  end if;
end $$;
revoke execute on function public.close_deal(uuid) from public, anon;
grant execute on function public.close_deal(uuid) to authenticated;
