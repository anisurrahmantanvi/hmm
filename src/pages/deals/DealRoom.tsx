import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowLeftRight, Copy, FileText, History, LayoutGrid, MessageCircle, Send, ShieldCheck } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { IconButton } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { longPress } from '@/hooks/ui'
import { QUICK_REACTIONS } from '@/components/chat/MessageSheet'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState, Spinner } from '@/components/ui/Feedback'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { setScreenSecure } from '@/lib/callKeeper'
import { clockTime } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { subscribeDealReactions, listDealReactions, reactDealMessage, type DealReaction, setDealStage, closeDeal, getDeal, listDealMessages, markDealRead, sendDealMessage, subscribeDeal, type DealMessage, type DealRow } from '@/services/deals'
import { DEAL_NOTICE } from './dealNotice'
import { agreementPill, completionPill, dealCode, dealStatus, deliveryPill, paymentPill } from './dealUi'

export default function DealRoomPage() {
  const { id = '' } = useParams()
  const me = useMe()
  const navigate = useNavigate()
  const toast = useToast()
  const [deal, setDeal] = useState<DealRow | null | undefined>(undefined)
  const [msgs, setMsgs] = useState<DealMessage[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [reacts, setReacts] = useState<DealReaction[]>([])
  const [sheet, setSheet] = useState<DealMessage | null>(null)
  const rKey = msgs.map((m) => m.id).join(',')
  useEffect(() => { if (rKey) void listDealReactions(rKey.split(',')).then(setReacts) }, [rKey])
  const [confirmDone, setConfirmDone] = useState(false)
  const [tab, setTab] = useState<'overview' | 'chat' | 'terms' | 'history'>('chat')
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
  const rKeyRef = useRef(rKey)
  rKeyRef.current = rKey
  useEffect(() => subscribeDealReactions(() => { if (rKeyRef.current) void listDealReactions(rKeyRef.current.split(',')).then(setReacts) }), [])
  useEffect(() => { setScreenSecure(true); return () => setScreenSecure(false) }, [])
  useEffect(() => { if (tab === 'chat') endRef.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, tab])

  if (deal === undefined) return <Spinner label="Loading" />
  if (!deal) return <><PageHeader title="Safe Deal" back="/deals" /><ErrorState message="This deal is not available." /></>

  const mine = deal.members.find((m) => m.user_id === me.id)
  const canClose = mine?.role === 'admin' && deal.status === 'open'
  const isParty = mine?.role === 'creator' || mine?.role === 'party'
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

  const creator = deal.members.find((m) => m.role === 'creator')?.profile
  const other = deal.members.find((m) => m.role === 'party')?.profile
  const nm = (p: typeof creator) => p?.display_name || p?.username || 'Waiting…'
  const isListing = !!deal.listing_id
  const st = dealStatus(deal)
  const lastText = [...msgs].reverse().find((m) => m.kind === 'text')
  const lastDay = (i: number) => i === 0 || new Date(msgs[i - 1].created_at).toDateString() !== new Date(msgs[i].created_at).toDateString()
  const stageButtons = deal.status === 'open' && (isParty || canClose || canAsk) ? (
    <div className="sd-actions">
      {isParty && deal.stage === 'agreed' ? <button type="button" className="sd-ghost" onClick={() => void setDealStage(id, 'paid').catch((err) => toast.error(errorMessage(err)))}>I sent the payment</button> : null}
      {isParty && deal.stage !== 'delivered' ? <button type="button" className="sd-ghost" onClick={() => void setDealStage(id, 'delivered').catch((err) => toast.error(errorMessage(err)))}>Item / service delivered</button> : null}
      {canClose ? <button type="button" className="sd-ghost" style={{ background: 'var(--sd-dark)', color: 'var(--sd-on-dark)' }} onClick={() => setConfirmDone(true)}>Mark deal completed</button> : null}
      {canAsk ? <button type="button" className="sd-ghost" onClick={() => void sendDealMessage(id, '@admin Please close this deal.').catch((err) => toast.error(errorMessage(err)))}>Ask @admin to close this deal</button> : null}
      {canClose ? <button type="button" className="sd-ghost" onClick={() => setConfirmClose(true)}>Close this deal</button> : null}
    </div>
  ) : null
  const pill = (p: { label: string; tone: string }) => <span className={`sd-badge sd-badge--${p.tone}`}>{p.label}</span>

  return (
    <div className="chat-view sd sd-room">
      <header className="sd-head">
        <div className="sd-bar">
          <IconButton label="Back" onClick={() => navigate('/deals')}><ArrowLeft size={22} /></IconButton>
          <span>Transaction space</span>
        </div>
        <section className="sd-hero sd-hero--room">
          <div className="sd-hero__top"><span className="sd-eyebrow">Deal · {dealCode(deal)}</span><span className={`sd-badge sd-badge--${st.tone}`}>{st.label}</span></div>
          <div className="sd-amount">{deal.amount_note || '—'}</div>
          <div className="sd-hero__title">{deal.title}</div>
          <div className="sd-parties">
            <div><span className="sd-eyebrow">{isListing ? 'Buyer' : 'Creator'}</span><strong>{creator?.id === me.id ? 'You' : nm(creator)}</strong></div>
            <ArrowLeftRight size={18} aria-hidden style={{ color: 'var(--sd-lime)', flex: 'none' }} />
            <div><span className="sd-eyebrow">{isListing ? 'Seller' : 'Other person'}</span><strong>{other?.id === me.id ? 'You' : nm(other)}</strong></div>
          </div>
        </section>
        <nav className="sd-tabs" role="tablist" aria-label="Deal sections">
          {([['overview', 'Overview', LayoutGrid], ['chat', 'Chat', MessageCircle], ['terms', 'Terms', FileText], ['history', 'History', History]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="sd-tab" onClick={() => setTab(k)}><Icon size={20} aria-hidden />{label}</button>
          ))}
        </nav>
      </header>

      {tab === 'chat' ? (
        <>
          <div className="chat-scroll" role="log" aria-live="polite" aria-label="Deal conversation">
            {msgs.map((m, i) => {
              const day = lastDay(i) ? <div className="chat-day">{new Date(m.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div> : null
              if (m.kind === 'system') return <div key={m.id} className="chat-item">{day}<p className="small muted" style={{ textAlign: 'center', margin: '4px 12px' }}>{withNames(m.content)}</p></div>
              const mineMsg = m.sender_id === me.id
              const sm = deal.members.find((x) => x.user_id === m.sender_id)
              const who = sm?.profile
              return (
                <div key={m.id} className="chat-item">
                  {day}
                  <div className={`bubble-row ${mineMsg ? 'bubble-row--me' : ''}`} style={{ alignItems: 'flex-end', gap: 6 }}>
                    {!mineMsg ? <Link to={who ? `/u/${who.username}` : '#'} aria-label="Open profile"><Avatar src={who?.avatar_url} name={who?.display_name || who?.username} size="sm" /></Link> : null}
                    <div className={`bubble bubble--tap ${mineMsg ? 'bubble--me' : 'bubble--them'}`} {...longPress(() => setSheet(m))}>
                      {!mineMsg ? <div className="small" style={{ fontWeight: 600 }}>{who?.display_name || who?.username || 'Someone'}{sm?.role === 'admin' ? ' · Admin' : ''}</div> : null}
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{withNames(m.content)}</div>
                      <div className="bubble__time">{clockTime(m.created_at)}</div>
                    </div>
                  </div>
                  {reacts.some((r) => r.message_id === m.id) ? (
                    <div className={`reactions ${mineMsg ? 'reactions--me' : ''}`}>
                      {[...new Set(reacts.filter((r) => r.message_id === m.id).map((r) => r.emoji))].map((e) => (
                        <span key={e} className="reaction-chip">{e} {reacts.filter((r) => r.message_id === m.id && r.emoji === e).length}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
            <div ref={endRef} />
          </div>
          {suggestions.length ? (
            <div className="sd-sugg" role="listbox" aria-label="Suggestions">
              {suggestions.map((x) => (
                <button key={x.key} type="button" role="option" aria-selected={false} onClick={() => setText(text.slice(0, at ? at.index + at[1].length : 0) + x.insert)}>{x.label}</button>
              ))}
            </div>
          ) : null}
          {stageButtons}
          {deal.status === 'open' ? (
            <form className="glass composer" onSubmit={(e) => void send(e)}>
              <textarea
                rows={1}
                aria-label="Message"
                placeholder="Message  (type @ for suggestions)"
                maxLength={2000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); void send(e as unknown as FormEvent) } }}
              />
              <IconButton label="Send message" type="submit" disabled={sending || !text.trim()} active={!!text.trim()}><Send size={22} /></IconButton>
            </form>
          ) : null}
        </>
      ) : (
        <div className="chat-scroll">
          {tab === 'overview' ? (
            <div className="stack" style={{ gap: 14 }}>
              <section className="sd-card">
                <h2 className="sd-h" style={{ margin: 0 }}>Transaction journey</h2>
                <div className="sd-journey">
                  <div className="sd-row"><span>Agreement</span>{pill(agreementPill(deal))}</div>
                  <div className="sd-row"><span>Payment</span>{pill(paymentPill(deal))}</div>
                  <div className="sd-row"><span>Delivery</span>{pill(deliveryPill(deal))}</div>
                  <div className="sd-row"><span>Completion</span>{pill(completionPill(deal))}</div>
                </div>
                <p className="small" style={{ margin: 0, color: 'var(--sd-muted)' }}>Payment and delivery are marked by the people in the deal. iConnecto does not check them.</p>
              </section>
              {stageButtons}
              <section className="sd-card">
                <h2 className="sd-h" style={{ margin: 0 }}>Latest conversation</h2>
                <p style={{ margin: 0, color: 'var(--sd-muted)' }}>{lastText ? lastText.content.slice(0, 140) : 'No messages yet.'}</p>
                <button type="button" className="sd-ghost" onClick={() => setTab('chat')}>Open chat</button>
              </section>
              <section className="sd-card">
                <h2 className="sd-h" style={{ margin: 0 }}>People</h2>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  {deal.members.map((m) => (
                    <Link key={m.user_id} to={m.profile ? `/u/${m.profile.username}` : '#'} className="chip" style={{ gap: 6 }}>
                      <Avatar src={m.profile?.avatar_url} name={m.profile?.display_name || m.profile?.username} size="sm" />
                      {m.role === 'admin' ? <ShieldCheck size={14} aria-hidden /> : null} {m.profile?.display_name || m.profile?.username || 'User'}{m.role === 'admin' ? ' · Admin' : ''}
                    </Link>
                  ))}
                </div>
              </section>
            </div>
          ) : null}
          {tab === 'terms' ? (
            <div className="stack" style={{ gap: 14 }}>
              <section className="sd-card">
                <div><span className="sd-eyebrow">Amount</span><p style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 600 }}>{deal.amount_note || '—'}</p></div>
                <div><span className="sd-eyebrow">Terms</span><p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap' }}>{deal.terms || 'No terms were written.'}</p></div>
                {isListing ? <Link to={`/market/${deal.listing_id}`} className="sd-ghost">View the listing</Link> : null}
              </section>
              {showToken ? (
                <section className="sd-card">
                  <span className="sd-eyebrow">Invite token</span>
                  <div className="row" style={{ gap: 8 }}>
                    <strong className="grow" style={{ letterSpacing: 3, fontSize: 22 }}>{deal.token}</strong>
                    <button type="button" className="sd-ghost" onClick={() => void navigator.clipboard?.writeText(deal.token).then(() => toast.show('Token copied'), () => undefined)}><Copy size={16} aria-hidden /> Copy</button>
                  </div>
                </section>
              ) : null}
              <div className="sd-note"><ShieldCheck size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} /><span>{DEAL_NOTICE}</span></div>
              {deal.status === 'closed' ? <p className="small"><strong>This deal is closed.</strong></p> : null}
            </div>
          ) : null}
          {tab === 'history' ? (
            <section className="sd-card">
              <ul className="sd-timeline" style={{ margin: 0, padding: 0 }}>
                {msgs.filter((m) => m.kind === 'system').map((m) => (
                  <li key={m.id}><i /><span>{withNames(m.content)}<small>{new Date(m.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></span></li>
                ))}
                {!msgs.some((m) => m.kind === 'system') ? <li><i /><span>Nothing yet.</span></li> : null}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      <Dialog open={sheet !== null} title="Message" onClose={() => setSheet(null)}>
        <div className="reaction-pick" role="group" aria-label="React">
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              className="reaction-pick__btn"
              aria-label={`React ${e}`}
              disabled={deal?.status !== 'open'}
              onClick={() => {
                const m = sheet
                setSheet(null)
                if (!m) return
                const mine = reacts.find((r) => r.message_id === m.id && r.user_id === me.id)?.emoji
                reactDealMessage(m.id, mine === e ? null : e).then(() => listDealReactions(msgs.map((x) => x.id)).then(setReacts), (er) => toast.error(errorMessage(er)))
              }}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="menu" style={{ boxShadow: 'none', background: 'transparent' }}>
          <button type="button" className="menu__item" onClick={() => { const m = sheet; setSheet(null); if (m) void navigator.clipboard?.writeText(m.content).then(() => toast.show('Copied'), () => toast.error('Could not copy')) }}><Copy size={18} /> Copy</button>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Safe Deal messages can not be deleted or edited. They are the record of the deal.</p>
      </Dialog>
      <ConfirmDialog
        open={confirmDone}
        title="Mark as completed?"
        message="The deal will be closed as completed. iConnecto does not check payment or delivery."
        confirmLabel="Complete"
        onClose={() => setConfirmDone(false)}
        onConfirm={async () => { await setDealStage(id, 'completed'); setConfirmDone(false); await reload() }}
      />
      <ConfirmDialog
        open={confirmClose}
        title="Close this deal?"
        message="No more messages can be sent. The record stays visible to everyone in the deal."
        confirmLabel="Close deal"
        onClose={() => setConfirmClose(false)}
        onConfirm={async () => { await closeDeal(id); setConfirmClose(false); await reload() }}
      />
    </div>
  )
}
