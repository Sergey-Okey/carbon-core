<template>
  <div class="auth-page">
    <div
      class="auth-card"
      :class="{ 'is-mobile-form-open': isMobile && mobileFormOpen }"
    >
      <div
        class="auth-card__brand-slot"
        :class="{ 'is-mobile-landing': isMobile && !mobileFormOpen }"
      >
        <AuthBrandStage class="auth-card__brand" :slogan="brandSlogan" />

        <div v-if="isMobile && !mobileFormOpen" class="auth-mobile-dock">
          <AppButton
            type="button"
            variant="primary"
            class="auth-mobile-dock__btn auth-mobile-dock__btn--primary"
            @click="openMobileAuth"
          >
            Регистрация
          </AppButton>
          <AppButton
            type="button"
            variant="secondary"
            class="auth-mobile-dock__btn auth-mobile-dock__btn--demo"
            @click="startDemo"
          >
            Демо
          </AppButton>
        </div>
      </div>

      <div
        v-if="!isMobile || mobileFormOpen"
        class="auth-card__form-slot"
        :class="{ 'is-mobile-overlay': isMobile && mobileFormOpen }"
      >
        <section ref="authFormPanel" class="auth-card__form">
          <div class="form-top">
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              class="back-action"
              @click="goBack"
            >
              <ArrowLeft :size="16" />
              Назад
            </AppButton>

            <AppButton
              v-if="!isMobile"
              type="button"
              variant="secondary"
              size="sm"
              @click="startDemo"
            >
              <Play :size="14" />
              Демо
            </AppButton>
          </div>

          <div class="form-header">
            <h1>{{ formTitle }}</h1>
            <p>{{ formDescription }}</p>
          </div>

        <template v-if="pendingVerification.active">
          <form class="auth-form" @submit.prevent="confirmEmailVerification">
            <div class="verification-card">
              <span>Код отправлен на</span>
              <strong>{{ pendingVerification.email }}</strong>
              <p>Введите 6 цифр из письма. Код действует 15 минут.</p>
            </div>
            <AppFormField
              label="Код подтверждения"
              :error="fieldErrors.code || undefined"
            >
              <AppInput
                v-model="pendingVerification.code"
                type="text"
                inputmode="numeric"
                placeholder="000000"
                autocomplete="one-time-code"
                maxlength="6"
                :invalid="Boolean(fieldErrors.code)"
                @update:model-value="onCodeInput"
              />
            </AppFormField>
            <p v-if="resetMessage" class="success-text">{{ resetMessage }}</p>
            <p v-if="error" class="error-text">{{ error }}</p>
            <AuthTurnstile ref="turnstile" v-model="turnstileToken" />
            <AppButton
              type="submit"
              variant="primary"
              class="submit-btn"
              :loading="authStore.isLoading"
              :disabled="authStore.isLoading"
            >
              {{ authStore.isLoading ? 'Проверяем…' : 'Подтвердить email' }}
            </AppButton>
            <AppButton
              type="button"
              variant="link"
              class="inline-action"
              @click="resendEmailVerification"
            >
              Отправить код ещё раз
            </AppButton>
          </form>
        </template>

        <template v-else-if="resetToken">
          <form class="auth-form" @submit.prevent="confirmPasswordReset">
            <AppFormField
              label="Новый пароль"
              hint="Минимум 8 символов"
              :error="fieldErrors.resetPassword || undefined"
            >
              <div class="password-field">
                <AppInput
                  v-model="resetPassword"
                  :type="showResetPassword ? 'text' : 'password'"
                  placeholder="Введите новый пароль"
                  autocomplete="new-password"
                  maxlength="128"
                  :invalid="Boolean(fieldErrors.resetPassword)"
                  @update:model-value="onResetPasswordInput"
                />
                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showResetPassword ? 'Скрыть пароль' : 'Показать пароль'"
                  :aria-pressed="showResetPassword"
                  @pointerdown.prevent
                  @click="togglePasswordVisibility('reset', $event)"
                >
                  <EyeOff v-if="showResetPassword" :size="16" />
                  <Eye v-else :size="16" />
                </button>
              </div>
            </AppFormField>
            <p v-if="resetMessage" class="success-text">{{ resetMessage }}</p>
            <p v-if="error" class="error-text">{{ error }}</p>
            <AppButton
              type="submit"
              variant="primary"
              class="submit-btn"
              :loading="isConfirmingReset"
              :disabled="isConfirmingReset"
            >
              {{
                isConfirmingReset ? 'Сохраняем…' : 'Сохранить новый пароль'
              }}
            </AppButton>
          </form>
        </template>

        <template v-else-if="resetMode">
          <form class="auth-form" @submit.prevent="requestPasswordReset">
            <AppFormField
              label="Email профиля"
              :error="fieldErrors.resetEmail || undefined"
            >
              <AppInput
                v-model="resetEmail"
                type="text"
                inputmode="email"
                name="email"
                placeholder="email@example.com"
                autocomplete="username"
                maxlength="254"
                spellcheck="false"
                autocapitalize="none"
                :invalid="Boolean(fieldErrors.resetEmail)"
                @update:model-value="onResetEmailInput"
              />
            </AppFormField>
            <p v-if="resetMessage" class="success-text">{{ resetMessage }}</p>
            <p v-if="error" class="error-text">{{ error }}</p>
            <AuthTurnstile ref="turnstile" v-model="turnstileToken" />
            <AppButton
              type="submit"
              variant="primary"
              class="submit-btn"
              :loading="isRequestingReset"
              :disabled="isRequestingReset"
            >
              {{ isRequestingReset ? 'Отправляем…' : 'Отправить письмо' }}
            </AppButton>
            <AppButton
              type="button"
              variant="link"
              class="inline-action"
              @click="resetMode = false"
            >
              Вернуться ко входу
            </AppButton>
          </form>
        </template>

        <template v-else>
          <form class="auth-form" @submit.prevent="submit">
            <AppFormField
              v-if="isRegister"
              label="Имя"
              :error="fieldErrors.name || undefined"
            >
              <AppInput
                v-model="form.name"
                placeholder="Как к вам обращаться"
                autocomplete="name"
                maxlength="40"
                :invalid="Boolean(fieldErrors.name)"
                @update:model-value="onNameInput"
              />
            </AppFormField>

            <AppFormField label="Email" :error="fieldErrors.email || undefined">
              <AppInput
                :key="`email-${effectiveMode}`"
                v-model="form.email"
                type="text"
                inputmode="email"
                name="email"
                placeholder="email@example.com"
                autocomplete="username"
                maxlength="254"
                spellcheck="false"
                autocapitalize="none"
                :invalid="Boolean(fieldErrors.email)"
                @update:model-value="onEmailInput"
              />
            </AppFormField>

            <AppFormField
              v-if="isRegister"
              label="Телефон"
              :error="fieldErrors.phone || undefined"
            >
              <AppInput
                v-model="form.phone"
                type="tel"
                inputmode="tel"
                placeholder="+7 (999) 123-45-67"
                autocomplete="tel"
                :maxlength="PHONE_MASK_MAX_LENGTH"
                :invalid="Boolean(fieldErrors.phone)"
                @update:model-value="onPhoneInput"
              />
            </AppFormField>

            <div class="password-row">
                <AppFormField
                  label="Пароль"
                  :error="fieldErrors.password || undefined"
                >
                  <div class="password-field">
                    <AppInput
                      v-model="form.password"
                      :type="showPassword ? 'text' : 'password'"
                      placeholder="Введите пароль"
                      maxlength="128"
                      :autocomplete="
                        isRegister ? 'new-password' : 'current-password'
                      "
                      :invalid="Boolean(fieldErrors.password)"
                      @update:model-value="onPasswordInput"
                    />
                    <button
                      type="button"
                      class="password-toggle"
                      :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'"
                      :aria-pressed="showPassword"
                      @pointerdown.prevent
                      @click="togglePasswordVisibility('password', $event)"
                    >
                      <EyeOff v-if="showPassword" :size="16" />
                      <Eye v-else :size="16" />
                    </button>
                  </div>
                </AppFormField>

                <AppFormField
                  v-if="isRegister"
                  label="Подтвердите пароль"
                  :error="fieldErrors.passwordConfirm || undefined"
                >
                  <div class="password-field">
                    <AppInput
                      v-model="form.passwordConfirm"
                      :type="showPasswordConfirm ? 'text' : 'password'"
                      placeholder="Повторите пароль"
                      autocomplete="new-password"
                      maxlength="128"
                      :invalid="Boolean(fieldErrors.passwordConfirm)"
                      @update:model-value="onPasswordConfirmInput"
                    />
                    <button
                      type="button"
                      class="password-toggle"
                      :aria-label="
                        showPasswordConfirm ? 'Скрыть пароль' : 'Показать пароль'
                      "
                      :aria-pressed="showPasswordConfirm"
                      @pointerdown.prevent
                      @click="togglePasswordVisibility('confirm', $event)"
                    >
                      <EyeOff v-if="showPasswordConfirm" :size="16" />
                      <Eye v-else :size="16" />
                    </button>
                  </div>
                </AppFormField>
            </div>

            <p v-if="isRegister" class="password-hint">
              Не менее 8 символов, цифра и специальный символ.
            </p>

            <AppButton
              v-if="!isRegister"
              type="button"
              variant="link"
              class="inline-action forgot"
              @click="openResetMode"
            >
              Забыли пароль?
            </AppButton>

            <div v-if="isRegister" class="consent-block">
              <AppCheckbox
                v-model="form.acceptedTerms"
                class="oauth-consent"
                :invalid="Boolean(fieldErrors.terms)"
                @update:model-value="fieldErrors.terms = ''"
              >
                Принимаю
                <NuxtLink to="/terms">условия использования</NuxtLink>
                и
                <NuxtLink to="/privacy">политику конфиденциальности</NuxtLink>
              </AppCheckbox>
              <p v-if="fieldErrors.terms" class="error-text" role="alert">
                {{ fieldErrors.terms }}
              </p>
            </div>

            <p v-if="error" class="error-text">{{ error }}</p>

            <AuthTurnstile ref="turnstile" v-model="turnstileToken" />

            <AppButton
              type="submit"
              variant="primary"
              class="submit-btn"
              :loading="authStore.isLoading"
              :disabled="authStore.isLoading"
            >
              {{
                authStore.isLoading
                  ? 'Подождите…'
                  : isRegister
                    ? 'Создать аккаунт'
                    : 'Войти'
              }}
            </AppButton>
          </form>

          <div class="auth-divider"><span>или</span></div>

          <div class="oauth-actions" aria-label="Войти через сервис">
            <AppButton
              type="button"
              variant="secondary"
              class="oauth-button"
              :disabled="isStartingOAuth"
              @click="startOAuth('google')"
            >
              <svg
                class="oauth-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285f4"
                  d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.41Z"
                />
                <path
                  fill="#34a853"
                  d="M12 22c2.7 0 4.97-.9 6.62-2.36l-3.24-2.54c-.9.6-2.05.96-3.38.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.62A10 10 0 0 0 12 22Z"
                />
                <path
                  fill="#fbbc05"
                  d="M6.39 13.93A6.02 6.02 0 0 1 6.07 12c0-.67.11-1.32.32-1.93V7.45H3.04A10 10 0 0 0 2 12c0 1.61.39 3.14 1.04 4.55l3.35-2.62Z"
                />
                <path
                  fill="#ea4335"
                  d="M12 5.94c1.47 0 2.79.51 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.96 5.45l3.35 2.62C7.18 7.7 9.39 5.94 12 5.94Z"
                />
              </svg>
              Google
            </AppButton>
            <AppButton
              type="button"
              variant="secondary"
              class="oauth-button"
              :disabled="isStartingOAuth"
              @click="startOAuth('yandex')"
            >
              <span class="oauth-icon yandex-icon" aria-hidden="true">Я</span>
              Яндекс
            </AppButton>
          </div>
          <p v-if="oauthMessage" class="error-text error-text--oauth" role="alert">
            {{ oauthMessage }}
          </p>

          <p class="switch-mode">
            {{ isRegister ? 'Уже есть аккаунт?' : 'Нет аккаунта?' }}
            <button
              v-if="isMobile"
              type="button"
              class="switch-mode__link"
              @click="switchMobileAuthMode"
            >
              {{ isRegister ? 'Войти' : 'Зарегистрироваться' }}
            </button>
            <NuxtLink v-else :to="isRegister ? '/auth' : '/register'">
              {{ isRegister ? 'Войти' : 'Зарегистрироваться' }}
            </NuxtLink>
          </p>
        </template>

          <div class="legal-links">
            <NuxtLink to="/terms">Условия использования</NuxtLink>
            <NuxtLink to="/roadmap">Roadmap</NuxtLink>
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
            <NuxtLink to="/support">Поддержка</NuxtLink>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { ArrowLeft, Eye, EyeOff, Play } from 'lucide-vue-next'
