/**
 * Offline, the service worker answers with the last copy it saved. That is fine
 * for scores with a note beside them, never for a payment link, so every page
 * can ask where its data came from.
 */
const WORKER_VERSION = '?v=5'
export const WORKER_URL = `/sw.js${WORKER_VERSION}`
const SAVED_COPY_HEADER = 'X-FD-Saved-Copy'

const savedCopies = new WeakSet<object>()
const unvouched = new WeakSet<object>()

/** The worker from an older release answers with saved copies and doesn't say so. */
export function olderWorkerAnswers() {
  const worker = typeof navigator === 'undefined' ? null : navigator.serviceWorker?.controller
  return Boolean(worker && !worker.scriptURL.endsWith(WORKER_VERSION))
}

/** The only public reads any release of the worker has ever saved. */
const SAVED_PATHS = /^\/public\/(site-mode|home|today|schedule|standings|tournaments)(?:[/?]|$)/

export function noteSource(payload: unknown, path: string, response: Response, olderWorker: boolean) {
  if (!payload || typeof payload !== 'object') return
  if (response.headers?.get(SAVED_COPY_HEADER)) savedCopies.add(payload)
  else if (olderWorker && SAVED_PATHS.test(path)) unvouched.add(payload)
}

/** The network didn't answer, so this is what the phone kept from before. */
export function isSavedCopy(payload: unknown) {
  return Boolean(payload && typeof payload === 'object' && savedCopies.has(payload))
}

/** Good enough to put a payment link on: straight from the server, or from a worker that tells us when it isn't. */
export function isCurrent(payload: unknown) {
  return Boolean(payload) && !isSavedCopy(payload) && !unvouched.has(payload as object)
}
