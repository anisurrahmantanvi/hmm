import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { PageHeader } from '@/components/ui/PageHeader'
import { GlassPanel } from '@/components/ui/GlassPanel'
import { Button } from '@/components/ui/Button'
import { ErrorState, ListSkeleton } from '@/components/ui/Feedback'
import { useAsync, useDebounce } from '@/hooks/common'
import { useToast } from '@/components/ui/Toast'
import { timeAgo } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { adsAvailable, setTestAds, testAdsOn } from '@/lib/ads'
import { adminBroadcast, listAnnouncements } from '@/services/announcements'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextAreaField, TextField } from '@/components/ui/Field'
import { adminAiFlags, adminResolveAiFlag, adminDeleteContent, adminReports, adminSetSensitive, adminSuspendedIds, adminSuspendUser, adminUnsuspendUser, adminSetReport, adminStats, adminUserLogins, adminUsers, type AdminLogin, isAppAdmin, type AdminReport } from '@/services/admin'

type Tab = 'overview' | 'reports' | 'users' | 'announce'

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="admin-stat"><strong>{value.toLocaleString()}</strong><span>{label}</span></div>
  )
}

function Announce() {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [ask, setAsk] = useState(false)
  const past = useAsync(() => listAnnouncements(10), [])
  const ok = title.trim().length > 0 && body.trim().length > 0 && (!url.trim() || url.trim().startsWith('/'))
  return (
    <>
      <GlassPanel padded className="admin-report">
        <strong>Send an announcement to everyone</strong>
        <p className="small muted" style={{ margin: 0 }}>
          Every user gets a phone notification (if they have notifications on and the Android app installed) and a card at the top of their Notifications page for 30 days. It cannot be unsent, so read it twice.
        </p>
        <TextField label="Title (max 60)" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="New: Safe Deal chat photos" />
        <TextAreaField label="Message (max 180)" value={body} maxLength={180} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Send photos and voice messages in chat. Check it out now!" />
        <TextField label="Open this page when tapped (optional)" value={url} maxLength={200} onChange={(e) => setUrl(e.target.value)} hint="Starts with /, for example /friends or /deals. Empty opens Notifications." error={url.trim() && !url.trim().startsWith('/') ? 'Must start with /' : undefined} />
        <Button disabled={!ok} onClick={() => setAsk(true)}>Review and send</Button>
      </GlassPanel>
      <ConfirmDialog
        open={ask}
        title="Send to all users?"
        message={`"${title.trim()}" — ${body.trim()}`}
        confirmLabel="Send now"
        onClose={() => setAsk(false)}
        onConfirm={async () => {
          await adminBroadcast(title.trim(), body.trim(), url)
          toast.show('Announcement sent.')
          setTitle(''); setBody(''); setUrl('')
          past.reload()
        }}
      />
      <GlassPanel padded className="admin-report">
        <strong>Recently sent</strong>
        {(past.data ?? []).length === 0 ? <p className="small muted" style={{ margin: 0 }}>Nothing sent yet.</p> : (past.data ?? []).map((a) => (
          <div key={a.id}><div style={{ fontWeight: 600 }}>{a.title}</div><div className="small muted">{a.body} · {timeAgo(a.created_at)}</div></div>
        ))}
      </GlassPanel>
    </>
  )
}

function TestAds() {
  const [on, setOn] = useState(testAdsOn)
  const native = adsAvailable()
  return (
    <GlassPanel padded className="admin-report">
      <strong>Test ads (Google demo)</strong>
      <p className="small muted" style={{ margin: 0 }}>
        Shows Google's demo banner at the bottom, only on this phone and only in the Android app. These are fake ads for testing: they earn nothing and other people never see them.
        {native ? '' : ' Not available here: open the Android app.'}
      </p>
      <Button variant={on ? 'primary' : 'glass'} disabled={!native} onClick={() => { const v = !on; setOn(v); void setTestAds(v) }}>{on ? 'Turn off test ads' : 'Turn on test ads'}</Button>
    </GlassPanel>
  )
}

function Overview() {
  const s = useAsync(adminStats, [])
  if (s.loading && !s.data) return <ListSkeleton rows={3} />
  if (s.error || !s.data) return <ErrorState message={s.error ?? 'Could not load'} onRetry={s.reload} />
  const d = s.data
  return (
    <div className="admin-grid">
      <Stat label="Users" value={d.users} /><Stat label="New (7 days)" value={d.new_users_7d} />
      <Stat label="Posts" value={d.posts} /><Stat label="Comments" value={d.comments} />
      <Stat label="Reels" value={d.reels} /><Stat label="Pages" value={d.pages} />
      <Stat label="Communities" value={d.communities} /><Stat label="Open reports" value={d.open_reports} />
    </div>
  )
}

