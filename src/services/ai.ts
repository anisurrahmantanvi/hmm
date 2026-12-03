import { supabase } from '@/lib/supabase'

export interface AiMessage { role: 'user' | 'assistant'; text: string; /** Preview of an attached photo; this session only, never saved. */ img?: string }
export interface AiImage { mime: string; data: string }

export type AiResult = { ok: true; reply: string } | { ok: false; reason: 'not_configured' | 'limit' | 'busy' | 'network' | 'error' }

/** Asks iConnecto AI (Edge Function ai-chat). The AI key lives only on the server. */
export async function askAi(messages: AiMessage[], image?: AiImage, voice = false): Promise<AiResult> {
  try {
    const { data, error } = await supabase.functions.invoke('ai-chat', { body: { messages: messages.map((m) => ({ role: m.role, text: m.text })), image, voice } })
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status
      if (status === 503) return { ok: false, reason: 'not_configured' }
      if (status === 404) return { ok: false, reason: 'not_configured' }
      if (status === 429) {
        let kind = ''
        try { kind = ((await (error as { context: Response }).context.json()) as { error?: string }).error ?? '' } catch { /* ignore */ }
        return { ok: false, reason: kind === 'busy' ? 'busy' : 'limit' }
      }
      return { ok: false, reason: 'error' }
    }
    const reply = (data as { reply?: string } | null)?.reply
    return reply ? { ok: true, reply } : { ok: false, reason: 'error' }
  } catch {
    return { ok: false, reason: 'network' }
  }
}

export type AiPicResult =
  | { ok: true; image: { mime: string; data: string }; text: string }
  | { ok: false; reason: 'not_configured' | 'limit' | 'face' | 'unsafe' | 'refused' | 'no_image_access' | 'network' | 'error'; text?: string }

/** Creates a picture from words, or edits/transforms the attached photo (faces are never changed). Edge Function ai-image. */
export async function makeImage(prompt: string, image?: AiImage): Promise<AiPicResult> {
  try {
    const { data, error } = await supabase.functions.invoke('ai-image', { body: { prompt, image } })
    if (error) {
      const ctx = (error as { context?: Response }).context
      const status = ctx?.status
      let kind = ''
      try { kind = ((await ctx?.json()) as { error?: string } | undefined)?.error ?? '' } catch { /* ignore */ }
      if (status === 503 || status === 404) return { ok: false, reason: 'not_configured' }
      if (status === 429) return { ok: false, reason: 'limit' }
      if (kind === 'face' || kind === 'unsafe' || kind === 'no_image_access') return { ok: false, reason: kind }
      return { ok: false, reason: 'error' }
    }
    const d = data as { image?: { mime: string; data: string }; text?: string; refused?: boolean } | null
    if (d?.image?.data) return { ok: true, image: d.image, text: d.text ?? '' }
    if (d?.refused) return { ok: false, reason: 'refused', text: d.text }
    return { ok: false, reason: 'error' }
  } catch {
    return { ok: false, reason: 'network' }
  }
}
