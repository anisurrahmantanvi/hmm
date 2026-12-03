// login-username: lets a person sign in with their USERNAME + password.
// Deploy with --no-verify-jwt (the caller is signed out). The email is looked up on the server and never sent to the browser.
// Every failure returns the same generic answer, so nobody can use this to discover which usernames or emails exist.
// After 8 wrong tries for a username within 10 minutes it refuses for the rest of that window.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const MAX_FAILS = 8
const WINDOW_MS = 10 * 60 * 1000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method' })

  let body: { username?: unknown; password?: unknown }
  try { body = await req.json() } catch { return json(400, { error: 'invalid' }) }
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!/^[a-z0-9_]{3,20}$/.test(username) || !password || password.length > 200) return json(401, { error: 'invalid' })

  const key = 'u:' + username
  const { data: t } = await admin.from('login_throttle').select('fails, first_at').eq('key', key).maybeSingle()
  const fresh = !t || Date.now() - new Date(t.first_at).getTime() > WINDOW_MS
  if (t && !fresh && t.fails >= MAX_FAILS) return json(429, { error: 'throttled' })

  const fail = async () => {
    await admin.from('login_throttle').upsert(fresh ? { key, fails: 1, first_at: new Date().toISOString() } : { key, fails: (t?.fails ?? 0) + 1, first_at: t!.first_at })
    return json(401, { error: 'invalid' })
  }

  const { data: prof } = await admin.from('profiles').select('id').ilike('username', username).maybeSingle()
  if (!prof) return await fail()
  const { data: u } = await admin.auth.admin.getUserById(prof.id)
  const email = u?.user?.email
  if (!email) return await fail()

  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: Deno.env.get('SUPABASE_ANON_KEY')! },
    body: JSON.stringify({ email, password }),
  })
  const out = await r.json().catch(() => ({}))
  if (r.ok && out.access_token && out.refresh_token) {
    await admin.from('login_throttle').delete().eq('key', key)
    return json(200, { access_token: out.access_token, refresh_token: out.refresh_token })
  }
  if (/not confirmed/i.test(String(out.msg ?? out.error_description ?? ''))) return json(401, { error: 'not_confirmed' })
  return await fail()
})