import { resetDemoData } from '~/utils/accessStorage'
import { seedDemoWorkspaceIfNeeded } from '~/utils/demoSeed'
import {
  getBackendFetchOptions,
  getBackendUrl,
  getCaptchaErrorMessage,
} from '~/utils/backend'
import { markWelcomeRegistrationPending } from '~/utils/registrationWelcome'

const props = defineProps<{ mode: 'login' | 'register' }>()
const accessStore = useAccessStore()
const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()
const isMobile = useMediaQuery('(max-width: 900px)')
const mobileFormOpen = ref(false)
const mobileAuthMode = ref<'login' | 'register'>(props.mode)

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback

  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const AUTH_VISIT_KEY = 'carbon-auth-visited'

function resolveMobileAuthMode(): 'login' | 'register' {
  if (!import.meta.client) return 'register'

  const users = safeParse<unknown[]>(localStorage.getItem('carbon-users'), [])
  if (users.length > 0) return 'login'

  const onboarding = safeParse<{ hasSeenOnboarding?: boolean } | null>(
    localStorage.getItem('carbon-onboarding'),
    null
  )
  if (onboarding?.hasSeenOnboarding) return 'login'

  if (localStorage.getItem(AUTH_VISIT_KEY) === '1') return 'login'

  return 'register'
}

