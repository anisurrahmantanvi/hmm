import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, Car, ChevronRight, Headphones, LayoutGrid, Laptop, PackageSearch, Plus, Search, Share2, ShieldCheck, ShoppingBag, Shirt, Smartphone, Sofa, Tag, Wrench, type LucideIcon } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { IconButton } from '@/components/ui/Button'
import { EmptyState, Spinner } from '@/components/ui/Feedback'
import { useToast } from '@/components/ui/Toast'
import { useAsync } from '@/hooks/common'
import { appUrl } from '@/lib/base'
import { formatPrice, listCategories, searchListings } from '@/services/market'

/** A picture for a category, chosen by words in its name. */
function catIcon(name: string): LucideIcon {
  const n = name.toLowerCase()
  if (/mobile|phone|tablet/.test(n)) return Smartphone
  if (/computer|laptop|pc/.test(n)) return Laptop
  if (/electronic|audio|gadget/.test(n)) return Headphones
  if (/fashion|cloth|wear|shoe/.test(n)) return Shirt
  if (/vehicle|car|bike|motor/.test(n)) return Car
  if (/home|furniture|garden|kitchen/.test(n)) return Sofa
  if (/book|education|study/.test(n)) return BookOpen
  if (/service|repair|job/.test(n)) return Wrench
  return Tag
}

/** Buy & Sell: browse and search listings, post your own. Payments are not in the app, so a deal is between buyer and seller (a Safe Deal adds an admin as mediator). */
export default function MarketHomePage() {
  const { lang } = useT()
  const nav = useNavigate()
  const toast = useToast()
  const { data: cats } = useAsync(listCategories, [])
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [aware, setAware] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setQuery(q), 350); return () => window.clearTimeout(t) }, [q])
  const { data: items, loading } = useAsync(() => searchListings({ q: query, categoryId: cat }), [query, cat])
  const catName = (c: { name: string; name_bn?: string | null }) => (lang === 'bn' && c.name_bn ? c.name_bn : c.name)
  const nameById = new Map((cats ?? []).map((c) => [c.id, catName(c)]))

  const share = async (id: string, title: string) => {
    const url = appUrl(`/market/${id}`)
    try {
      if (navigator.share) await navigator.share({ title, url })
      else { await navigator.clipboard.writeText(url); toast.show('Link copied') }
    } catch { /* the person closed the share sheet */ }
  }

  return (
    <div className="sd">
      <div className="sd-top">
        <IconButton label="Back" onClick={() => nav(-1)}><ArrowLeft size={22} /></IconButton>
        <span className="sd-eyebrow">iConnecto / Marketplace</span>
        <Link to="/market/mine" className="icon-btn" aria-label="My listings"><ShoppingBag size={22} aria-hidden /></Link>
      </div>
      <div>
        <h1 className="sd-title">Discover &amp; Buy.</h1>
        <p className="sd-sub">Find something worth having.</p>
      </div>

      <label className="sd-search">
        <Search size={18} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search anything…" aria-label="Search listings" />
      </label>

      <div>
        <button type="button" className="sd-aware" aria-expanded={aware} onClick={() => setAware(!aware)}>
          <ShieldCheck size={22} aria-hidden style={{ flex: 'none' }} />
          <span><strong>Shop with awareness</strong><small>Meet safely and verify before payment.</small></span>
          <ChevronRight size={20} aria-hidden className="chev" />
        </button>
        {aware ? <p className="sd-aware-body">Payments are not available in the app. Meet in a safe public place, check the item before you pay, and never send money in advance to someone you do not know. For bigger deals, open a Safe Deal from the listing: an iConnecto admin joins as mediator, but iConnecto does not hold the money.</p> : null}
      </div>

      {cats && cats.length ? (
        <>
          <div className="sd-sec"><h2>Browse categories</h2></div>
          <div className="sd-cats">
            <button type="button" className="sd-cat" aria-pressed={cat === null} onClick={() => setCat(null)}><LayoutGrid size={22} aria-hidden />All</button>
            {cats.map((c) => {
              const Icon = catIcon(c.name)
              return <button key={c.id} type="button" className="sd-cat" aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}><Icon size={22} aria-hidden />{catName(c)}</button>
            })}
          </div>
        </>
      ) : null}

      <div className="sd-sec">
        <h2>Fresh finds</h2>
        {cat || query ? <button type="button" onClick={() => { setCat(null); setQ(''); setQuery('') }}>View all →</button> : null}
      </div>
      {loading ? <Spinner label="Loading" /> : null}
      {items && items.length === 0 ? <EmptyState icon={<PackageSearch size={28} />} title="No listings found" body="Be the first to sell something here." /> : null}
      <div className="sd-grid">
        {(items ?? []).map((l) => (
          <div key={l.id} className="sd-prod">
            <Link to={`/market/${l.id}`} style={{ display: 'contents' }}>
              <div className="sd-prod__img">{l.media[0] ? <img src={l.media[0].url} alt="" loading="lazy" /> : null}</div>
              <div className="sd-prod__body">
                {l.category_id && nameById.get(l.category_id) ? <span className="sd-prod__cat">{nameById.get(l.category_id)}</span> : null}
                <span className="t">{l.title}</span>
                <strong>{formatPrice(l.price_paisa)}</strong>
                {l.location ? <span className="m">{l.location}</span> : null}
              </div>
            </Link>
            <button type="button" className="sd-prod__share" aria-label={`Share ${l.title}`} onClick={() => void share(l.id, l.title)}><Share2 size={17} aria-hidden /></button>
          </div>
        ))}
      </div>

      <Link to="/market/sell" className="sd-primary" style={{ color: 'var(--sd-on-dark)' }}><Plus size={18} aria-hidden /> Sell something</Link>
    </div>
  )
}
