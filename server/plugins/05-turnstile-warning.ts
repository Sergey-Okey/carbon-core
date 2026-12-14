import { isTurnstileConfigured } from '../utils/turnstile'

export default defineNitroPlugin(() => {
  if (isTurnstileConfigured()) return

  const missing = [
    process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY ? null : 'NUXT_PUBLIC_TURNSTILE_SITE_KEY',
    process.env.TURNSTILE_SECRET_KEY ? null : 'TURNSTILE_SECRET_KEY',
  ].filter((name): name is string => Boolean(name))

  console.warn(
    `[turnstile] капча выключена: не заданы ${missing.join(', ')}. ` +
      'Регистрация, вход, сброс пароля и повторная отправка кода идут без проверки на бота.'
  )
})