function AiFlags() {
  const toast = useToast()
  const f = useAsync(() => adminAiFlags().catch(() => []), [])
  const act = async (fn: () => Promise<void>) => { try { await fn(); f.reload() } catch (e) { toast.error(errorMessage(e)) } }
  const rows = f.data ?? []
  return (
    <>
      <h2 className="section-title">AI scan: possible sexual content</h2>
      {rows.length === 0 ? <p className="small muted">Nothing flagged. New posts, stories, profile and cover photos and reel captions are checked automatically.</p> : rows.map((x) => (
        <GlassPanel key={x.id} padded className="admin-report">
          <div className="row"><strong>{x.verdict === 'suggestive' ? 'Suggestive' : x.verdict === 'blocked' ? 'Blocked by Google filter' : 'Explicit'}</strong><span className="small faint">{x.confidence != null ? ` ${Math.round(x.confidence * 100)}%` : ''}</span><span className="grow" /><span className="small faint">{timeAgo(x.created_at)}</span></div>
          <div className="small muted">@{x.author} · {({ post: 'Post', story: 'Story', avatar: 'Profile photo', cover: 'Cover photo', reel: 'Reel caption' })[x.target_type]}{x.verdict !== 'suggestive' && (x.target_type === 'post' || x.target_type === 'reel') ? ' · already covered with a warning' : ''}</div>
          {x.media && x.target_type !== 'post' ? <img src={x.media} alt="" style={{ maxWidth: 160, maxHeight: 160, borderRadius: 12 }} loading="lazy" /> : null}
          {x.reason ? <p className="small">{x.reason}</p> : null}
          {x.excerpt ? <p className="admin-report__target">{x.excerpt}</p> : null}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {x.target_type === 'post' && x.post_id ? <Link className="btn btn--glass" to={`/p/${x.post_id}`}>View post</Link> : null}
            <Button variant="primary" onClick={() => void act(() => adminResolveAiFlag(x.id, 'confirm'))}>{x.target_type === 'story' ? 'Yes, adult (delete story)' : x.target_type === 'avatar' || x.target_type === 'cover' ? 'Yes, adult (remove photo)' : 'Yes, adult (keep cover)'}</Button>
            <Button variant="glass" onClick={() => void act(() => adminResolveAiFlag(x.id, 'clear'))}>Not a problem</Button>
            {x.target_type === 'post' && x.post_id ? <Button variant="glass" onClick={() => void act(async () => { await adminDeleteContent('post', x.post_id as string, 'AI scan: adult content'); await adminResolveAiFlag(x.id, 'confirm') })}>Delete post</Button> : null}
          </div>
        </GlassPanel>
      ))}
    </>
  )
}

function Reports() {
  const toast = useToast()
  const [status, setStatus] = useState<'open' | 'resolved' | 'dismissed'>('open')
  const r = useAsync(() => adminReports(status), [status])
  const act = async (fn: () => Promise<void>) => {
    try { await fn(); r.reload() } catch (e) { toast.show(errorMessage(e)) }
  }
  const remove = (x: AdminReport) => {
    if (x.target_type !== 'post' && x.target_type !== 'comment') return
    if (!window.confirm(`Delete this ${x.target_type} permanently?`)) return
    void act(async () => { await adminDeleteContent(x.target_type as 'post' | 'comment', x.target_id, `report ${x.reason}`); await adminSetReport(x.id, 'resolved') })
  }
  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        {(['open', 'resolved', 'dismissed'] as const).map((s) => (
          <button key={s} type="button" className={`chip ${status === s ? 'chip--active' : ''}`} aria-pressed={status === s} onClick={() => setStatus(s)}>{s}</button>
        ))}
      </div>
      {r.loading && !r.data ? <ListSkeleton rows={3} /> : null}
      {r.error && !r.data ? <ErrorState message={r.error} onRetry={r.reload} /> : null}
      {r.data && !r.data.length ? <p className="muted">No {status} reports.</p> : null}
      {(r.data ?? []).map((x) => (
        <GlassPanel key={x.id} padded className="admin-report">
          <div className="row"><strong>{x.reason}</strong><span className="grow" /><span className="small faint">{timeAgo(x.created_at)}</span></div>
          <div className="small muted">{x.target_type} · reported by {x.reporter ?? 'unknown'}</div>
          <p className="admin-report__target">{x.target_label ?? '(removed)'}</p>
          {x.details ? <p className="small">{x.details}</p> : null}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {x.target_type === 'user' ? <Link className="btn btn--glass" to={`/u/${(x.target_label ?? '').replace('@', '')}`}>View profile</Link> : null}
            {x.target_type === 'post' ? <Link className="btn btn--glass" to={`/p/${x.target_id}`}>View post</Link> : null}
            {x.target_type === 'post' && x.target_label ? <Button variant="glass" onClick={() => void act(() => adminSetSensitive(x.target_id, true))}>Mark sensitive</Button> : null}
            {(x.target_type === 'post' || x.target_type === 'comment') && x.target_label ? <Button variant="glass" onClick={() => remove(x)}>Delete content</Button> : null}
            {x.status === 'open' ? (
              <>
                <Button variant="primary" onClick={() => void act(() => adminSetReport(x.id, 'resolved'))}>Resolve</Button>
                <Button variant="glass" onClick={() => void act(() => adminSetReport(x.id, 'dismissed'))}>Dismiss</Button>
              </>
            ) : <Button variant="glass" onClick={() => void act(() => adminSetReport(x.id, 'open'))}>Reopen</Button>}
          </div>
        </GlassPanel>
      ))}
    </>
  )
}

