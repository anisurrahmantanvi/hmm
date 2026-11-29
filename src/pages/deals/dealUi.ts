import type { DealRow } from '@/services/deals'

export type Tone = 'ok' | 'warn' | 'idle'
export interface Pill { label: string; tone: Tone }

/** Short code shown on cards, e.g. IC-3F9A. It is not secret and cannot be used to join a deal. */
export const dealCode = (d: DealRow): string => `IC-${d.id.slice(0, 4).toUpperCase()}`
const parties = (d: DealRow) => d.members.filter((m) => m.role !== 'admin').length

export function dealStatus(d: DealRow): Pill {
  if (d.stage === 'completed') return { label: 'Completed', tone: 'ok' }
  if (d.status === 'closed') return { label: 'Closed', tone: 'idle' }
  return { label: 'In progress', tone: 'warn' }
}
export function agreementPill(d: DealRow): Pill {
  return parties(d) >= 2 ? { label: 'Confirmed', tone: 'ok' } : { label: 'Waiting for the other person', tone: 'warn' }
}
export function paymentPill(d: DealRow): Pill {
  return d.stage === 'agreed' ? { label: 'Pending', tone: 'warn' } : { label: 'Sent', tone: 'ok' }
}
export function deliveryPill(d: DealRow): Pill {
  return d.stage === 'delivered' || d.stage === 'completed' ? { label: 'Delivered', tone: 'ok' } : { label: 'Not started', tone: 'idle' }
}
export function completionPill(d: DealRow): Pill {
  if (d.stage === 'completed') return { label: 'Completed', tone: 'ok' }
  return d.status === 'closed' ? { label: 'Closed', tone: 'idle' } : { label: 'Upcoming', tone: 'idle' }
}