const effectiveMode = computed(() => {
  if (isMobile.value && mobileFormOpen.value) return mobileAuthMode.value
  return props.mode
})

const isRegister = computed(() => effectiveMode.value === 'register')
const backendFetch = $fetch as unknown as <T = unknown>(
  url: string,
  options?: Record<string, unknown>
) => Promise<T>

const keepShortWords = (text: string) =>
  text.replace(/(^|[\s(])([А-Яа-яЁё]{1,2})\s+/g, '$1$2\u00a0')

const brandSlogan = computed(() =>
  keepShortWords('Рожденный в хаосе - стремится к порядку.')
)

const formTitle = computed(() =>
  isRegister.value ? 'Создайте аккаунт' : 'С возвращением'
)

const formDescription = computed(() =>
  keepShortWords(
    isRegister.value
      ? 'Заполните данные, чтобы создать профиль.'
      : 'Введите email и пароль, чтобы войти.'
  )
)

const AUTH_FORM_SCROLL_KEY = 'carbon-auth-open-form'

const authFormPanel = ref<HTMLElement | null>(null)
const error = ref('')
const form = reactive({
  name: '',
  email: '',
  phone: '',
  password: '',
  passwordConfirm: '',
  acceptedTerms: false,
})
const fieldErrors = reactive({
  name: '',
  email: '',
  phone: '',
  password: '',
  passwordConfirm: '',
  terms: '',
  code: '',
  resetEmail: '',
  resetPassword: '',
})
const pendingVerification = reactive({ active: false, email: '', code: '' })
const resetMode = ref(false)
const resetEmail = ref('')
const resetPassword = ref('')
const showPassword = ref(false)
const showPasswordConfirm = ref(false)
const showResetPassword = ref(false)

function togglePasswordVisibility(
  which: 'password' | 'confirm' | 'reset',
  event: MouseEvent
) {
  const flag =
    which === 'password'
      ? showPassword
      : which === 'confirm'
        ? showPasswordConfirm
        : showResetPassword
  const button = event.currentTarget as HTMLElement | null
  const input = button
    ?.closest('.password-field')
    ?.querySelector('input') as HTMLInputElement | null
  const start = input?.selectionStart ?? null
  const end = input?.selectionEnd ?? null
  flag.value = !flag.value
  void nextTick(() => {
    if (!input) return
    input.focus({ preventScroll: true })
    if (start == null || end == null) return
    try {
      input.setSelectionRange(start, end)
    } catch {
      /* type=password may reject selection in some browsers */
    }
  })
}
const resetMessage = ref('')
const isRequestingReset = ref(false)
const isConfirmingReset = ref(false)
const isStartingOAuth = ref(false)
const oauthMessage = ref('')
const resetToken = computed(() => {
  const value = route.query.resetToken
  return typeof value === 'string' ? value : ''
})

const captchaEnabled = Boolean(useRuntimeConfig().public.turnstileSiteKey)
const turnstileToken = ref('')
const turnstile = ref<{ reset: () => void } | null>(null)

// Turnstile tokens are single-use, so every submitted attempt needs a fresh one.
function refreshCaptcha() {
  if (!captchaEnabled) return
  turnstileToken.value = ''
  turnstile.value?.reset()
}

function missingCaptcha() {
  if (!captchaEnabled || turnstileToken.value) return false
  error.value = 'Подтвердите, что вы не робот'
  return true
}

function clearFieldErrors() {
  fieldErrors.name = ''
  fieldErrors.email = ''
  fieldErrors.phone = ''
  fieldErrors.password = ''
  fieldErrors.passwordConfirm = ''
  fieldErrors.terms = ''
  fieldErrors.code = ''
  fieldErrors.resetEmail = ''
  fieldErrors.resetPassword = ''
}

function onPhoneInput(value: string | number | undefined) {
  form.phone = formatPhoneInput(String(value ?? ''))
  fieldErrors.phone = ''
}

function onEmailInput(value: string | number | undefined) {
  form.email = formatEmailInput(String(value ?? ''))
  fieldErrors.email = ''
}

function onNameInput(value: string | number | undefined) {
  form.name = formatNameInput(String(value ?? ''))
  fieldErrors.name = ''
}

function onCodeInput(value: string | number | undefined) {
  pendingVerification.code = formatCodeInput(String(value ?? ''))
  fieldErrors.code = ''
}

function onPasswordInput(value: string | number | undefined) {
  form.password = formatPasswordInput(String(value ?? ''))
  fieldErrors.password = ''
}

function onPasswordConfirmInput(value: string | number | undefined) {
  form.passwordConfirm = formatPasswordInput(String(value ?? ''))
  fieldErrors.passwordConfirm = ''
}

function onResetEmailInput(value: string | number | undefined) {
  resetEmail.value = formatEmailInput(String(value ?? ''))
  fieldErrors.resetEmail = ''
}

function onResetPasswordInput(value: string | number | undefined) {
  resetPassword.value = formatPasswordInput(String(value ?? ''))
  fieldErrors.resetPassword = ''
}

function validateAuthForm() {
  clearFieldErrors()

  if (isRegister.value) {
    fieldErrors.name = validateName(form.name)
    fieldErrors.phone = validatePhone(form.phone)
    fieldErrors.passwordConfirm = validatePasswordConfirm(
      form.password,
      form.passwordConfirm
    )
    fieldErrors.password = validatePassword(form.password, { strict: true })
    if (!form.acceptedTerms) {
      fieldErrors.terms = 'Примите условия использования'
    }
  } else {
    fieldErrors.password = validatePassword(form.password)
  }

  fieldErrors.email = validateEmail(form.email)

  return ![
    fieldErrors.name,
    fieldErrors.email,
    fieldErrors.phone,
    fieldErrors.password,
    fieldErrors.passwordConfirm,
    fieldErrors.terms,
  ].some(Boolean)
}

onMounted(() => {
  if (import.meta.client && isMobile.value) {
    const hasDeepLink =
      Boolean(resetToken.value) ||
      route.query.oauth === 'success' ||
      typeof route.query.oauthError === 'string' ||
      typeof route.query.resetToken === 'string'

    if (hasDeepLink) {
      mobileAuthMode.value = props.mode === 'register' ? 'register' : 'login'
      mobileFormOpen.value = true
    }
  }

  if (
    import.meta.client &&
    sessionStorage.getItem(AUTH_FORM_SCROLL_KEY) === '1'
  ) {
    sessionStorage.removeItem(AUTH_FORM_SCROLL_KEY)
    scheduleAuthFormScroll()
  }

  const oauthError =
    typeof route.query.oauthError === 'string' ? route.query.oauthError : ''
  const oauthSuccess = route.query.oauth === 'success'

  if (oauthSuccess) {
    if (route.query.welcome === '1') {
      markWelcomeRegistrationPending()
    }
    void authStore.init({ force: true }).then(() => {
      window.location.assign('/')
    })
    return
  }

  if (!oauthError) return

  oauthMessage.value = getOAuthErrorMessage(oauthError)
  void router.replace({ path: isRegister.value ? '/register' : '/auth' })
})

function openMobileAuth() {
  mobileAuthMode.value = resolveMobileAuthMode()
  if (import.meta.client) {
    localStorage.setItem(AUTH_VISIT_KEY, '1')
  }
  mobileFormOpen.value = true
}

function closeMobileForm() {
  mobileFormOpen.value = false
  error.value = ''
  oauthMessage.value = ''
  clearFieldErrors()
}

function switchMobileAuthMode() {
  mobileAuthMode.value = isRegister.value ? 'login' : 'register'
  error.value = ''
  oauthMessage.value = ''
  clearFieldErrors()
}

function startDemo() {
  resetDemoData()
  accessStore.startDemo()
  void seedDemoWorkspaceIfNeeded().finally(() => {
    router.push('/')
  })
}

function scheduleAuthFormScroll() {
  if (!import.meta.client) return

  window.setTimeout(() => {
    if (!window.matchMedia('(max-width: 900px)').matches) return
    authFormPanel.value?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, 80)
}

function goBack() {
  if (isMobile.value && mobileFormOpen.value) {
    closeMobileForm()
    return
  }

  router.push('/onboarding')
}

function startOAuth(provider: 'google' | 'yandex') {
  error.value = ''
  oauthMessage.value = ''
  fieldErrors.terms = ''

  if (isRegister.value && !form.acceptedTerms) {
    fieldErrors.terms =
      'Перед регистрацией через Google или Яндекс примите условия использования'
    return
  }

  isStartingOAuth.value = true
  const params = new URLSearchParams({
    acceptedTerms: 'true',
    termsVersion: '2026-06-07',
  })
  window.location.assign(
    getBackendUrl(`/api/auth/${provider}?${params.toString()}`)
  )
}

function getOAuthErrorMessage(reason: string) {
  const map: Record<string, string> = {
    terms:
      'Для регистрации через Google или Яндекс нужно принять условия использования.',
    provider:
      'Не удалось получить данные аккаунта.\nПопробуйте другой способ входа.',
    invalid: 'Некорректный ответ авторизации. Попробуйте войти ещё раз.',
    failed: 'Вход через сервис не выполнен. Попробуйте другой способ.',
  }

  return map[reason] || map.failed
}

function openResetMode() {
  error.value = ''
  resetMessage.value = ''
  pendingVerification.active = false
  resetEmail.value = form.email
  resetMode.value = true
}

async function confirmEmailVerification() {
  error.value = ''
  resetMessage.value = ''
  fieldErrors.code = validateVerificationCode(pendingVerification.code)
  if (fieldErrors.code) return

  const email = pendingVerification.email || form.email.trim().toLowerCase()
  const code = pendingVerification.code.trim()

  const result = await authStore.verifyEmail(email, code)
  if (!result.success) {
    error.value = result.error || 'Не удалось подтвердить email'
    return
  }

  accessStore.wipeLocalWorkspace()
  accessStore.activateSubscription()
  markWelcomeRegistrationPending()
  window.location.assign('/')
}

async function resendEmailVerification() {
  error.value = ''
  resetMessage.value = ''
  const email = pendingVerification.email || form.email.trim().toLowerCase()
  if (!email.includes('@')) {
    error.value = 'Укажите email профиля'
    return
  }
  if (missingCaptcha()) return

  try {
    const response = await backendFetch<{ ok: boolean; sent: boolean }>(
      getBackendUrl('/api/auth/email-verification/resend'),
      {
        method: 'POST',
        body: { email, turnstileToken: turnstileToken.value },
        ...getBackendFetchOptions(),
      }
    )
    resetMessage.value = response.sent
      ? 'Новый код отправлен. Проверьте почту.'
      : 'Код уже подтверждён или письмо сейчас не уходит. Попробуйте позже или напишите в поддержку.'
  } catch (requestError) {
    error.value =
      getCaptchaErrorMessage(requestError) ||
      'Не удалось отправить новый код. Попробуйте ещё раз чуть позже.'
  } finally {
    pendingVerification.code = ''
    refreshCaptcha()
  }
}

async function requestPasswordReset() {
  error.value = ''
  resetMessage.value = ''
  fieldErrors.resetEmail = validateEmail(resetEmail.value)
  if (fieldErrors.resetEmail) return
  if (missingCaptcha()) return

  const email = resetEmail.value.trim().toLowerCase()

  isRequestingReset.value = true
  try {
    const response = await backendFetch<{ ok: boolean; sent?: boolean }>(
      getBackendUrl('/api/auth/password-reset/request'),
      {
        method: 'POST',
        body: { email, turnstileToken: turnstileToken.value },
        ...getBackendFetchOptions(),
      }
    )
    resetMessage.value = response.sent
      ? 'Если профиль найден, письмо для восстановления уже отправлено.'
      : 'Если письмо не придёт в течение нескольких минут, напишите в поддержку.'
  } catch (requestError) {
    error.value =
      getCaptchaErrorMessage(requestError) ||
      'Не удалось отправить письмо. Проверьте email и попробуйте ещё раз.'
  } finally {
    isRequestingReset.value = false
    refreshCaptcha()
  }
}

async function confirmPasswordReset() {
  error.value = ''
  resetMessage.value = ''
  fieldErrors.resetPassword = validatePassword(resetPassword.value)
  if (fieldErrors.resetPassword) return

  isConfirmingReset.value = true
  try {
    await backendFetch(getBackendUrl('/api/auth/password-reset/confirm'), {
      method: 'POST',
      body: { token: resetToken.value, password: resetPassword.value },
      ...getBackendFetchOptions(),
    })
    resetPassword.value = ''
    resetMessage.value = 'Пароль обновлён. Теперь можно войти.'
    await router.replace('/auth')
  } catch {
    error.value = 'Ссылка устарела или уже использована'
  } finally {
    isConfirmingReset.value = false
  }
}

async function submit() {
  error.value = ''
  form.email = form.email.trim()
  form.name = form.name.trim()
  if (isRegister.value) {
    form.phone = formatPhoneInput(form.phone)
  }

  if (!validateAuthForm()) {
    error.value = 'Проверьте поля формы'
    return
  }
  if (missingCaptcha()) return

  const wasRegister = isRegister.value
  const result: {
    success: boolean
    error?: string
    requiresVerification?: boolean
    email?: string
  } = wasRegister
    ? await authStore.register(
        form.email,
        form.password,
        form.name,
        'cloud',
        form.acceptedTerms,
        normalizePhone(form.phone),
        turnstileToken.value
      )
    : await authStore.login(
        form.email,
        form.password,
        'cloud',
        turnstileToken.value
      )
  if (!result.success) {
    refreshCaptcha()
    error.value = result.error || 'Не удалось выполнить действие'
    if (!wasRegister && error.value.includes('Подтвердите email')) {
      pendingVerification.active = true
      pendingVerification.email = form.email.trim().toLowerCase()
      pendingVerification.code = ''
      resetMessage.value = 'Введите код из письма или запросите новый.'
    }
    return
  }
  if (result.requiresVerification) {
    pendingVerification.active = true
    pendingVerification.email = result.email || form.email.trim().toLowerCase()
    pendingVerification.code = ''
    resetMode.value = false
    resetMessage.value = 'Мы отправили код подтверждения на вашу почту.'
    return
  }
  accessStore.wipeLocalWorkspace()
  accessStore.activateSubscription()
  window.location.assign('/')
}
</script>

<style scoped lang="scss">
.auth-page {
  --auth-substrate: var(--color-bg);
  width: 100%;
  height: 100dvh;
  margin: 0;
  padding: var(--space-2);
  box-sizing: border-box;
  overflow: hidden;
  background: var(--color-bg);
  color: var(--color-text-primary);
}

.auth-card {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 550px);
  gap: var(--space-2);
  overflow: hidden;
  background: transparent;
  animation: fade-in var(--duration-normal) var(--ease-standard) both;
}

.auth-card__form-slot {
  display: flex;
  flex-direction: column;
  justify-content: stretch;
  min-width: 0;
  min-height: 0;
  height: 100%;
  box-sizing: border-box;
  border-radius: var(--radius-lg);
  background: transparent;
  overflow: hidden;
  padding: var(--space-2);
}

.auth-card__brand-slot {
  padding: var(--space-2);
  position: relative;
  min-width: 0;
  min-height: 0;
  height: 100%;
  box-sizing: border-box;
  border-radius: var(--radius-lg);
  background: transparent;
  overflow: hidden;
}

.auth-card__brand {
  height: 100%;
  min-height: 0;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: transparent;
}

.auth-card__form {
  --pad: var(--space-6);
  width: 100%;
  max-width: 550px;
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  max-height: 100%;
  margin-inline: auto;
  padding: var(--pad);
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-text-primary);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  animation: fade-in var(--duration-normal) var(--ease-standard) both;

  :deep(.app-input) {
    @include form-control;
  }

  :deep(.app-form-field) {
    gap: var(--space-3);
  }

  :deep(.field-label) {
    font-size: var(--caption-size);
    line-height: var(--caption-leading);
  }
}

