import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, PackageSearch, Plus, Search, ShieldCheck } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { IconButton } from '@/components/ui/Button'
import { EmptyState, Spinner } from '@/components/ui/Feedback'
import { useAsync } from '@/hooks/common'
import { formatPrice, listCategories, searchListings } from '@/services/market'

/** Buy & Sell: browse and search listings, post your own. Payments are not in the app, so a deal is between buyer and seller. */
export default function MarketHomePage() {
  const { lang } = useT()
  const nav = useNavigate()
  const { data: cats } = useAsync(listCategories, [])
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  useEffect(() => { const t = window.setTimeout(() => setQuery(q), 350); return () => window.clearTimeout(t) }, [q])
  const { data: items, loading } = useAsync(() => searchListings({ q: query, categoryId: cat }), [query, cat])

  return (
    <div className="sd" style={{ margin: '4px 0 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconButton label="Back" onClick={() => nav(-1)}><ArrowLeft size={22} /></IconButton>
        <div className="grow">
          <div className="sd-eyebrow">iConnecto / Marketplace</div>
          <h1 className="sd-title">Buy &amp; Sell.</h1>
        </div>
        <Link to="/market/mine" className="small" style={{ fontWeight: 600 }}>My listings</Link>
      </div>

      <label className="sd-search">
        <Search size={18} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products and services" aria-label="Search listings" />
      </label>

      <div className="sd-note"><ShieldCheck size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} /><span>Payments are not available in the app. Meet in a safe public place, check the item before you pay, and never send money in advance to someone you do not know. For bigger deals, open a Safe Deal from the listing.</span></div>

      {cats ? (
        <div className="sd-chips">
          <button type="button" className="sd-pill" aria-pressed={cat === null} onClick={() => setCat(null)}>All</button>
          {cats.map((c) => (
            <button key={c.id} type="button" className="sd-pill" aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}>{lang === 'bn' && c.name_bn ? c.name_bn : c.name}</button>
          ))}
        </div>
      ) : null}

      {loading ? <Spinner label="Loading" /> : null}
      {items && items.length === 0 ? <EmptyState icon={<PackageSearch size={28} />} title="No listings found" body="Be the first to sell something here." /> : null}
      <div className="sd-grid">
        {(items ?? []).map((l) => (
          <Link key={l.id} to={`/market/${l.id}`} className="sd-prod">
            <div className="sd-prod__img">{l.media[0] ? <img src={l.media[0].url} alt="" loading="lazy" /> : null}</div>
            <div className="sd-prod__body">
              <strong>{formatPrice(l.price_paisa)}</strong>
              <span className="t">{l.title}</span>
              {l.location ? <span className="m">{l.location}</span> : null}
            </div>
          </Link>
        ))}
      </div>

      <Link to="/market/sell" className="sd-primary" style={{ color: 'var(--sd-on-dark)' }}><Plus size={18} aria-hidden /> Sell something</Link>
    </div>
  )
}
