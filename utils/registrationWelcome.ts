export const WELCOME_REGISTRATION_FLAG = 'cof-welcome-registration'

export const WELCOME_TOAST_MESSAGE = 'Добро пожаловать в COF Board. Аккаунт создан.'

export const WELCOME_INBOX_TITLE = 'Добро пожаловать'

export const WELCOME_INBOX_MESSAGE = [
  'Опишите цель Тими. Он предложит этапы и первое дело на сегодня.',
  'На компьютере откройте доску, чтобы изменить план. На телефоне загляните в «Задачи» и отметьте, что уже сделано.',
].join('\n')

export function markWelcomeRegistrationPending() {
  if (!import.meta.client) return
  sessionStorage.setItem(WELCOME_REGISTRATION_FLAG, '1')
}

export function consumeWelcomeRegistrationPending() {
  if (!import.meta.client) return false
  if (sessionStorage.getItem(WELCOME_REGISTRATION_FLAG) !== '1') return false
  sessionStorage.removeItem(WELCOME_REGISTRATION_FLAG)
  return true
}