.form-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-shrink: 0;
}

.back-action {
  margin-left: calc(var(--space-2) * -1);
}

.form-header {
  display: grid;
  gap: var(--space-3);
  flex-shrink: 0;
  min-width: 0;

  h1 {
    @include heading-1;
    min-width: 0;
    color: var(--color-text-primary);
    font-family: var(--font-sans);
    overflow-wrap: break-word;
    word-break: normal;
  }

  p {
    @include body-text;
    margin: 0;
    max-width: 42ch;
    color: var(--color-text-secondary);
    overflow-wrap: break-word;
    word-break: normal;
  }
}

.consent-block {
  display: grid;
  gap: var(--space-1);
  flex-shrink: 0;
}

.oauth-consent {
  align-items: flex-start;
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  font-weight: var(--weight-normal);
  line-height: var(--body-leading);

  :deep(.app-checkbox__label) {
    min-width: 0;
    overflow-wrap: break-word;
    word-break: normal;
  }

  :deep(a) {
    color: var(--color-text-primary);
    font-size: inherit;
    font-weight: var(--weight-medium);
    line-height: inherit;
    text-decoration: none;

    &:hover {
      color: var(--color-accent);
    }
  }
}

.oauth-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  flex-shrink: 0;
}

.oauth-button {
  width: 100%;
  min-height: var(--space-12);
}