function UserLogins({ id }: { id: string }) {
  const [rows, setRows] = useState<AdminLogin[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div style={{ padding: '0 14px 10px' }}>
      {rows === null ? (
        <button type="button" className="btn btn--glass btn--sm" onClick={() => void adminUserLogins(id).then(setRows, (e: Error) => setErr(e.message))}>Sign-in records</button>
      ) : rows.length === 0 ? <p className="small muted">No records.</p> : rows.slice(0, 10).map((r, i) => (
        <div key={i} className="small muted">{r.ip ?? 'unknown'} · {timeAgo(r.created_at)} · {(r.user_agent ?? '').slice(0, 50)}</div>
      ))}
      {err ? <p className="small" style={{ color: 'var(--danger, #e5484d)' }}>{err}</p> : null}
    </div>
  )
}

function UserSuspend({ id, suspended, onDone }: { id: string; suspended: boolean; onDone: () => void }) {
  const [days, setDays] = useState('7')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try { await fn(); onDone() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div style={{ padding: '0 14px 12px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {suspended ? (
        <Button variant="glass" size="sm" loading={busy} onClick={() => void run(() => adminUnsuspendUser(id))}>Lift suspension</Button>
      ) : (
        <>
          <select className="input" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(e.target.value)} aria-label="Suspension length">
            <option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="perm">Permanent</option>
          </select>
          <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder="Reason (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
          <Button variant="glass" size="sm" loading={busy} onClick={() => { if (window.confirm('Suspend this account? They can still read but cannot post, comment or message.')) void run(() => adminSuspendUser(id, days === 'perm' ? null : Number(days), reason)) }}>Suspend</Button>
        </>
      )}
      {err ? <span className="small" style={{ color: 'var(--danger, #e5484d)' }}>{err}</span> : null}
    </div>
  )
}

function Users() {
  const [q, setQ] = useState('')
  const dq = useDebounce(q)
  const u = useAsync(() => adminUsers(dq), [dq])
  const sus = useAsync(() => adminSuspendedIds().catch(() => [] as string[]), [])
  return (
    <>
      <input className="admin-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or username" aria-label="Search users" />
      {u.loading && !u.data ? <ListSkeleton rows={4} /> : null}
      {u.error && !u.data ? <ErrorState message={u.error} onRetry={u.reload} /> : null}
      <GlassPanel>
        {(u.data ?? []).map((x) => (
          <div key={x.id}>
          <Link to={`/u/${x.username}`} className="list-row">
            <span className="grow"><strong>{x.display_name || x.username}{sus.data?.includes(x.id) ? ' · SUSPENDED' : ''}</strong><span className="small muted" style={{ display: 'block' }}>@{x.username} · joined {timeAgo(x.created_at)} · {x.posts_count} posts · {x.followers_count} followers</span></span>
          </Link>
          <UserLogins id={x.id} />
          <UserSuspend id={x.id} suspended={!!sus.data?.includes(x.id)} onDone={sus.reload} />
          </div>
        ))}
      </GlassPanel>
    </>
  )
}

/** Admin panel. Only accounts listed in app_admins can open it (checked again by every database function). */
export default function AdminPage() {
  const gate = useAsync(isAppAdmin, [])
  const [tab, setTab] = useState<Tab>('overview')
  if (gate.loading) return <ListSkeleton rows={2} />
  if (gate.data !== true) return <Navigate to="/menu" replace />
  return (
    <>
      <PageHeader title="Admin panel" back="/menu" />
      <div className="stack">
        <div className="row" style={{ gap: 8 }}>
          {(['overview', 'reports', 'users', 'announce'] as const).map((t) => (
            <button key={t} type="button" className={`chip ${tab === t ? 'chip--active' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        {tab === 'overview' ? <><Overview /><TestAds /></> : tab === 'reports' ? <><AiFlags /><Reports /></> : tab === 'announce' ? <Announce /> : <Users />}
      </div>
    </>
  )
}
