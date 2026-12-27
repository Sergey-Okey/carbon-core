import { readBody } from 'h3'
import { createEmailVerificationCode, isAuthDatabaseConfigured } from '../../../utils/authStorage'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { isMailConfigured, sendMail } from '../../../utils/smtp'
import { assertHuman } from '../../../utils/turnstile'

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'email-verification-resend', 5, 15 * 60 * 1000)
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Cloud accounts are not configured' })
  }
  if (!isMailConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Email delivery is not configured' })
  }

  const body = await readBody<Record<string, unknown>>(event)
  await assertHuman(event, body?.turnstileToken)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email.includes('@')) throw createError({ statusCode: 400, statusMessage: 'Email is required' })

  // Respond identically before account lookup or mail delivery completes.
  event.waitUntil(Promise.resolve().then(async () => {
    const verification = await createEmailVerificationCode(email)
    if (!verification) return

    await sendMail({
      to: verification.email,
      subject: 'Новый код подтверждения Core of Life',
      text: [
        `${verification.name}, здравствуйте.`,
        '',
        'Ваш новый код подтверждения email:',
        '',
        verification.code,
        '',
        'Код действует 15 минут.',
        '',
        'Core of Life',
      ].join('\n'),
    })
  }).catch(() => {
    console.error('[auth] verification resend job failed')
  }))

  return { ok: true, accepted: true }
})