.oauth-icon {
  width: var(--space-5);
  height: var(--space-5);
  flex: 0 0 auto;
}

.yandex-icon {
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius-sm);
  background: #fc3f1d;
  color: #fff;
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
}

.auth-divider {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: var(--space-3);
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  line-height: var(--body-leading);
  flex-shrink: 0;

  &::before,
  &::after {
    content: '';
    height: 1px;
    background: var(--color-border);
  }
}

.auth-form {
  display: grid;
  gap: var(--space-5);
  flex: 0 0 auto;
  min-height: auto;
  align-content: start;
  overflow: visible;
}

.password-row {
  display: grid;
  gap: var(--space-5);
  min-width: 0;
}

.password-field {
  position: relative;
  min-width: 0;

  :deep(.app-input) {
    padding-inline-end: var(--space-11);
    -webkit-text-security: none;
  }
}

.password-toggle {
  position: absolute;
  top: 50%;
  right: var(--space-2);
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  transform: translateY(-50%);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  &:focus-visible {
    outline: none;
    color: var(--color-text-primary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-accent) 28%, transparent);
  }
}

:deep(input[name='email']),
:deep(input[autocomplete='username']) {
  -webkit-text-security: none !important;
}

.verification-card {
  @include surface-panel;
  @include meta-text;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-4);
  border-radius: var(--radius-md);

  strong {
    color: var(--color-text-primary);
  }

  p {
    margin: var(--space-1) 0 0;
  }
}

