import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type DependencyList } from 'react'
import { ApiError } from './api'
import { connectionBreaks, isCurrent, isSavedCopy, watchConnection } from './savedCopy'

type Read = {
  ok: boolean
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
  /** Reloads, and hands back the answer. Null when there wasn't one. */
  ask: () => Promise<T | null>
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

  const ask = useCallback(async (): Promise<T | null> => {
    const requestId = ++requestIdRef.current
    const asked = connectionBreaks()
    setLoading(true)
    setError(null)
    setErrorStatus(null)
    try {
      const result = await loaderRef.current()
      if (requestId === requestIdRef.current) {
        setData(result)
        setRead({ ok: true, at: Date.now(), asked })
      }
      return result
    } catch (err) {
      if (requestId === requestIdRef.current) {
        setError(err instanceof Error ? err.message : 'Something went wrong')
        setErrorStatus(err instanceof ApiError ? err.status : null)
        setRead({ ok: false, at: Date.now(), asked })
      }
      return null
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }, deps)
  const reload = useCallback(async () => { await ask() }, [ask])

  useEffect(() => {
    void reload()
    return () => {
      requestIdRef.current += 1
    }
  }, [reload])

  return { data, loading, error, errorStatus, read, reload, ask }
}

/** The last read worked and came from the server, so a payment link in it still stands. */
export function readIsCurrent({ read }: { read: Read | null }, payload: unknown) {
  return Boolean(read?.ok) && read?.asked === connectionBreaks() && isCurrent(payload)
}

/** The page is showing an older copy, whether the read failed or the phone answered from what it kept. */
export function readIsStale({ error }: { error: string | null }, payload: unknown) {
  return Boolean(payload) && (Boolean(error) || isSavedCopy(payload))
}

/**
 * For the moment before someone pays: `check` reads the page again and hands back
 * `find`'s address only from an answer straight off the server. `closed` is true
 * when that answer says it is no longer open.
 */
export function useAskAgain<T>({ ask }: Pick<AsyncState<T>, 'ask'>, payloadOf: (data: T) => unknown = (data) => data) {
  const [closed, setClosed] = useState(false)
  const check = async (find: (data: T) => string | null | undefined) => {
    const asked = connectionBreaks()
    setClosed(false)
    const data = await ask()
    if (!data || asked !== connectionBreaks() || !isCurrent(payloadOf(data))) return null
    const href = find(data) || null
    setClosed(!href)
    return href
  }
  return { check, closed }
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
    const timer = every ? window.setTimeout(run, every) : undefined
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
