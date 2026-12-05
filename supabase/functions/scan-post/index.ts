// Scans a new post (photos + text) for sexual content with Gemini. Called by a database trigger (migration 0056).
// Deploy with --no-verify-jwt: the caller proves itself with the shared header "x-push-secret" (same secret as send-push).
// Secrets: PUSH_WEBHOOK_SECRET, GEMINI_API_KEY (optional GEMINI_MODEL). Never reaches the app.
// Explicit -> posts.sensitive = true (cover) + an open row in ai_flags for an admin. Suggestive -> flag only.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

const PROMPT = `You are a content-safety classifier for a social app. Look at the attached photos (if any) and this post text.
Decide whether the post contains sexual content. Answer ONLY with JSON: {"level":"none"|"suggestive"|"explicit","confidence":0..1,"reason":"one short sentence"}.
"explicit" = nudity of genital/breast/buttocks, sex acts, pornography, or sexual text describing sex acts.
"suggestive" = lingerie/bikini in a sexual pose, strong sexual innuendo, but no explicit nudity or acts.
"none" = everything else, including normal swimwear, medical or art context, news, and everyday photos. When unsure, choose "none".
Post text: `

const MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite']

async function toInline(url: string): Promise<{ mimeType: string; data: string } | null> {
  try {
    const r = await fetch(url)
    if (!r.ok) return null
    const mime = (r.headers.get('content-type') ?? '').split(';')[0]
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null
    const buf = new Uint8Array(await r.arrayBuffer())
    if (buf.length > 4_000_000) return null
    let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return { mimeType: mime, data: btoa(s) }
  } catch { return null }
}

type Out = { level: 'none' | 'suggestive' | 'explicit'; confidence: number; reason: string } | 'blocked' | null

async function classify(key: string, text: string, images: { mimeType: string; data: string }[]): Promise<Out> {
  const wanted = Deno.env.get('GEMINI_MODEL')
  for (const model of [...new Set([wanted, ...MODELS].filter(Boolean) as string[])]) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [...images.map((i) => ({ inlineData: i })), { text: PROMPT + text.slice(0, 1500) }] }],
          generationConfig: { maxOutputTokens: 200, temperature: 0, responseMimeType: 'application/json' },
        }),
      })
      if (!res.ok) {
        console.error('scan', model, res.status, (await res.text()).slice(0, 150))
        if (res.status === 503 || res.status === 429) { await new Promise((r) => setTimeout(r, 800)); continue }
        break
      }
      const d = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string } }
      if (d.promptFeedback?.blockReason) return 'blocked' // Google refused to look at it: treat as a strong signal
      const raw = d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
      try {
        const j = JSON.parse(raw) as { level?: string; confidence?: number; reason?: string }
        if (j.level === 'none' || j.level === 'suggestive' || j.level === 'explicit') return { level: j.level, confidence: Number(j.confidence ?? 0), reason: String(j.reason ?? '').slice(0, 200) }
      } catch { /* try the next model */ }
      break
    }
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const expected = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? ''
  if (!expected || !safeEqual(req.headers.get('x-push-secret') ?? '', expected)) return new Response('Unauthorized', { status: 401 })
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return new Response('GEMINI_API_KEY is not set', { status: 500 })
  let id = ''
  let type = 'post'
  try {
    const b = (await req.json()) as { id?: string; type?: string }
    id = String(b.id ?? '')
    if (['story', 'avatar', 'cover', 'reel'].includes(String(b.type))) type = String(b.type)
  } catch { return new Response('Bad request', { status: 400 }) }

  // What to look at, depending on what was just added.
  let text = ''
  let urls: string[] = []
  let postId: string | null = null
  if (type === 'post') {
    const { data: post } = await admin.from('posts').select('id, content, media_urls').eq('id', id).maybeSingle()
    if (!post) return new Response('no post', { status: 200 })
    postId = post.id as string; text = String(post.content ?? ''); urls = ((post.media_urls as string[]) ?? []).slice(0, 4)
  } else if (type === 'story') {
    const { data: st } = await admin.from('stories').select('image_url, body').eq('id', id).maybeSingle()
    if (!st) return new Response('no story', { status: 200 })
    text = String(st.body ?? ''); urls = st.image_url ? [String(st.image_url)] : []
  } else if (type === 'reel') {
    const { data: rl } = await admin.from('reels').select('caption').eq('id', id).maybeSingle()
    if (!rl) return new Response('no reel', { status: 200 })
    text = String(rl.caption ?? '')
  } else {
    const { data: pr } = await admin.from('profiles').select('avatar_url, cover_url').eq('id', id).maybeSingle()
    const u = type === 'avatar' ? pr?.avatar_url : pr?.cover_url
    if (!u) return new Response('no image', { status: 200 })
    urls = [String(u)]
  }

  const images = (await Promise.all(urls.map(toInline))).filter((x): x is { mimeType: string; data: string } => !!x)
  if (!images.length && text.trim().length < 20) return new Response('nothing to scan', { status: 200 })

  const out = await classify(key, text, images)
  if (!out) return new Response('scan failed', { status: 200 })
  const verdict = out === 'blocked' ? 'blocked' : out.level
  if (verdict === 'none') return new Response('clean', { status: 200 })
  const confidence = out === 'blocked' ? 1 : out.confidence
  const reason = out === 'blocked' ? 'Google safety filter refused to analyse this content' : out.reason
  if (verdict === 'suggestive' && confidence < 0.7) return new Response('low confidence', { status: 200 })

  if (type === 'post') {
    await admin.from('ai_flags').upsert({ post_id: postId, target_type: 'post', target_id: postId, verdict, confidence, reason, status: 'open' }, { onConflict: 'post_id', ignoreDuplicates: true })
    if (verdict === 'explicit' || verdict === 'blocked') await admin.from('posts').update({ sensitive: true }).eq('id', postId)
  } else {
    // A new photo after an earlier "not a problem" is checked again, so the older flag is reopened.
    await admin.from('ai_flags').upsert({ target_type: type, target_id: id, media_url: urls[0] ?? null, verdict, confidence, reason, status: 'open', created_at: new Date().toISOString() }, { onConflict: 'target_type,target_id' })
    if (type === 'reel' && (verdict === 'explicit' || verdict === 'blocked')) await admin.from('reels').update({ sensitive: true }).eq('id', id)
  }
  return new Response(JSON.stringify({ verdict, confidence }), { status: 200, headers: { 'Content-Type': 'application/json' } })
})
