import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Copy, ShieldCheck } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState, Spinner } from '@/components/ui/Feedback'
import { GlassPanel } from '@/components/ui/GlassPanel'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { setScreenSecure } from '@/lib/callKeeper'
import { timeAgo } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { closeDeal, getDeal, listDealMessages, markDealRead, sendDealMessage, subscribeDeal, type DealMessage, type DealRow } from '@/services/deals'
import { DEAL_NOTICE } from './dealNotice'

export default function DealRoomPage() {
  const { id = '' } = useParams()
  const me = useMe()
  const toast = useToast()
  const [deal, setDeal] = useState<DealRow | null | undefined>(undefined)
  const [msgs, setMsgs] = useState<DealMessage[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  const reload = useCallback(async () => {
    try { setDeal(await getDeal(id)) } catch { setDeal(null) }
  }, [id])
  useEffect(() => {
    let off = false
    void reload()
    void listDealMessages(id).then((m) => !off && setMsgs(m)).catch(() => undefined)
    markDealRead(id)
    const stop = subscribeDeal(id, (m) => {
      setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]))
      if (m.kind === 'system') void reload()
      markDealRead(id)
    })
    return () => { off = true; stop() }
  }, [id, reload])
  useEffect(() => { setScreenSecure(true); return () => setScreenSecure(false) }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  if (deal === undefined) return <Spinner label="Loading" />
  if (!deal) return <><PageHeader title="Safe Deal" back="/deals" /><ErrorState message="This deal is not available." /></>

  const mine = deal.members.find((m) => m.user_id === me.id)
  const canClose = mine?.role === 'admin' && deal.status === 'open'
  const canAsk = !!mine && mine.role !== 'admin' && deal.status === 'open'
  const withNames = (text: string) => text.split(/(@[A-Za-z0-9_.]+)/g).map((part, i) => {
    if (!part.startsWith('@')) return part
    if (part.toLowerCase() === '@admin') {
      const ad = deal.members.find((x) => x.role === 'admin')?.profile
      return ad ? <Link key={i} to={`/u/${ad.username}`} style={{ fontWeight: 700 }}>@admin</Link> : <strong key={i}>@admin</strong>
    }
    const p = deal.members.find((x) => x.profile?.username.toLowerCase() === part.slice(1).toLowerCase())?.profile
    return p ? <Link key={i} to={`/u/${p.username}`} style={{ fontWeight: 600 }}>{p.display_name || p.username}</Link> : part
  })
  const at = /(^|\s)@([\w.]*)$/.exec(text)
  const suggestions = at ? [
    ...['Please close this deal.', 'I need help with this deal.', 'I have sent the payment.', 'I have received the payment.', 'I have received the item.', 'There is a problem, please check.']
      .map((t) => ({ key: `a:${t}`, label: `@admin ${t}`, insert: `@admin ${t}` })),
    ...deal.members.filter((m) => m.role !== 'admin' && m.user_id !== me.id && m.profile).map((m) => ({ key: `u:${m.user_id}`, label: `@${m.profile!.display_name || m.profile!.username}`, insert: `@${m.profile!.username} ` })),
  ].filter((x) => x.insert.toLowerCase().includes(`@${at[2].toLowerCase()}`) || x.label.toLowerCase().includes(`@${at[2].toLowerCase()}`)) : []
  const showToken = mine?.role === 'creator' && deal.status === 'open' && deal.members.filter((m) => m.role !== 'admin').length < 2

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || sending) return
    setSending(true)
    try { await sendDealMessage(id, t); setText('') } catch (err) { toast.error(errorMessage(err)) }
    setSending(false)
  }

  return (
    <>
      <PageHeader title={deal.title} back="/deals" />
      <div className="stack">
        <GlassPanel padded className="stack">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {deal.members.map((m) => (
              <Link key={m.user_id} to={m.profile ? `/u/${m.profile.username}` : '#'} className="chip" style={{ gap: 6 }}>
                <Avatar src={m.profile?.avatar_url} name={m.profile?.display_name || m.profile?.username} size="sm" />
                {m.role === 'admin' ? <ShieldCheck size={14} aria-hidden /> : null} {m.profile?.display_name || m.profile?.username || 'User'}{m.role === 'admin' ? ' · Admin' : ''}
              </Link>
            ))}
          </div>
          {deal.amount_note ? <p style={{ margin: 0 }}><strong>Amount:</strong> {deal.amount_note}</p> : null}
          {deal.terms ? <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}><strong>Terms:</strong> {deal.terms}</p> : null}
          {showToken ? (
            <div className="row" style={{ gap: 8 }}>
              <span className="grow">Invite token: <strong style={{ letterSpacing: 2, fontSize: 18 }}>{deal.token}</strong></span>
              <Button variant="glass" size="sm" icon={<Copy size={14} />} onClick={() => void navigator.clipboard?.writeText(deal.token).then(() => toast.show('Token copied'), () => undefined)}>Copy</Button>
            </div>
          ) : null}
          <p className="small muted" style={{ margin: 0 }}>{DEAL_NOTICE}</p>
          {deal.status === 'closed' ? <p className="small"><strong>This deal is closed.</strong></p> : null}
        </GlassPanel>

        <div className="stack" aria-live="polite" style={{ gap: 6 }}>
          {msgs.map((m) => {
            if (m.kind === 'system') return <p key={m.id} className="small muted" style={{ textAlign: 'center', margin: '4px 12px' }}>{withNames(m.content)}</p>
            const mineMsg = m.sender_id === me.id
            const sm = deal.members.find((x) => x.user_id === m.sender_id)
            const who = sm?.profile
            return (
              <div key={m.id} className={`bubble-row ${mineMsg ? 'bubble-row--me' : ''}`} style={{ alignItems: 'flex-end', gap: 6 }}>
                {!mineMsg ? <Link to={who ? `/u/${who.username}` : '#'} aria-label="Open profile"><Avatar src={who?.avatar_url} name={who?.display_name || who?.username} size="sm" /></Link> : null}
                <div className={`bubble ${mineMsg ? 'bubble--me' : 'bubble--them'}`}>
                  {!mineMsg ? <div className="small" style={{ fontWeight: 600 }}>{who?.display_name || who?.username || 'Someone'}{sm?.role === 'admin' ? ' · Admin' : ''}</div> : null}
                  <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{withNames(m.content)}</div>
                  <div className="bubble__time">{timeAgo(m.created_at)}</div>
                </div>
              </div>
            )
          })}
          <div ref={endRef} />
        </div>

        {suggestions.length ? (
          <div className="glass stack" role="listbox" aria-label="Suggestions" style={{ padding: 6, gap: 2 }}>
            {suggestions.map((x) => (
              <button key={x.key} type="button" role="option" aria-selected={false} className="list-row" style={{ textAlign: 'left' }} onClick={() => setText(text.slice(0, at ? at.index + at[1].length : 0) + x.insert)}>{x.label}</button>
            ))}
          </div>
        ) : null}
        {deal.status === 'open' ? (
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => void send(e)}>
            <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" aria-label="Message" maxLength={2000} />
            <Button variant="primary" type="submit" disabled={sending || !text.trim()}>Send</Button>
          </form>
        ) : null}
        {canAsk ? <Button variant="glass" onClick={() => void sendDealMessage(id, '@admin Please close this deal.').catch((err) => toast.error(errorMessage(err)))}>Ask @admin to close this deal</Button> : null}
        {canClose ? <Button variant="glass" onClick={() => setConfirmClose(true)}>Close this deal</Button> : null}
      </div>
      <ConfirmDialog
        open={confirmClose}
        title="Close this deal?"
        message="No more messages can be sent. The record stays visible to everyone in the deal."
        confirmLabel="Close deal"
        onClose={() => setConfirmClose(false)}
        onConfirm={async () => { await closeDeal(id); setConfirmClose(false); await reload() }}
      />
    </>
  )
}
