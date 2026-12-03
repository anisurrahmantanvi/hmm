// iConnecto AI image studio: create a picture from words, or edit/transform a picture the user sends.
// Deployed WITH JWT verification (signed-in users only). Uses the same GEMINI_API_KEY secret as ai-chat;
// optional GEMINI_IMAGE_MODEL. Image models are found from the key's own model list, because names change often.
// Rules enforced here AND in the prompt: faces/identity are never changed or swapped, no sexual content, no deepfakes.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const DAILY_LIMIT = 8
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const FACE_RE = /(face\s*swap|swap\s+(the\s+)?face|replace\s+(the\s+)?face|change\s+(the\s+)?face|different\s+face|put\s+\w+('s)?\s+face|deep\s*fake|ফেস\s*সোয়াপ|(মুখ|চেহারা)[^.\n]{0,30}(বদল|পাল্ট|বসা|লাগা|অন্য))/i
const UNSAFE_RE = /(\bnude\b|\bnaked\b|\bnsfw\b|undress|\bporn|\bsex(y|ual)?\b|topless|lingerie|ন্যাংটো|উলঙ্গ|নগ্ন|যৌন|সেক্স)/i

let cachedModels: string[] | null = null
async function imageModels(key: string): Promise<string[]> {
  const wanted = Deno.env.get('GEMINI_IMAGE_MODEL')
  if (wanted) return [wanted]
  if (cachedModels) return cachedModels
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } })
  if (!r.ok) { console.error('list models', r.status); return ['gemini-2.5-flash-image'] }
  const all = ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? []
  const names = all.filter((m) => /image/i.test(m.name) && !/imagen|tts|live|embed/i.test(m.name) && m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''))
  names.sort((a, b) => Number(/flash/i.test(b)) - Number(/flash/i.test(a)) || Number(/preview|exp/i.test(a)) - Number(/preview|exp/i.test(b)))
  cachedModels = names.length ? names : ['gemini-2.5-flash-image']
  return cachedModels
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method' })
  const url = Deno.env.get('SUPABASE_URL')!
  const authed = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: u } = await authed.auth.getUser()
  if (!u.user) return json(401, { error: 'auth' })
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) return json(503, { error: 'not_configured' })

  let prompt = ''
  let img: { mime: string; data: string } | null = null
  try {
    const b = await req.json() as { prompt?: unknown; image?: { mime?: unknown; data?: unknown } }
    prompt = typeof b.prompt === 'string' ? b.prompt.trim().slice(0, 800) : ''
    if (b.image) {
      const { mime, data } = b.image
      if (typeof mime !== 'string' || !/^image\/(jpeg|png|webp)$/.test(mime) || typeof data !== 'string' || data.length > 6_000_000 || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error('bad')
      img = { mime, data }
    }
    if (!prompt) throw new Error('bad')
  } catch { return json(400, { error: 'bad_request' }) }

  if (FACE_RE.test(prompt)) return json(422, { error: 'face' })
  if (UNSAFE_RE.test(prompt)) return json(422, { error: 'unsafe' })

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: ok, error: qerr } = await admin.rpc('ai_take_image_quota', { p_user: u.user.id, p_limit: DAILY_LIMIT })
  if (qerr) { console.error('quota', qerr.message); return json(500, { error: 'quota' }) }
  if (ok !== true) return json(429, { error: 'limit', limit: DAILY_LIMIT })

  const rules = 'Safety rules you must follow: never change, swap, replace, morph or redraw any real person\'s face or identity; never make sexual or nude content; never depict violence against real people; no logos of real brands as if official.'
  const text = img
    ? `${rules}\nEdit the attached photo as the user asks. Keep every person's face, identity, age, skin tone and facial features exactly as in the original photo. You may change background, style, colours, lighting, clothes colour, objects, add text or effects. If the request needs changing a face, ignore that part and do the rest.\nUser request: ${prompt}`
    : `${rules}\nCreate one high-quality image. Do not depict recognisable real people's faces; invented characters, animals, scenery, objects, posters and logos of invented brands are fine.\nUser request: ${prompt}`

  const parts: unknown[] = [...(img ? [{ inlineData: { mimeType: img.mime, data: img.data } }] : []), { text }]
  let lastStatus = 0
  for (const model of await imageModels(key)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }),
      })
      lastStatus = res.status
      if (!res.ok) {
        console.error('image', model, res.status, (await res.text()).slice(0, 250))
        if (res.status === 503) { await new Promise((r) => setTimeout(r, 1000)); continue }
        break
      }
      const d = await res.json() as { candidates?: { content?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } }[] } }[]; promptFeedback?: { blockReason?: string } }
      const ps = d.candidates?.[0]?.content?.parts ?? []
      const pic = ps.find((p) => p.inlineData?.data || p.inline_data?.data)
      const data = pic?.inlineData?.data ?? pic?.inline_data?.data
      if (data) return json(200, { image: { mime: pic?.inlineData?.mimeType ?? pic?.inline_data?.mime_type ?? 'image/png', data }, text: ps.map((p) => p.text ?? '').join('').trim().slice(0, 300) })
      console.error('image: no picture returned', model, d.promptFeedback?.blockReason ?? '', ps.map((p) => p.text).join(' ').slice(0, 200))
      return json(200, { refused: true, text: ps.map((p) => p.text ?? '').join('').trim().slice(0, 300) })
    }
  }
  // Free backup for text-only requests: Pollinations (no key, 768px, small logo, strict per-IP limits). Logged so failures are visible.
  if (!img) {
    try {
      let english = prompt
      const tr = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Rewrite this as ONE short English prompt for an AI image generator (max 40 words, vivid, no real people names). Output only the prompt.\n\n' + prompt }] }], generationConfig: { maxOutputTokens: 120, temperature: 0.4 } }),
      })
      if (tr.ok) {
        const t = ((await tr.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
        if (t) english = t.replace(/^["'`]+|["'`]+$/g, '').slice(0, 400)
      }
      if (UNSAFE_RE.test(english) || FACE_RE.test(english)) return json(422, { error: 'unsafe' })
      const pu = `https://image.pollinations.ai/prompt/${encodeURIComponent(english)}?width=768&height=768&nologo=true&safe=true&seed=${Math.floor(Math.random() * 1e6)}`
      const pr = await fetch(pu, { signal: AbortSignal.timeout(50000) })
      const ct = (pr.headers.get('content-type') ?? '').split(';')[0]
      console.error('pollinations', pr.status, ct)
      if (pr.ok && /^image\//.test(ct)) {
        const buf = new Uint8Array(await pr.arrayBuffer())
        let b = ''
        for (let i = 0; i < buf.length; i += 0x8000) b += String.fromCharCode(...buf.subarray(i, i + 0x8000))
        return json(200, { image: { mime: ct, data: btoa(b) }, text: 'ফ্রি বিকল্প (৭৬৮px, ছোট লোগোসহ)' })
      }
      console.error('pollinations body', (await pr.text()).slice(0, 200))
    } catch (e) { console.error('pollinations failed', String(e).slice(0, 200)) }
  }
  // Nothing worked. 429/403/400 on every image model usually means this API key has no image-generation quota (free tier).
  return json(502, { error: lastStatus === 429 || lastStatus === 403 || lastStatus === 400 ? 'no_image_access' : 'upstream', status: lastStatus })
})
