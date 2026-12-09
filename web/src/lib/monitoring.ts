import * as Sentry from '@sentry/react'

const SENSITIVE_HEADER_PATTERN = /^(authorization|cookie|set-cookie|x-api-key|x-auth-token|proxy-authorization)$/i
const SENSITIVE_QUERY_PARAM_PATTERN = /^(token|access_token|auth|authorization|secret|password|api_key|key|jwt)$/i
const FILTERED_VALUE = '[Filtered]'

let initialized = false

function scrubUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'http://localhost')
    let changed = false
    for (const [key] of parsed.searchParams) {
      if (SENSITIVE_QUERY_PARAM_PATTERN.test(key)) {
        parsed.searchParams.set(key, FILTERED_VALUE)
        changed = true
      }
    }
    if (!changed) return rawUrl
    return rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
      ? parsed.toString()
      : `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return rawUrl
  }
}

export function scrubMonitoringEvent<T extends Sentry.ErrorEvent>(event: T): T {
  if (event.request?.headers) {
    const cleanedHeaders: Record<string, string> = {}
    for (const [key, value] of Object.entries(event.request.headers)) {
      cleanedHeaders[key] = SENSITIVE_HEADER_PATTERN.test(key) || /token|secret/i.test(key)
        ? FILTERED_VALUE
        : value
    }
    event.request.headers = cleanedHeaders
  }

  if (event.request?.url) {
    event.request.url = scrubUrl(event.request.url)
  }

  if (typeof event.request?.query_string === 'string') {
    event.request.query_string = event.request.query_string
      .split('&')
      .map((pair) => {
        const [key, value] = pair.split('=', 2)
        if (value !== undefined && SENSITIVE_QUERY_PARAM_PATTERN.test(key)) {
          return `${key}=${FILTERED_VALUE}`
        }
        return pair
      })
      .join('&')
  }

  if (event.request?.cookies) {
    event.request.cookies = { redacted: FILTERED_VALUE }
  }

  return event
}

export type MonitoringOptions = {
  dsn?: string
  environment?: string
  tracesSampleRate?: number
}

export function initializeMonitoring(options?: MonitoringOptions): boolean {
  const dsn = (options?.dsn ?? (import.meta.env.VITE_SENTRY_DSN as string | undefined) ?? '').trim()
  if (!dsn) return false
  if (initialized) return true

  const environment = (
    options?.environment
    ?? (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined)
    ?? import.meta.env.MODE
    ?? 'production'
  ).trim()

  const rawRate = options?.tracesSampleRate ?? Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0.1)
  const tracesSampleRate = Number.isFinite(rawRate) ? rawRate : 0.1

  const initOptions: Sentry.BrowserOptions & { sendDefaultPii: boolean } = {
    dsn,
    environment,
    sendDefaultPii: false,
    tracesSampleRate,
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications.',
      /ResizeObserver loop/i,
    ],
    denyUrls: [
      /^chrome-extension:\/\//i,
      /^moz-extension:\/\//i,
      /^safari-extension:\/\//i,
    ],
    beforeSend(event) {
      return scrubMonitoringEvent(event)
    },
  }

  Sentry.init(initOptions)

  initialized = true
  return true
}

export function resetMonitoringForTests(): void {
  initialized = false
}

export { Sentry }
