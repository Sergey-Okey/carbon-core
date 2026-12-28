import { isMailConfigured, sendMail } from './smtp'

type WelcomeMailInput = {
  name: string
  email: string
}

export function buildWelcomeRegistrationMail(input: WelcomeMailInput) {
  const name = input.name.trim()
  return {
    to: input.email.trim().toLowerCase(),
    subject: 'Добро пожаловать в Core of Life',
    text: [
      name ? `${name}, здравствуйте.` : 'Здравствуйте.',
      '',
      'Регистрация в Core of Life прошла успешно — аккаунт готов к работе.',
      '',
      'С чего начать:',
      '• Создайте цель и этапы на доске, добавьте первые задачи.',
      '• Добавьте привычки и задачи на день, чтобы отслеживать прогресс.',
      '• Откройте календарь, чтобы увидеть нагрузку месяца и спланировать дни.',
      '• Теги и аналитика помогут увидеть ритм за неделю и месяц.',
      '',
      'Если письмо пришло по ошибке — просто проигнорируйте его.',
      '',
      'Берегите фокус и свой ритм.',
      'Core of Life',
    ].join('\n'),
  }
}

export async function sendWelcomeRegistrationMail(input: WelcomeMailInput) {
  if (!isMailConfigured()) return false
  if (!input.email.includes('@')) return false

  try {
    return await sendMail(buildWelcomeRegistrationMail(input))
  } catch {
    console.error('[auth] welcome registration mail failed')
    return false
  }
}
