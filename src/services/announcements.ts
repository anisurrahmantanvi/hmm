import { supabase } from '@/lib/supabase'

export interface Announcement { id: string; title: string; body: string; url: string | null; created_at: string }

/** Latest announcements from the iConnecto team (last 30 days). Empty before the database update. */
export async function listAnnouncements(limit = 5): Promise<Announcement[]> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString()
  const { data, error } = await supabase.from('announcements').select('id, title, body, url, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(limit)
  return error || !data ? [] : (data as Announcement[])
}

/** Admin only (checked by the database). Saves the announcement and pushes it to every phone. */
export async function adminBroadcast(title: string, body: string, url: string): Promise<void> {
  const { error } = await supabase.rpc('admin_broadcast', { p_title: title, p_body: body, p_url: url.trim() || null })
  if (error) throw new Error(error.message)
}
