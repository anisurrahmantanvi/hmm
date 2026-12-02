-- 0053: push notifications for Safe Deal messages + realtime for deal reactions.
-- Reuses push_notify() (0015): it asks the send-push Edge Function, which now understands kind 'deal'.
drop trigger if exists push_on_deal_message on public.deal_messages;
create trigger push_on_deal_message after insert on public.deal_messages
  for each row execute function public.push_notify('deal');

do $$ begin
  alter publication supabase_realtime add table public.deal_message_reactions;
exception when duplicate_object then null; when undefined_object then null; end $$;
