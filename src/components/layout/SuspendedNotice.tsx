import { ShieldAlert } from 'lucide-react'
import { useAuth } from '@/app/AuthProvider'
import { useAsync } from '@/hooks/common'
import { supabase } from '@/lib/supabase'

interface Susp { until: string | null; reason: string | null }

async function mySuspension(uid: string): Promise<Susp | null> {
  const { data, error } = await supabase.from('user_suspensions').select('until, reason').eq('user_id', uid).maybeSingle()
  if (error || !data) return null
  const s = data as Susp
  return !s.until || new Date(s.until).getTime() > Date.now() ? s : null
}

/** Shown at the top of every page while the account is suspended (you can read, but not post, comment or message). */
export function SuspendedNotice() {
  const { profile } = useAuth()
  const uid = profile?.id ?? ''
  const s = useAsync(() => (uid ? mySuspension(uid) : Promise.resolve(null)), [uid], uid ? `susp:${uid}` : undefined)
  if (!s.data) return null
  const until = s.data.until ? new Date(s.data.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null
  return (
    <div className="glass banner banner--warn suspended" role="alert">
      <ShieldAlert size={20} aria-hidden />
      <span>
        <strong>Your account is suspended{until ? ` until ${until}` : ''}.</strong>
        <span className="small" style={{ display: 'block' }}>
          {s.data.reason ? `Reason: ${s.data.reason}. ` : ''}You can still read, but you cannot post, comment or send messages. If you think this is a mistake, contact support from Settings.
        </span>
      </span>
    </div>
  )
}
