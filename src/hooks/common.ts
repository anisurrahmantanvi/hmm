import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '@/types/db'
import { errorMessage } from '@/lib/supabase'

export function useDebounce<T>(value: T, delay = 350): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), delay)
    return () => window.clearTimeout(t)
  }, [value, delay])
  return v
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

export interface PagedState<T> {
  items: T[]
  loading: boolean
  loadingMore: boolean
  error: string | null
  hasMore: boolean
  loadMore: () => void
  reload: () => void
  setItems: (updater: (prev: T[]) => T[]) => void
}

/**
 * Cursor-paginated list loader. `fetchPage` must be stable (wrap in useCallback); when it changes the list reloads.
 * Stale responses from an older fetchPage are ignored.
 */
/** `initial` = items to show at once while the first page loads (stale-while-revalidate); they are replaced when it arrives. */
export function usePaged<T>(fetchPage: (cursor: string | null) => Promise<Page<T>>, enabled = true, initial?: T[]): PagedState<T> {
  const [items, setItemsState] = useState<T[]>(initial ?? [])
  const [loading, setLoading] = useState(enabled && !initial?.length)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const generation = useRef(0)
  const busy = useRef(false)
  const itemsRef = useRef<T[]>(items)
  const keepStale = useRef(!!initial?.length)
  itemsRef.current = items

  const run = useCallback(
    async (reset: boolean, from: string | null) => {
      const gen = reset ? ++generation.current : generation.current
      busy.current = true
      if (reset && !(keepStale.current && itemsRef.current.length)) setLoading(true)
      else if (!reset) setLoadingMore(true)
      setError(null)
      try {
        const page = await fetchPage(from)
        if (gen !== generation.current) return
        setItemsState((prev) => (reset ? page.items : [...prev, ...page.items]))
        setCursor(page.nextCursor)
        setHasMore(page.nextCursor !== null)
      } catch (e) {
        if (gen !== generation.current) return
        setError(errorMessage(e))
      } finally {
        if (gen === generation.current) {
          setLoading(false)
          setLoadingMore(false)
          busy.current = false
        }
      }
    },
    [fetchPage],
  )

  useEffect(() => {
    if (!enabled) {
      setItemsState([])
      setLoading(false)
      setHasMore(false)
      return
    }
    void run(true, null)
  }, [run, enabled])

  const loadMore = useCallback(() => {
    if (busy.current || !hasMore || !cursor) return
    void run(false, cursor)
  }, [run, hasMore, cursor])

  const reload = useCallback(() => void run(true, null), [run])
  const setItems = useCallback((updater: (prev: T[]) => T[]) => setItemsState(updater), [])

  return { items, loading, loadingMore, error, hasMore, loadMore, reload, setItems }
}

/** Calls onVisible when the sentinel element scrolls into view (infinite scroll). */
export function useInfiniteSentinel(onVisible: () => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null)
  const cb = useRef(onVisible)
  cb.current = onVisible
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && cb.current(), { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [enabled])
  return ref
}

const memCache = new Map<string, unknown>()
const LS_PREFIX = 'ic:c:'

function readCache<T>(key: string | undefined): T | null {
  if (!key) return null
  if (memCache.has(key)) return memCache.get(key) as T
  if (key.startsWith('auto:')) return null // automatic keys live in memory only
  try {
    const raw = localStorage.getItem(LS_PREFIX + key)
    if (raw) {
      const v = JSON.parse(raw) as T
      memCache.set(key, v)
      return v
    }
  } catch { /* storage may be blocked: just no cache */ }
  return null
}

function writeCache(key: string | undefined, value: unknown) {
  if (!key || value == null) return
  memCache.set(key, value)
  if (memCache.size > 300) memCache.delete(memCache.keys().next().value as string) // keep memory small: drop the oldest
  if (key.startsWith('auto:')) return
  try {
    const raw = JSON.stringify(value)
    if (raw.length < 200_000) localStorage.setItem(LS_PREFIX + key, raw)
  } catch { /* quota or blocked: memory cache still works */ }
}

/** Forget every saved page snapshot (called on sign-out so the next person never sees someone else's data). */
export function clearPageCache() {
  memCache.clear()
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(LS_PREFIX)) localStorage.removeItem(k)
  } catch { /* ignore */ }
}

/**
 * Runs an async loader once per dependency change with loading/error state.
 * With `cacheKey` (must include the user id and anything the result depends on) the last result is shown at once
 * while fresh data loads in the background, so pages open instantly.
 */
function autoKey(loader: () => unknown, deps: unknown[]): string | undefined {
  try {
    const src = loader.toString()
    let h = 0
    for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) | 0
    return `auto:${h}:${JSON.stringify(deps)}`
  } catch { return undefined }
}

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[], explicitKey?: string) {
  // No key given: remember the last result in memory only (never on disk), so going back to a page shows it instantly while fresh data loads.
  const cacheKey = explicitKey ?? autoKey(loader, deps)
  const [data, setData] = useState<T | null>(() => readCache<T>(cacheKey))
  const [loading, setLoading] = useState(() => readCache<T>(cacheKey) == null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    const cached = readCache<T>(cacheKey)
    if (cached != null) {
      setData(cached)
      setLoading(false)
    } else setLoading(true)
    setError(null)
    loader()
      .then((d) => {
        if (cancelled) return
        setData(d)
        writeCache(cacheKey, d)
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, cacheKey])
  return { data, setData, loading, error, reload: () => setTick((t) => t + 1) }
}
