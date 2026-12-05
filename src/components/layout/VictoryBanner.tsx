import { useState } from 'react'

/** Victory Day of Bangladesh is on 16 December. From 5 to 16 December (Dhaka time) a banner shows when the app opens; tapping it anywhere closes it. */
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
const bn = (n: number) => n.toLocaleString('bn-BD')

export function VictoryBanner() {
  const t = dhakaParts()
  const on = t.month === 12 && t.day >= 5 && t.day <= 16
  const mark = `${t.year}-${t.day}`
  const [closed, setClosed] = useState(() => {
    try { return sessionStorage.getItem(KEY) === mark } catch { return false }
  })
  if (!on || closed) return null
  const close = () => {
    setClosed(true)
    try { sessionStorage.setItem(KEY, mark) } catch { /* the banner just shows again next time */ }
  }
  const left = 16 - t.day
  return (
    <div className="victory" role="button" tabIndex={0} aria-label="বিজয় দিবসের ব্যানার, বন্ধ করতে চাপুন" onClick={close} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') close() }}>
      <span className="victory__sun" aria-hidden />
      <span className="victory__text">
        <strong>মহান বিজয় দিবস · ১৬ ডিসেম্বর</strong>
        <span className="small">{left === 0 ? 'আজ মহান বিজয় দিবস' : `আজ ${bn(t.day)} ডিসেম্বর · বিজয় দিবসের আর ${bn(left)} দিন বাকি`}</span>
      </span>
    </div>
  )
}
