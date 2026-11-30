import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Handshake, MessageCircle, ShieldCheck } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { IconButton } from '@/components/ui/Button'
import { ErrorState, Spinner } from '@/components/ui/Feedback'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { useAsync } from '@/hooks/common'
import { timeAgo } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { getOrCreateDm, sendMessage } from '@/services/chat'
import { appUrl } from '@/lib/base'
import { startListingDeal } from '@/services/deals'
import { CONDITIONS, deleteListing, formatPrice, getListing, setListingStatus } from '@/services/market'

export default function MarketListingPage() {
  const { id = '' } = useParams()
  const me = useMe()
  const nav = useNavigate()
  const toast = useToast()
  const [tick, setTick] = useState(0)
  const { data: l, loading } = useAsync(() => getListing(id), [id, tick])
  const [photo, setPhoto] = useState(0)
  if (loading) return <Spinner label="Loading" />
  if (!l) return <><PageHeader title="Listing" back="/market" /><ErrorState message="This listing is not available." /></>
  const mine = l.seller_id === me.id
  const name = l.seller?.display_name || l.seller?.username || 'Seller'
  const act = async (fn: () => Promise<void>, msg: string, then?: () => void) => {
    try { await fn(); toast.show(msg); then ? then() : setTick((t) => t + 1) } catch (e) { toast.error(errorMessage(e)) }
  }
  /** Sends the seller a message with the product name, price and link, so they know which listing this is about (once per listing every 6 hours). */
  const introduceListing = async (chatId: string) => {
    const key = `iconnecto.listingMsg.${l.id}`
    try { const last = Number(localStorage.getItem(key)); if (last && Date.now() - last < 6 * 3600_000) return } catch { /* storage unavailable: send anyway */ }
    await sendMessage(chatId, `Hi! I am interested in this listing:\n${l.title} · ${formatPrice(l.price_paisa)}\n${appUrl(`/market/${l.id}`)}`)
    try { localStorage.setItem(key, String(Date.now())) } catch { /* ignore */ }
  }
  return (
    <div className="sd" style={{ margin: '4px 0 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconButton label="Back" onClick={() => nav('/market')}><ArrowLeft size={22} /></IconButton>
        <div>
          <div className="sd-eyebrow">iConnecto / Marketplace</div>
          <h1 className="sd-title" style={{ fontSize: 24 }}>Listing</h1>
        </div>
      </div>
      {l.media.length ? (
        <>
          <img className="sd-photo" src={l.media[photo]?.url} alt={l.title} />
          {l.media.length > 1 ? <div className="sd-thumbs">{l.media.map((m, i) => <button key={m.url} type="button" aria-label={`Photo ${i + 1}`} aria-current={i === photo} onClick={() => setPhoto(i)}><img src={m.url} alt="" /></button>)}</div> : null}
        </>
      ) : null}
      <section className="sd-card">
        <div className="sd-deal__top"><span className="sd-eyebrow">{[l.condition ? CONDITIONS.find((c) => c.value === l.condition)?.label : null, l.location].filter(Boolean).join(' · ') || 'Listing'}</span>{l.status !== 'published' ? <span className="sd-badge">{l.status}</span> : null}</div>
        <div className="sd-amount" style={{ color: 'var(--sd-ink)' }}>{formatPrice(l.price_paisa)}{l.negotiable ? <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--sd-muted)' }}> · negotiable</span> : null}</div>
        <p style={{ margin: 0, fontSize: 17 }}>{l.title}</p>
        <span className="small" style={{ color: 'var(--sd-muted)' }}>{timeAgo(l.created_at)}</span>
        {l.description ? <p style={{ whiteSpace: 'pre-wrap', margin: 0, color: 'var(--sd-muted)' }}>{l.description}</p> : null}
      </section>
      {l.seller ? (
        <Link to={`/u/${l.seller.username}`} className="sd-seller">
          <Avatar src={l.seller.avatar_url} name={name} /><span className="n"><strong>{name}</strong><span className="small" style={{ color: 'var(--sd-muted)' }}>Seller</span></span>
        </Link>
      ) : null}
      {mine ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {l.status === 'published' ? <button type="button" className="sd-ghost" onClick={() => void act(() => setListingStatus(l.id, 'sold'), 'Marked as sold')}>Mark as sold</button> : null}
          {l.status === 'published' ? <button type="button" className="sd-ghost" onClick={() => void act(() => setListingStatus(l.id, 'paused'), 'Paused')}>Pause</button> : null}
          {l.status !== 'published' ? <button type="button" className="sd-ghost" onClick={() => void act(() => setListingStatus(l.id, 'published'), 'Published again')}>Publish again</button> : null}
          <button type="button" className="sd-ghost" onClick={() => { if (window.confirm('Delete this listing?')) void act(() => deleteListing(l.id), 'Deleted', () => nav('/market/mine', { replace: true })) }}>Delete</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {l.status === 'published' ? <button type="button" className="sd-primary" onClick={() => void act(async () => { nav(`/deals/${await startListingDeal(l.id)}`) }, 'Safe Deal started')}><Handshake size={18} aria-hidden /> Start Safe Deal</button> : null}
          <button type="button" className="sd-ghost" onClick={() => void act(async () => { const chat = await getOrCreateDm(l.seller_id); await introduceListing(chat); nav(`/messages/${chat}`) }, 'Opening chat')}><MessageCircle size={18} aria-hidden /> Message seller</button>
        </div>
      )}
      {!mine ? <div className="sd-note"><ShieldCheck size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} /><span>Payments are not in the app. A Safe Deal adds an iConnecto admin as mediator but does not hold money. Check the item before you pay, and meet in a safe public place.</span></div> : null}
    </div>
  )
}
