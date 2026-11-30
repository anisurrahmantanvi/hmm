import { Link } from 'react-router-dom'
import { ShoppingBag } from 'lucide-react'
import { useAsync } from '@/hooks/common'
import { CONDITIONS, formatPrice, getListing, type Listing } from '@/services/market'

const cache = new Map<string, Promise<Listing | null>>()
const load = (id: string) => {
  let p = cache.get(id)
  if (!p) { p = getListing(id).catch(() => null); cache.set(id, p) }
  return p
}

/** A message that shares a marketplace link shows the product in a small card (title, price, place). */
export function ListingCard({ id }: { id: string }) {
  const { data } = useAsync(() => load(id), [id])
  if (!data) return null
  const cond = data.condition ? CONDITIONS.find((c) => c.value === data.condition)?.label : null
  return (
    <Link to={`/market/${id}`} className="sd-lcard">
      <span className="e"><ShoppingBag size={14} aria-hidden /> Marketplace listing</span>
      <b>{data.title}</b>
      <div className="p">{formatPrice(data.price_paisa)}</div>
      <div className="m">{[data.location, cond].filter(Boolean).join(' · ')}</div>
    </Link>
  )
}
