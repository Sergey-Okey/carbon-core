import { getRequestURL, readBody } from 'h3'
import { isAuthDatabaseConfigured, resetAccountPassword } from '../../../utils/authStorage'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { isMailConfigured, sendMail } from '../../../utils/smtp'
import { passwordChangedLetter } from '../../../utils/mailTemplates'

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'password-reset-confirm', 8, 15 * 60 * 1000)
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Cloud accounts are not configured' })
  }

  const body = await readBody<Record<string, unknown>>(event)
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!token || password.length < 8) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reset data' })
  }

  const account = await resetAccountPassword(token, password)

  // Письмо-уведомление о смене пароля: если оно не уйдёт, доступ уже восстановлен,
  // поэтому ответ не валим — только пишем в лог.
  if (isMailConfigured()) {
    const origin = useRuntimeConfig().public.webAppUrl.trim().replace(/\/$/, '')
    const supportUrl = `${origin || getRequestURL(event).origin}/support`
    void sendMail({
      to: account.email,
      subject: 'Пароль Core of Life изменён',
      text: [
        `${account.name}, здравствуйте.`,
        '',
        'Пароль от аккаунта Core of Life только что изменён.',
        'Все прежние сессии завершены — на других устройствах нужно войти заново.',
        '',
        `Если это были не вы, восстановите доступ и напишите в поддержку: ${supportUrl}`,
      ].join('\n'),
      html: passwordChangedLetter({ name: account.name, supportUrl }),
    }).catch((error) => {
      console.error('[auth] password changed mail failed', error)
      return false
    })
  }

  return { ok: true }
})