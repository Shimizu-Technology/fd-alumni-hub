/**
 * Offline, the service worker answers with the last copy it saved. That is fine
 * for scores with a note beside them, never for a payment link, so every page
 * can ask where its data came from.
 */
const WORKER_VERSION = '?v=6'
export const WORKER_URL = `/sw.js${WORKER_VERSION}`
const SAVED_COPY_HEADER = 'X-FD-Saved-Copy'

const AWAY_MS = 60_000
let breaks = 0
const watchers = new Set<() => void>()

function connectionBroke() {
  breaks += 1
  watchers.forEach((tell) => tell())
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', connectionBroke)
  window.addEventListener('online', connectionBroke)
  // Back from another site, the phone can show the page exactly as it was left.
  window.addEventListener('pageshow', (event) => { if (event.persisted) connectionBroke() })
  // Back in a tab after a while: whatever it says about money has to be asked again.
  let leftAt = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leftAt = Date.now()
    else if (Date.now() - leftAt >= AWAY_MS) connectionBroke()
  })
}

/**
 * Counts the times this phone lost touch: it went offline, came back, left the
 * tab for a while, or reopened a page it had put away. Anything read before the latest one is too
 * old to pay from.
 */
export const connectionBreaks = () => breaks
export function watchConnection(tell: () => void) {
  watchers.add(tell)
  return () => { watchers.delete(tell) }
}

const savedCopies = new WeakSet<object>()
/** When each answer was asked for, counted in breaks. */
const askedAt = new WeakMap<object, number>()
const unvouched = new WeakSet<object>()

/** The worker from an older release answers with saved copies and doesn't say so. */
export function olderWorkerAnswers() {
  const worker = typeof navigator === 'undefined' ? null : navigator.serviceWorker?.controller
  return Boolean(worker && !worker.scriptURL.endsWith(WORKER_VERSION))
}

/** The only public reads any release of the worker has ever saved. */
const SAVED_PATHS = /^\/public\/(site-mode|home|today|schedule|standings|tournaments)(?:[/?]|$)/

export function noteSource(payload: unknown, path: string, response: Response, { olderWorker, asked }: { olderWorker: boolean; asked: number }) {
  if (!payload || typeof payload !== 'object') return
  askedAt.set(payload, asked)
  if (response.headers?.get(SAVED_COPY_HEADER)) savedCopies.add(payload)
  else if (olderWorker && SAVED_PATHS.test(path)) unvouched.add(payload)
}

/** The network didn't answer, so this is what the phone kept from before. */
export function isSavedCopy(payload: unknown) {
  return Boolean(payload && typeof payload === 'object' && savedCopies.has(payload))
}

/** Straight from the server, or from a worker that tells us when it isn't. */
export function isFromServer(payload: unknown) {
  return Boolean(payload) && !isSavedCopy(payload) && !unvouched.has(payload as object)
}

/** How many times the connection had broken when this was asked for. */
export const askedAfter = (payload: unknown) => askedAt.get(payload as object) ?? breaks

/** From the server, and nothing has broken since it was asked for. */
export function isCurrent(payload: unknown) {
  return isFromServer(payload) && askedAfter(payload) === breaks
}
