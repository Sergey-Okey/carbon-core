// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createError, type H3Event } from 'h3'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import requestReset from '../../server/api/auth/password-reset/request.post'
import resendVerification from '../../server/api/auth/email-verification/resend.post'
import confirmReset from '../../server/api/auth/password-reset/confirm.post'
import { buildWelcomeRegistrationMail } from '../../server/utils/authMail'

const mocks = await vi.hoisted(async () => {
  const { createError, defineEventHandler } = await import('h3')
  vi.stubGlobal('createError', createError)
  vi.stubGlobal('defineEventHandler', defineEventHandler)
  return {
    captcha: vi.fn(),
    configured: vi.fn(),
    fetch: vi.fn(),
    issue: vi.fn(),
    issueVerification: vi.fn(),
    rateLimit: vi.fn(),
    readBody: vi.fn(),
    reset: vi.fn(),
    requestUrl: vi.fn(),
    runtime: vi.fn(),
  }
})

vi.mock('../../server/utils/authStorage', () => ({
  createPasswordResetToken: mocks.issue,
  createEmailVerificationCode: mocks.issueVerification,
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

const pending: Promise<unknown>[] = []
const event = { waitUntil: (promise: Promise<unknown>) => { pending.push(promise) } } as unknown as H3Event
const email = 'demo@example.invalid'
const origin = 'https://cof.example.invalid'
const mailEndpoint = 'https://mail.example.invalid/send'
const account = { email, name: 'Demo' }

beforeEach(() => {
  pending.length = 0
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

afterEach(async () => {
  await Promise.all(pending);
  vi.unstubAllEnvs()
})

describe('password reset and transactional mail', () => {
  it('uses a neutral welcome when the name is absent and COF stage terminology', () => {
    const welcome = buildWelcomeRegistrationMail({ name: '  ', email })
    expect(welcome.text).toMatch(/^Здравствуйте\./)
    expect(welcome.text).toContain('цель и этапы')
    expect(welcome.text).not.toContain('вехи')
    expect(buildWelcomeRegistrationMail({ name: 'Demo', email }).text).toMatch(/^Demo, здравствуйте\./)
  })

  it('uses a neutral greeting for password recovery without a name', async () => {
    mocks.readBody.mockResolvedValue({ email })
    mocks.issue.mockResolvedValue({ ...account, name: '  ', token: 'fixture-token' })
    await expect(requestReset(event)).resolves.toEqual({ ok: true, accepted: true })
    await Promise.all(pending)
    const fields = mocks.fetch.mock.calls[0]![1].body as FormData
    expect(fields.get('text')).toMatch(/^Здравствуйте\./)
    expect(fields.get('html')).toContain('Здравствуйте.')
  })
  it('uses the public web origin and passes a single synthetic message to the mail API', async () => {
    mocks.readBody.mockResolvedValue({ email: ' DEMO@example.invalid ', turnstileToken: 'challenge-fixture' })
    mocks.issue.mockResolvedValue({ ...account, token: 'fixture-token' })

    await expect(requestReset(event)).resolves.toEqual({ ok: true, accepted: true })
    await Promise.all(pending)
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

  it.each([
    ['password reset', requestReset, mocks.issue],
    ['verification resend', resendVerification, mocks.issueVerification],
  ] as const)('does not disclose account presence or SMTP timing: %s', async (_label, handler, issue) => {
    mocks.readBody.mockResolvedValue({ email })
    const knownRecord = { ...account, token: 'fixture-token', code: '123456' }
    let completeLookup!: (value: typeof knownRecord | null) => void
    issue.mockImplementationOnce(() => new Promise(resolve => { completeLookup = resolve }))
    // The response must resolve while account lookup is still blocked.
    await expect(handler(event)).resolves.toEqual({ ok: true, accepted: true })
    expect(mocks.fetch).not.toHaveBeenCalled()
    completeLookup(null)
    await Promise.all(pending)
    expect(mocks.fetch).not.toHaveBeenCalled()

    issue.mockResolvedValueOnce(knownRecord)
    let completeMail!: (value: Response) => void
    mocks.fetch.mockImplementationOnce(() => new Promise(resolve => { completeMail = resolve }))
    await expect(handler(event)).resolves.toEqual({ ok: true, accepted: true })
    // Let the background job reach the mocked transport; the HTTP response did not wait for it.
    await Promise.resolve()
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
    completeMail(new Response('{}'))
    await Promise.all(pending)
  })

  it.each(['', 'http://cof.example.invalid', 'https://cof.example.invalid/path', 'https://user@cof.example.invalid'])('rejects unsafe production authentication origin %s', async webAppUrl => {
    vi.stubEnv('NODE_ENV', 'production')
    const config = mocks.runtime()
    mocks.runtime.mockReturnValue({ ...config, public: { webAppUrl } })
    mocks.requestUrl.mockReturnValue(new URL('https://untrusted.example.invalid'))
    mocks.readBody.mockResolvedValue({ email })
    await expect(requestReset(event)).rejects.toMatchObject({ statusCode: 503 })
    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('allows loopback fallback in development', async () => {
    const config = mocks.runtime()
    mocks.runtime.mockReturnValue({ ...config, public: { webAppUrl: '' } })
    mocks.readBody.mockResolvedValue({ email })
    mocks.issue.mockResolvedValue({ ...account, token: 'fixture-token' })
    await expect(requestReset(event)).resolves.toEqual({ ok: true, accepted: true })
    await Promise.all(pending)
    expect(mocks.fetch.mock.calls[0]![1].body.get('text')).toContain('http://127.0.0.1:3000/auth?resetToken=fixture-token')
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