.submit-btn {
  width: 100%;
  min-height: var(--space-14);
  font-size: var(--text-md);
}

.inline-action.size-sm,
.inline-action {
  justify-self: start;
  width: fit-content;
}

.password-hint,
.switch-mode,
.legal-links {
  @include meta-text;
}

.switch-mode {
  flex-shrink: 0;

  a,
  &__link {
    @include inline-link;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;

    &:hover {
      color: var(--color-accent);
    }
  }
}

.legal-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  padding-bottom: var(--space-1);
  flex: 0 0 auto;

  a {
    @include inline-link;
  }
}

.auth-mobile-dock {
  display: none;
}

.auth-mobile-dock__btn {
  width: 100%;
  min-height: var(--space-12);
  border-width: 1px;
  border-style: solid;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.02em;
}

.error-text,
.success-text {
  margin: 0;
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.error-text {
  color: var(--color-error);
}

.error-text--oauth {
  width: 100%;
  margin-top: calc(var(--space-1) * -1);
  text-align: left;
  white-space: pre-line;
  overflow-wrap: break-word;
  word-break: normal;
}

.success-text {
  color: var(--color-success);
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (max-width: 900px) {
  .auth-page {
    padding: var(--space-2);
  }

  .auth-card {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
    gap: 0;
  }

  .auth-card__brand-slot {
    padding: 0;
    background: transparent;
  }

  .auth-card__brand-slot.is-mobile-landing {
    grid-row: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    height: 100%;
    min-height: 0;
    padding: 0;
  }

  .auth-card__brand-slot.is-mobile-landing .auth-card__brand {
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
  }

  .auth-mobile-dock {
    display: grid;
    position: relative;
    z-index: 3;
    flex: 0 0 auto;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
    width: 100%;
    padding-inline: 0;
    padding-bottom: max(var(--space-2), env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
  }

  .auth-mobile-dock__btn {
    min-height: var(--space-12);
    font-size: var(--text-sm);
  }

  .auth-mobile-dock__btn--primary {
    border-color: color-mix(in srgb, var(--color-text-primary) 88%, transparent);
    background: var(--color-text-primary);
    color: var(--color-bg);
  }

  .auth-mobile-dock__btn--demo {
    border-color: color-mix(in srgb, var(--color-text-primary) 55%, transparent);
    background: color-mix(in srgb, var(--color-bg) 72%, transparent);
    color: var(--color-text-primary);
  }

  .auth-card__form-slot.is-mobile-overlay {
    position: fixed;
    inset: 0;
    z-index: 15;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    min-height: 0;
    padding: var(--space-2);
    padding-bottom: max(var(--space-2), env(safe-area-inset-bottom, 0px));
    background: var(--auth-substrate);
    overflow: hidden;
  }

  .auth-card__form-slot.is-mobile-overlay .auth-card__form {
    flex: 1 1 auto;
    width: 100%;
    max-width: none;
    min-height: 0;
    height: auto;
    max-height: 100%;
    background: transparent;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    scrollbar-width: none;
    -ms-overflow-style: none;

    &::-webkit-scrollbar {
      width: 0;
      height: 0;
      display: none;
      background: transparent;
    }
  }

  .auth-card__form-slot.is-mobile-overlay .auth-form {
    flex: 0 0 auto;
    overflow: visible;
  }

  .auth-card__form-slot.is-mobile-overlay .legal-links {
    margin-top: var(--space-4);
    justify-content: center;
    align-items: center;
    text-align: center;
    width: 100%;
  }

  .auth-card__form {
    --pad: var(--space-5);
    max-width: none;
  }

  .legal-links {
    justify-content: center;
    align-items: center;
    text-align: center;
  }

  .form-header h1 {
    font-size: var(--heading-1-size);
    line-height: var(--heading-1-leading);
  }

  .oauth-actions {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-height: 760px) {
  .form-header p {
    display: none;
  }

  .auth-card__form {
    gap: var(--space-4);
    --pad: var(--space-4);
  }

  .auth-form {
    gap: var(--space-4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .auth-card,
  .auth-card__form {
    animation: none;
  }
}
</style>
