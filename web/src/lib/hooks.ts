import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type DependencyList } from 'react'
import { ApiError } from './api'
import type { Freshness } from './payRule'
import { connectionBreaks, isCurrent, isFromServer, isSavedCopy, watchConnection } from './savedCopy'

type Read = {
  ok: boolean
  /** When it was asked, and when it finished. */
  from: number
  at: number
  /** How many times the connection had broken when this was asked. */
  asked: number
}

export type AsyncState<T> = {
  data: T | null
  loading: boolean
  error: string | null
  errorStatus: number | null
  /** How the last finished read went, and when. Null until one finishes. A retry doesn't clear it. */
  read: Read | null
  reload: () => Promise<void>
}

export function useAsync<T>(loader: () => Promise<T>, deps: DependencyList = []): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const [read, setRead] = useState<Read | null>(null)
  const loaderRef = useRef(loader)
  const requestIdRef = useRef(0)
  // Drawn again the moment the connection breaks, so a payment link doesn't outlive it.
  useSyncExternalStore(watchConnection, connectionBreaks, connectionBreaks)

  useEffect(() => {
    loaderRef.current = loader
  }, [loader])

  const reload = useCallback(async () => {
    const requestId = ++requestIdRef.current
    const asked = connectionBreaks()
    const from = Date.now()
    setLoading(true)
    setError(null)
    setErrorStatus(null)
    try {
      const result = await loaderRef.current()
      if (requestId === requestIdRef.current) {
        setData(result)
        setRead({ ok: true, from, at: Date.now(), asked })
      }
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err instanceof Error ? err.message : 'Something went wrong')
        setErrorStatus(err instanceof ApiError ? err.status : null)
        setRead({ ok: false, from, at: Date.now(), asked })
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, deps)

  useEffect(() => {
    void reload()
    return () => {
      requestIdRef.current += 1
    }
  }, [reload])

  return { data, loading, error, errorStatus, read, reload }
}

/** How far a page's answer can be trusted with money, by when it was asked for. The words are in lib/payRule. */
export function readFreshness({ read, loading }: { read: Read | null; loading: boolean }, payload: unknown, limit: number): Freshness {
  if (!read?.ok || !isFromServer(payload)) return 'old'
  const held = read.asked === connectionBreaks()
  if (held && isCurrent(payload) && Date.now() - read.from < limit) return 'fresh'
  return loading || (held && navigator.onLine !== false) ? 'asking' : 'old'
}

/** The page is showing an older copy, whether the read failed or the phone answered from what it kept. */
export function readIsStale({ error }: { error: string | null }, payload: unknown) {
  return Boolean(payload) && (Boolean(error) || isSavedCopy(payload))
}

const waitingPages = new Set<() => void>()

/** The server is back: every page that keeps itself current reads again. */
export function refreshPages() {
  waitingPages.forEach((run) => run())
}

const RETURN_MS = 60_000
/**
 * Keeps a page current. The next read is planned only once the last one has
 * finished, so a slow connection gets every answer it waits for. Coming back to
 * the tab or back online reads again too.
 */
export function useRefresh({ loading, read, reload }: Pick<AsyncState<unknown>, 'loading' | 'read' | 'reload'>, every?: number) {
  useEffect(() => {
    if (loading || !read) return undefined
    const run = () => { if (document.visibilityState !== 'hidden') void reload() }
    const back = () => { if (read.asked !== connectionBreaks() || Date.now() - read.at >= (every ?? RETURN_MS)) run() }
    // The connection broke while this answer was on its way, so it can't be vouched for.
    if (read.ok && read.asked !== connectionBreaks()) run()
    // Offline there is nobody to ask. Coming back online reads again.
    // Counted from the last read, so a page that starts to need this later doesn't wait on an old answer.
    const timer = every ? window.setTimeout(() => { if (navigator.onLine !== false) run() }, Math.max(0, read.at + every - Date.now())) : undefined
    // A worker from an older release can't say which answers are saved ones, so read again once the new one takes over.
    const workers = navigator.serviceWorker?.controller ? navigator.serviceWorker : null
    window.addEventListener('online', run)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', back)
    workers?.addEventListener?.('controllerchange', run)
    waitingPages.add(run)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', run)
      window.removeEventListener('pageshow', back)
      document.removeEventListener('visibilitychange', back)
      workers?.removeEventListener?.('controllerchange', run)
      waitingPages.delete(run)
    }
  }, [loading, read, reload, every])
}
