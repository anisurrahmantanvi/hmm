import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ProfileLite } from '@/types/db'
import { useMe } from '@/app/AuthProvider'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { SearchBox } from '@/components/ui/SearchBox'
import { Avatar } from '@/components/ui/Avatar'
import { useAsync, useDebounce } from '@/hooks/common'
import { searchProfiles } from '@/services/profiles'

/** Share an iConnecto profile (not your phone contacts) as a card. */
export function ContactDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (p: ProfileLite) => void }) {
  const me = useMe()
  const [q, setQ] = useState('')
  const dq = useDebounce(q, 350)
  const ready = dq.trim().length >= 2
  const res = useAsync<ProfileLite[]>(() => (ready ? searchProfiles(dq, null).then((p) => p.items.filter((u) => u.id !== me.id)) : Promise.resolve([])), [dq, ready, me.id])
  return (
    <Dialog open={open} title="Share a contact" onClose={onClose}>
      <SearchBox value={q} onChange={setQ} label="Search people" autoFocus />
      <div className="col" style={{ marginTop: 10, gap: 6 }}>
        {(res.data ?? []).map((u) => (
          <button key={u.id} type="button" className="row att-pick" onClick={() => { onPick(u); onClose() }}>
            <Avatar src={u.avatar_url} name={u.display_name || u.username} size="sm" />
            <span className="grow" style={{ textAlign: 'left' }}><strong style={{ display: 'block' }}>{u.display_name || u.username}</strong><span className="small muted">@{u.username}</span></span>
          </button>
        ))}
        {ready && res.data && !res.data.length ? <p className="small muted">No one found.</p> : null}
      </div>
    </Dialog>
  )
}

export function EventDialog({ open, onClose, onSend }: { open: boolean; onClose: () => void; onSend: (t: string, at: string, w: string) => void }) {
  const [t, setT] = useState('')
  const [at, setAt] = useState('')
  const [w, setW] = useState('')
  const ok = t.trim().length > 0 && at !== ''
  return (
    <Dialog open={open} title="Create an event" onClose={onClose}>
      <form
        className="col"
        style={{ gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault()
          if (!ok) return
          onSend(t.trim().slice(0, 80), new Date(at).toISOString(), w.trim().slice(0, 80))
          setT(''); setAt(''); setW(''); onClose()
        }}
      >
        <input className="input" placeholder="Event name" maxLength={80} value={t} onChange={(e) => setT(e.target.value)} aria-label="Event name" />
        <input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Date and time" />
        <input className="input" placeholder="Place (optional)" maxLength={80} value={w} onChange={(e) => setW(e.target.value)} aria-label="Place" />
        <Button type="submit" variant="primary" disabled={!ok}>Send event</Button>
      </form>
    </Dialog>
  )
}

export function PrivacyDialog({ open, onClose, chatId, peerId }: { open: boolean; onClose: () => void; chatId: string; peerId: string }) {
  return (
    <Dialog open={open} title="Chat privacy" onClose={onClose}>
      <div className="col" style={{ gap: 10 }}>
        <Link className="att-card" to={`/messages/${chatId}/disappearing`} onClick={onClose}><span className="grow"><strong style={{ display: 'block' }}>Disappearing messages</strong><span className="small muted">New messages vanish after a time you choose.</span></span></Link>
        <Link className="att-card" to="/settings/restricted" onClick={onClose}><span className="grow"><strong style={{ display: 'block' }}>Restricted &amp; blocked people</strong><span className="small muted">Manage who can reach you.</span></span></Link>
        <Link className="att-card" to={`/report/user/${peerId}`} onClick={onClose}><span className="grow"><strong style={{ display: 'block' }}>Report this person</strong></span></Link>
        <p className="small muted">Be aware: this chat is not end-to-end encrypted. Photos and files are stored privately and only the two of you can open them, but the other person can still save or screenshot anything you send.</p>
      </div>
    </Dialog>
  )
}
