// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createError, type H3Event } from 'h3'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import requestReset from '../../server/api/auth/password-reset/request.post'
import confirmReset from '../../server/api/auth/password-reset/confirm.post'

const mocks = await vi.hoisted(async () => {
  const { createError, defineEventHandler } = await import('h3')
  vi.stubGlobal('createError', createError)
  vi.stubGlobal('defineEventHandler', defineEventHandler)
  return {
    captcha: vi.fn(),
    configured: vi.fn(),
    fetch: vi.fn(),
    issue: vi.fn(),
    rateLimit: vi.fn(),
    readBody: vi.fn(),
    reset: vi.fn(),
    requestUrl: vi.fn(),
    runtime: vi.fn(),
  }
})

vi.mock('../../server/utils/authStorage', () => ({
  createPasswordResetToken: mocks.issue,
  isAuthDatabaseConfigured: mocks.configured,
  resetAccountPassword: mocks.reset,
}))
vi.mock('../../server/utils/rateLimit', () => ({ enforceRateLimit: mocks.rateLimit }))
vi.mock('../../server/utils/turnstile', () => ({ assertHuman: mocks.captcha }))
vi.mock('h3', async (importOriginal) => ({
  ...await importOriginal<typeof import('h3')>(),
  readBody: mocks.readBody,
  getRequestURL: mocks.requestUrl,
}))

mockNuxtImport('useRuntimeConfig', () => mocks.runtime)

const event = {} as H3Event
const email = 'demo@example.invalid'
const origin = 'https://cof.example.invalid'
const mailEndpoint = 'https://mail.example.invalid/send'
const account = { email, name: 'Demo' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.configured.mockReturnValue(true)
  mocks.captcha.mockResolvedValue(undefined)
  mocks.requestUrl.mockReturnValue(new URL('http://127.0.0.1:3000'))
  mocks.runtime.mockReturnValue({
    public: { webAppUrl: origin + '/' },
    smtpApiUrl: mailEndpoint,
    smtpApiKey: 'fixture-only',
    smtpFrom: 'COF <sender@example.invalid>',
  })
  mocks.fetch.mockImplementation(async (url: string) => {
    if (url !== mailEndpoint) throw new Error('Unexpected non-fixture destination')
    return new Response('{}')
  })
  vi.stubGlobal('fetch', mocks.fetch)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('password reset and transactional mail', () => {
  it('uses the public web origin and passes a single synthetic message to the mail API', async () => {
    mocks.readBody.mockResolvedValue({ email: ' DEMO@example.invalid ', turnstileToken: 'challenge-fixture' })
    mocks.issue.mockResolvedValue({ ...account, token: 'fixture-token' })

    await expect(requestReset(event)).resolves.toEqual({ ok: true, sent: true })
    expect(mocks.captcha).toHaveBeenCalledWith(event, 'challenge-fixture')
    expect(mocks.issue).toHaveBeenCalledWith(email)
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = mocks.fetch.mock.calls[0]!
    const fields = options.body as FormData
    expect(url).toBe(mailEndpoint)
    expect(options.method).toBe('POST')
    expect(fields.get('from')).toBe('sender@example.invalid')
    expect(fields.get('to')).toBe(email)
    expect(fields.get('text')).toContain(origin + '/auth?resetToken=fixture-token')
    expect(fields.get('html')).toContain(origin + '/auth?resetToken=fixture-token')
    expect(mocks.requestUrl).not.toHaveBeenCalled()
  })

  it('does not issue a token before a successful CAPTCHA check', async () => {
    mocks.readBody.mockResolvedValue({ email })
    mocks.captcha.mockRejectedValue(createError({ statusCode: 400 }))

    await expect(requestReset(event)).rejects.toMatchObject({ statusCode: 400 })
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('reports absent production mail settings before touching account storage', async () => {
    for (const name of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_API_KEY']) {
      vi.stubEnv(name, undefined)
    }
    mocks.runtime.mockReturnValue({ public: { webAppUrl: origin } })

    await expect(requestReset(event)).rejects.toMatchObject({
      statusCode: 503,
      statusMessage: 'Email delivery is not configured',
    })
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('confirms a valid reset separately from the best-effort change notice', async () => {
    mocks.readBody.mockResolvedValue({ token: 'fixture-token', password: 'Not-a-real-password-123' })
    mocks.reset.mockResolvedValue(account)
    mocks.fetch.mockResolvedValue(new Response(null, { status: 503 }))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await expect(confirmReset(event)).resolves.toEqual({ ok: true })
      expect(mocks.reset).toHaveBeenCalledWith('fixture-token', 'Not-a-real-password-123')
      expect(mocks.fetch).toHaveBeenCalledTimes(1)
      const fields = mocks.fetch.mock.calls[0]![1].body as FormData
      expect(fields.get('to')).toBe(email)
      expect(fields.get('text')).toContain(origin + '/support')
    } finally {
      log.mockRestore()
    }
  })
})
