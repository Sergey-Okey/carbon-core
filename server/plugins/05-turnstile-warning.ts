import { isTurnstileConfigured } from '../utils/turnstile'

// Капча выключается сама, если не заданы оба ключа (контракт в
// tests/security.contract.test.mjs). Молчаливое выключение уже один раз прошло
// незамеченным на проде: регистрация и вход работали без проверки на бота.
// Поэтому на старте ругаемся вслух и называем переменные, которых не хватает.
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
