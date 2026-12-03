import { getRequestURL, readBody } from 'h3'
import { createPasswordResetToken, isAuthDatabaseConfigured } from '../../../utils/authStorage'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { isMailConfigured, sendMail } from '../../../utils/smtp'
import { passwordResetLetter } from '../../../utils/mailTemplates'
import { assertHuman } from '../../../utils/turnstile'

// Срок жизни ссылки — одна договорённость для письма и для вставки в базу.
const RESET_TTL_MINUTES = 30

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'password-reset-request', 5, 15 * 60 * 1000)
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

  const reset = await createPasswordResetToken(email)
  if (!reset) return { ok: true, sent: false }

  const origin = useRuntimeConfig().public.webAppUrl.trim().replace(/\/$/, '')
  const resetUrl = `${origin || getRequestURL(event).origin}/auth?resetToken=${encodeURIComponent(reset.token)}`
  const minutes = RESET_TTL_MINUTES
  const sent = await sendMail({
    to: reset.email,
    subject: 'Восстановление пароля Core of Life',
    text: [
      `${reset.name}, здравствуйте.`,
      '',
      'Вы запросили восстановление пароля в Core of Life.',
      `Задать новый пароль: ${resetUrl}`,
      '',
      `Ссылка действует ${minutes} минут и срабатывает один раз.`,
      'Если это были не вы, просто проигнорируйте письмо.',
      '',
      'Берегите фокус и свой ритм.',
      'Core of Life',
    ].join('\n'),
    html: passwordResetLetter({ name: reset.name, url: resetUrl, minutes }),
  }).catch((error) => {
    console.error('[auth] password reset mail failed', error)
    return false
  })

  return { ok: true, sent }
})
