import { supabase } from '@/lib/supabase'
import { PROFILE_LITE } from '@/lib/api'
import type { ProfileLite } from '@/types/db'

export interface Deal { id: string; creator_id: string; title: string; terms: string; amount_note: string | null; token: string; status: 'open' | 'closed'; stage: 'agreed' | 'paid' | 'delivered' | 'completed'; listing_id: string | null; created_at: string; closed_at: string | null }
export interface DealMember { user_id: string; role: 'creator' | 'party' | 'admin'; last_read_at: string; profile: ProfileLite | null }
export interface DealMessage { id: string; deal_id: string; sender_id: string | null; kind: 'text' | 'system'; content: string; created_at: string }
export interface DealRow extends Deal { members: DealMember[] }

const MEMBER_SEL = `user_id, role, last_read_at, profile:profiles!user_id(${PROFILE_LITE})`

export async function createDeal(title: string, terms: string, amount: string): Promise<{ id: string; token: string }> {
  const { data, error } = await supabase.rpc('create_deal', { p_title: title, p_terms: terms, p_amount: amount || null })
  if (error) throw new Error(error.message)
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string }
  return row
}
export async function joinDeal(token: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_deal', { p_token: token })
  if (error) throw new Error(error.message)
  return data as string
}
export async function startListingDeal(listingId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_listing_deal', { p_listing: listingId })
  if (error) throw new Error(error.message)
  return data as string
}
export async function setDealStage(id: string, stage: 'paid' | 'delivered' | 'completed'): Promise<void> {
  const { error } = await supabase.rpc('set_deal_stage', { p_deal: id, p_stage: stage })
  if (error) throw new Error(error.message)
}
export async function closeDeal(id: string): Promise<void> {
  const { error } = await supabase.rpc('close_deal', { p_deal: id })
  if (error) throw new Error(error.message)
}
export function markDealRead(id: string): void { void supabase.rpc('mark_deal_read', { p_deal: id }) }

export async function listMyDeals(): Promise<DealRow[]> {
  const { data, error } = await supabase.from('deals').select(`*, members:deal_members(${MEMBER_SEL})`).order('created_at', { ascending: false }).limit(100)
  if (error) throw new Error(error.message)
  const hid = await supabase.from('deal_hidden').select('deal_id')
  const hidden = new Set(((hid.data ?? []) as { deal_id: string }[]).map((r) => r.deal_id))
  return ((data ?? []) as unknown as DealRow[]).filter((d) => !hidden.has(d.id))
}
export async function hideDeal(id: string): Promise<void> {
  const { error } = await supabase.rpc('hide_deal', { p_deal: id })
  if (error) throw new Error(error.message)
}
export interface DealReaction { message_id: string; user_id: string; emoji: string }
export async function listDealReactions(ids: string[]): Promise<DealReaction[]> {
  if (!ids.length) return []
  const { data, error } = await supabase.from('deal_message_reactions').select('message_id, user_id, emoji').in('message_id', ids.slice(0, 500))
  return error || !data ? [] : (data as DealReaction[])
}
export async function reactDealMessage(id: string, emoji: string | null): Promise<void> {
  const { error } = await supabase.rpc('react_deal_message', { p_message: id, p_emoji: emoji })
  if (error) throw new Error(error.message)
}
export async function getDeal(id: string): Promise<DealRow | null> {
  const { data, error } = await supabase.from('deals').select(`*, members:deal_members(${MEMBER_SEL})`).eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as unknown as DealRow) ?? null
}
export async function listDealMessages(id: string): Promise<DealMessage[]> {
  const { data, error } = await supabase.from('deal_messages').select('*').eq('deal_id', id).order('created_at', { ascending: true }).limit(500)
  if (error) throw new Error(error.message)
  return (data ?? []) as DealMessage[]
}
export async function sendDealMessage(dealId: string, content: string): Promise<void> {
  const { data: sess } = await supabase.auth.getSession()
  const uid = sess.session?.user.id
  if (!uid) throw new Error('Please sign in again.')
  const { error } = await supabase.from('deal_messages').insert({ deal_id: dealId, sender_id: uid, content: content.trim(), kind: 'text' })
  if (error) throw new Error(error.message)
}
export function subscribeDeal(dealId: string, onMessage: (m: DealMessage) => void): () => void {
  const ch = supabase.channel(`deal:${dealId}:${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deal_messages', filter: `deal_id=eq.${dealId}` }, (p) => onMessage(p.new as DealMessage))
    .subscribe()
  return () => { void supabase.removeChannel(ch) }
}

/** Live emoji changes on deal messages (RLS only delivers rows for deals I am in). */
export function subscribeDealReactions(onChange: () => void): () => void {
  const ch = supabase.channel(`dealreact:${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'deal_message_reactions' }, () => onChange())
    .subscribe()
  return () => { void supabase.removeChannel(ch) }
}
/** Any new message in any of my deals (for the Messages list). */
export function subscribeAnyDealMessage(onMessage: () => void): () => void {
  const ch = supabase.channel(`dealany:${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deal_messages' }, () => onMessage())
    .subscribe()
  return () => { void supabase.removeChannel(ch) }
}

export interface DealInboxItem { id: string; title: string; status: 'open' | 'closed'; last: string; at: string; unread: number }
/** Deals as conversation rows for the Messages list: last message and unread count per deal. */
export async function listDealInbox(myId: string): Promise<DealInboxItem[]> {
  const deals = await listMyDeals()
  if (!deals.length) return []
  const { data, error } = await supabase.from('deal_messages').select('deal_id, sender_id, content, created_at').in('deal_id', deals.map((d) => d.id)).order('created_at', { ascending: false }).limit(300)
  if (error) throw new Error(error.message)
  const msgs = (data ?? []) as { deal_id: string; sender_id: string | null; content: string; created_at: string }[]
  return deals.map((d) => {
    const mine = d.members.find((m) => m.user_id === myId)
    const mm = msgs.filter((m) => m.deal_id === d.id)
    const readAt = mine ? new Date(mine.last_read_at).getTime() : 0
    return {
      id: d.id, title: d.title, status: d.status,
      last: mm[0]?.content ?? '', at: mm[0]?.created_at ?? d.created_at,
      unread: mm.filter((m) => m.sender_id !== myId && new Date(m.created_at).getTime() > readAt).length,
    }
  }).sort((a, b) => b.at.localeCompare(a.at))
}
