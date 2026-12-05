import { useState } from 'react'
import { X } from 'lucide-react'

/** Victory Day of Bangladesh is on 16 December. The banner is shown on the 15th and 16th (Dhaka time), once per open until it is closed. */
const KEY = 'iconnecto.victory.closed'

function dhakaParts(): { year: number; month: number; day: number } {
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date())
    const n = (t: string) => Number(p.find((x) => x.type === t)?.value)
    return { year: n('year'), month: n('month'), day: n('day') }
  } catch {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }
  }
}

export function VictoryBanner() {
  const t = dhakaParts()
  const on = t.month === 12 && (t.day === 15 || t.day === 16)
  const mark = `${t.year}-${t.day}`
  const [closed, setClosed] = useState(() => {
    try { return sessionStorage.getItem(KEY) === mark } catch { return false }
  })
  if (!on || closed) return null
  const close = () => {
    setClosed(true)
    try { sessionStorage.setItem(KEY, mark) } catch { /* the banner just shows again next time */ }
  }
  return (
    <div className="victory" role="status">
      <span className="victory__sun" aria-hidden />
      <span className="victory__text">
        <strong>মহান বিজয় দিবসের শুভেচ্ছা</strong>
        <span className="small">১৬ ডিসেম্বর — ত্রিশ লক্ষ শহীদ ও বীর মুক্তিযোদ্ধাদের প্রতি গভীর শ্রদ্ধা। জয় বাংলা।</span>
      </span>
      <button type="button" className="victory__x" aria-label="Close" onClick={close}><X size={18} aria-hidden /></button>
    </div>
  )
}
