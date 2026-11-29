import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Handshake, KeyRound, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState, Spinner } from '@/components/ui/Feedback'
import { GlassPanel } from '@/components/ui/GlassPanel'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { useAsync } from '@/hooks/common'
import { timeAgo } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { createDeal, joinDeal, listMyDeals } from '@/services/deals'
import { DEAL_NOTICE } from './dealNotice'

export default function DealsHubPage() {
  const nav = useNavigate()
  const toast = useToast()
  const { data: deals, loading } = useAsync(listMyDeals, [])
  const [token, setToken] = useState('')
  const [title, setTitle] = useState('')
  const [terms, setTerms] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'join' | 'create'>('join')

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

  return (
    <>
      <PageHeader title="Safe Deal" back="/messages" />
      <div className="stack">
        <GlassPanel padded className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <ShieldAlert size={22} aria-hidden style={{ flex: 'none', marginTop: 2 }} />
          <p className="small" style={{ margin: 0 }}>{DEAL_NOTICE}</p>
        </GlassPanel>

        <div className="chip-row" role="group" aria-label="Safe Deal action">
          <button type="button" className="chip" aria-pressed={mode === 'join'} onClick={() => setMode('join')}><KeyRound size={14} aria-hidden /> I have a token</button>
          <button type="button" className="chip" aria-pressed={mode === 'create'} onClick={() => setMode('create')}><Handshake size={14} aria-hidden /> Create a deal</button>
        </div>

        {mode === 'join' ? (
          <GlassPanel padded className="stack">
            <input className="input" value={token} onChange={(e) => setToken(e.target.value.toUpperCase())} placeholder="Invite token" aria-label="Invite token" maxLength={16} autoCapitalize="characters" autoComplete="off" onKeyDown={(e) => { if (e.key === 'Enter') void join() }} />
            <Button variant="primary" onClick={() => void join()} disabled={busy || !token.trim()}>{busy ? 'Opening…' : 'Open deal chat'}</Button>
          </GlassPanel>
        ) : (
          <GlassPanel padded className="stack">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is the deal? (e.g. Used phone sale)" aria-label="Deal title" maxLength={120} />
            <input className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Agreed amount, if any (e.g. ৳15,000)" aria-label="Amount" maxLength={60} />
            <textarea className="input" rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="Terms: what each side will do" aria-label="Terms" maxLength={2000} />
            <Button variant="primary" onClick={() => void create()} disabled={busy}>{busy ? 'Creating…' : 'Create deal and get token'}</Button>
            <p className="small muted">You get an invite token to send to the other person. An iConnecto admin is added to the chat automatically.</p>
          </GlassPanel>
        )}

        <h2 className="section-title">Your deals</h2>
        {loading ? <Spinner label="Loading" /> : null}
        {deals && !deals.length ? <EmptyState icon={<Handshake size={28} />} title="No deals yet" body="Create a deal or enter a token you were given." /> : null}
        {(deals ?? []).map((d) => (
          <Link key={d.id} to={`/deals/${d.id}`} className="glass row" style={{ padding: 12, borderRadius: 14, gap: 10 }}>
            <span className="grow"><strong>{d.title}</strong><span className="small muted" style={{ display: 'block' }}>{d.status === 'open' ? 'Open' : 'Closed'} · {timeAgo(d.created_at)}{d.amount_note ? ` · ${d.amount_note}` : ''}</span></span>
          </Link>
        ))}
      </div>
    </>
  )
}
