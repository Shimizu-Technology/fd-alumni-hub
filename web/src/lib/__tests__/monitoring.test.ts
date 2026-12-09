import { afterEach, describe, expect, it, vi } from 'vitest'

const initMock = vi.hoisted(() => vi.fn())

vi.mock('@sentry/react', () => ({
  init: initMock,
}))

import {
  initializeMonitoring,
  resetMonitoringForTests,
  scrubMonitoringEvent,
} from '../monitoring'

describe('monitoring', () => {
  afterEach(() => {
    initMock.mockReset()
    resetMonitoringForTests()
  })

  it('is a strict no-op when DSN is unset or blank', () => {
    expect(initializeMonitoring({ dsn: '' })).toBe(false)
    expect(initializeMonitoring({ dsn: '   ' })).toBe(false)
    expect(initializeMonitoring()).toBe(false)
    expect(initMock).not.toHaveBeenCalled()
  })

  it('initializes Sentry with sendDefaultPii: false and noise filters when DSN is provided', () => {
    expect(initializeMonitoring({
      dsn: 'https://public@example.ingest.sentry.io/42',
      environment: 'staging',
      tracesSampleRate: 0.2,
    })).toBe(true)

    expect(initMock).toHaveBeenCalledTimes(1)
    const config = initMock.mock.calls[0]?.[0] as Record<string, unknown>
    expect(config.dsn).toBe('https://public@example.ingest.sentry.io/42')
    expect(config.environment).toBe('staging')
    expect(config.sendDefaultPii).toBe(false)
    expect(config.tracesSampleRate).toBe(0.2)
    expect(config.ignoreErrors).toEqual(expect.arrayContaining([
      'ResizeObserver loop limit exceeded',
    ]))
    expect(config.denyUrls).toEqual(expect.arrayContaining([
      /^chrome-extension:\/\//i,
    ]))
    expect(typeof config.beforeSend).toBe('function')
  })

  it('scrubs authorization headers, cookies, and sensitive query params', () => {
    const event = {
      type: undefined,
      request: {
        url: 'https://hub.example.test/admin?tab=finance&token=secret-token&api_key=1234',
        query_string: 'tab=finance&token=secret-token&api_key=1234',
        headers: {
          Authorization: 'Bearer jwt-secret',
          Cookie: 'session=xyz',
          'X-Custom-Token': 'tok_123',
          Accept: 'application/json',
        },
        cookies: { session: 'xyz' },
      },
    } as unknown as Parameters<typeof scrubMonitoringEvent>[0]

    const scrubbed = scrubMonitoringEvent(event)

    expect(scrubbed.request?.headers?.Authorization).toBe('[Filtered]')
    expect(scrubbed.request?.headers?.Cookie).toBe('[Filtered]')
    expect(scrubbed.request?.headers?.['X-Custom-Token']).toBe('[Filtered]')
    expect(scrubbed.request?.headers?.Accept).toBe('application/json')
    expect(scrubbed.request?.url).toBe('https://hub.example.test/admin?tab=finance&token=%5BFiltered%5D&api_key=%5BFiltered%5D')
    expect(scrubbed.request?.query_string).toBe('tab=finance&token=[Filtered]&api_key=[Filtered]')
    expect(scrubbed.request?.cookies).toEqual({ redacted: '[Filtered]' })
  })
})
