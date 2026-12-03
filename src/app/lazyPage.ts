import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

const loaders: Array<() => Promise<unknown>> = []

/** Same as React.lazy, but remembers the loader so every screen can be downloaded quietly in the background. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(loader: () => Promise<{ default: T }>): LazyExoticComponent<T> {
  loaders.push(loader)
  return lazy(loader)
}

let started = false

/** After sign-in, fetch all screens one by one while the phone is idle, so moving between pages never waits for code. */
export function preloadPages(): void {
  if (started || typeof window === 'undefined') return
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string; effectiveType?: string } }).connection
  // Never spend mobile data on this: only on Wi-Fi/ethernet (or when the phone cannot tell and the network is fast), and not in data-saver mode.
  if (conn?.saveData) return
  if (conn?.type ? !/^(wifi|ethernet)$/.test(conn.type) : conn?.effectiveType !== '4g') return
  started = true
  let i = 0
  const idle = (fn: () => void) => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 3000 })
    else window.setTimeout(fn, 400)
  }
  const next = () => {
    if (i >= loaders.length) return
    const load = loaders[i++]
    load().catch(() => undefined).finally(() => idle(next))
  }
  window.setTimeout(() => idle(next), 1500)
}
