import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, KeyRound, Plus, ShieldCheck } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Feedback'
import { useMe } from '@/app/AuthProvider'
import { useToast } from '@/components/ui/Toast'
import { useAsync } from '@/hooks/common'
import { errorMessage } from '@/lib/supabase'
import { createDeal, joinDeal, listMyDeals } from '@/services/deals'
import { DEAL_NOTICE } from './dealNotice'
import { agreementPill, dealCode, dealStatus, deliveryPill, paymentPill } from './dealUi'

export default function DealsHubPage() {
  const nav = useNavigate()
  const toast = useToast()
  const me = useMe()
  const { data: deals, loading } = useAsync(listMyDeals, [], `deals:${me.id}`)
  const [token, setToken] = useState('')
  const [title, setTitle] = useState('')
  const [terms, setTerms] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'join' | 'create' | null>(null)

  const join = async () => {
    if (!token.trim()) return
    setBusy(true)
    try { nav(`/deals/${await joinDeal(token)}`) } catch (e) { toast.error(errorMessage(e)); setBusy(false) }
  }
  const create = async () => {
    if (title.trim().length < 3) return toast.error('Write a short title for the deal.')
    setBusy(true)
    try { const d = await createDeal(title, terms, amount); nav(`/deals/${d.id}`) } catch (e) { toast.error(errorMessage(e)); setBusy(false) }
  }

  const list = deals ?? []
  const ongoing = list.filter((d) => d.status === 'open').length
  const completed = list.filter((d) => d.stage === 'completed').length
  const closed = list.filter((d) => d.status === 'closed' && d.stage !== 'completed').length

  return (
    <div className="sd" style={{ margin: '4px 0 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconButton label="Back" onClick={() => nav('/messages')}><ArrowLeft size={22} /></IconButton>
        <div>
          <div className="sd-eyebrow">iConnecto / Private space</div>
          <h1 className="sd-title">Safe Deal.</h1>
        </div>
      </div>

      <section className="sd-hero">
        <span className="sd-tag">Your deal space</span>
        <h2>Make every deal clear.</h2>
        <p>Agree on terms, track progress and keep the whole conversation in one place, with an iConnecto admin as mediator.</p>
        <div className="sd-btns" role="group" aria-label="Safe Deal action">
          <button type="button" className="sd-btn sd-btn--lime" aria-pressed={mode === 'create'} onClick={() => setMode(mode === 'create' ? null : 'create')}><Plus size={18} aria-hidden /> New Deal</button>
          <button type="button" className="sd-btn" aria-pressed={mode === 'join'} onClick={() => setMode(mode === 'join' ? null : 'join')}><KeyRound size={18} aria-hidden /> Join Deal</button>
        </div>
      </section>

      {mode === 'join' ? (
        <section className="sd-card">
          <input className="input" value={token} onChange={(e) => setToken(e.target.value.toUpperCase())} placeholder="Invite token" aria-label="Invite token" maxLength={16} autoCapitalize="characters" autoComplete="off" onKeyDown={(e) => { if (e.key === 'Enter') void join() }} />
          <button type="button" className="sd-primary" onClick={() => void join()} disabled={busy || !token.trim()}>{busy ? 'Opening…' : 'Open deal chat'}</button>
        </section>
      ) : null}
      {mode === 'create' ? (
        <section className="sd-card">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is the deal? (e.g. Used phone sale)" aria-label="Deal title" maxLength={120} />
          <input className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Agreed amount, if any (e.g. ৳15,000)" aria-label="Amount" maxLength={60} />
          <textarea className="input" rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="Terms: what each side will do" aria-label="Terms" maxLength={2000} />
          <button type="button" className="sd-primary" onClick={() => void create()} disabled={busy}>{busy ? 'Creating…' : 'Create deal and get token'}</button>
          <p className="small" style={{ margin: 0, color: 'var(--sd-muted)' }}>You get an invite token to send to the other person. An iConnecto admin is added to the chat automatically.</p>
        </section>
      ) : null}

      <div className="sd-note"><ShieldCheck size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} /><span>{DEAL_NOTICE}</span></div>

      <h2 className="sd-h">Your overview</h2>
      <div className="sd-stats">
        <div className="sd-stat"><strong>{loading ? '—' : ongoing}</strong><span>Ongoing</span></div>
        <div className="sd-stat"><strong>{loading ? '—' : completed}</strong><span>Completed</span></div>
        <div className="sd-stat"><strong>{loading ? '—' : closed}</strong><span>Closed</span></div>
      </div>

      <h2 className="sd-h">Recent deals</h2>
      {loading ? <Spinner label="Loading" /> : null}
      {!loading && !list.length ? <div className="sd-card"><strong>No deals yet</strong><span className="small" style={{ color: 'var(--sd-muted)' }}>Create a deal or enter a token you were given.</span></div> : null}
      {list.map((d) => {
        const st = dealStatus(d)
        const ag = agreementPill(d)
        const pay = paymentPill(d)
        const del = deliveryPill(d)
        return (
          <article key={d.id} className="sd-deal">
            <div className="sd-deal__top">
              <span className="sd-eyebrow">{d.listing_id ? 'Marketplace deal' : 'Deal'}</span>
              <span className={`sd-badge sd-badge--${st.tone}`}>{st.label}</span>
            </div>
            <h3 className="sd-deal__name">{d.title}</h3>
            <div className="sd-deal__price"><strong>{d.amount_note || '—'}</strong><span>{dealCode(d)}</span></div>
            <div className="sd-row"><span>Agreement</span><b>{ag.label}</b></div>
            <div className="sd-row"><span>Payment</span><b>{pay.label}</b></div>
            <div className="sd-row"><span>Delivery</span><b>{del.label}</b></div>
            <Link to={`/deals/${d.id}`} className="sd-open">Open workspace</Link>
          </article>
        )
      })}
    </div>
  )
}
