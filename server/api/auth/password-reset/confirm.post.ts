import { readBody } from 'h3'
import { authLinkOrigin } from '../../../utils/authLinkOrigin'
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

  if (isMailConfigured()) {
    let supportUrl = ''
    try { supportUrl = `${authLinkOrigin(event)}/support` } catch { /* Do not turn a completed reset into an error. */ }
    void sendMail({
      to: account.email,
      subject: 'Пароль Core of Life изменён',
      text: [
        `${account.name}, здравствуйте.`,
        '',
        'Пароль от аккаунта Core of Life только что изменён.',
        'Все прежние сессии завершены — на других устройствах нужно войти заново.',
        '',
        supportUrl ? `Если это были не вы, восстановите доступ и напишите в поддержку: ${supportUrl}` : 'Если это были не вы, восстановите доступ через официальный сайт Core of Life.',
      ].join('\n'),
      ...(supportUrl ? { html: passwordChangedLetter({ name: account.name, supportUrl }) } : {}),
    }).catch(() => {
      console.error('[auth] password changed mail failed')
      return false
    })
  }

  return { ok: true }
})