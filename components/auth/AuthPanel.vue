<template>
  <div class="auth-page">
    <div class="auth-card" :class="{ 'auth-card--long-form': emailOpen && !pendingVerification.active && !resetToken && !resetMode }">
      <div class="auth-card__brand-slot">
        <AuthBrandStage class="auth-card__brand" />
      </div>

      <ThemeToggleButton class="auth-theme-toggle" />

      <div class="auth-card__form-slot">
        <section ref="authFormPanel" class="auth-card__form" aria-labelledby="auth-title">
          <header class="auth-card__intro">
            <AppButton type="button" variant="ghost" icon-only class="back-action" aria-label="Назад" @click="goBack">
              <ArrowLeft :size="20" aria-hidden="true" />
            </AppButton>
            <h1 id="auth-title">{{ formTitle }}</h1>
          </header>

          <div class="auth-card__content">
            <p v-if="emailAvailable === false" class="auth-description" role="status">
              {{ localPreview ? 'В локальной сборке не подключена база аккаунтов.' : 'Вход по почте сейчас недоступен.' }}
              <a v-if="localPreview" class="auth-live-link" href="https://cof-board.com/auth?mode=login">Открыть вход на cof-board.com</a>
            </p>
            <p v-if="resetToken || resetMode" class="auth-description">{{ formDescription }}</p>

            <form v-if="pendingVerification.active" class="auth-form" @submit.prevent="confirmEmailVerification">
              <div class="auth-form__fields">
                <div class="verification-card">
                  <span>Код для адреса</span>
                  <strong>{{ pendingVerification.email }}</strong>
                  <p>Введите шестизначный код. Он действует 15 минут.</p>
                </div>
                <AppFormField label="Код подтверждения" for-id="auth-verification-code" hide-label
                  :error="fieldErrors.code || undefined">
                  <AppInput id="auth-verification-code" v-model="pendingVerification.code" type="text"
                    inputmode="numeric" placeholder="000000" autocomplete="one-time-code" maxlength="6" aria-required="true"
                    :invalid="Boolean(fieldErrors.code)" @update:model-value="onCodeInput" />
                </AppFormField>
              </div>
              <div v-if="resetMessage || error || captchaRequested" class="auth-form__messages">
                <p v-if="resetMessage" class="success-text" role="status">{{ resetMessage }}</p>
                <p v-if="error" class="error-text" role="alert">{{ error }}</p>
                <AuthTurnstile v-if="captchaRequested" v-model="turnstileToken" />
              </div>
              <AppButton type="submit" variant="primary" class="submit-btn" :loading="authStore.isLoading"
                :disabled="authStore.isLoading">
                {{ authStore.isLoading ? 'Проверяем…' : 'Подтвердить почту' }}
              </AppButton>
              <AppButton type="button" variant="link" class="inline-action" :disabled="isResendingVerification" @click="resendEmailVerification">
                Отправить код ещё раз
              </AppButton>
            </form>

            <form v-else-if="resetToken" class="auth-form" @submit.prevent="confirmPasswordReset">
              <div class="auth-form__fields">
                <AppFormField label="Новый пароль" for-id="auth-reset-password" hide-label hint="Минимум 8 символов"
                  :error="fieldErrors.resetPassword || undefined">
                  <div class="password-field">
                    <AppInput id="auth-reset-password" v-model="resetPassword"
                      :type="showResetPassword ? 'text' : 'password'"
                      placeholder="Введите новый пароль" autocomplete="new-password" maxlength="128" aria-required="true"
                      :invalid="Boolean(fieldErrors.resetPassword)" @update:model-value="onResetPasswordInput" />
                    <button type="button" class="password-toggle"
                      :aria-label="showResetPassword ? 'Скрыть пароль' : 'Показать пароль'"
                      :aria-pressed="showResetPassword" @pointerdown.prevent
                      @click="togglePasswordVisibility('reset', $event)">
                      <EyeOff v-if="showResetPassword" :size="20" />
                      <Eye v-else :size="20" />
                    </button>
                  </div>
                </AppFormField>
                <AppFormField label="Повторите пароль" for-id="auth-reset-password-confirm" hide-label
                  hint="Оба пароля должны совпадать" :error="fieldErrors.resetPasswordConfirm || undefined">
                  <div class="password-field">
                    <AppInput id="auth-reset-password-confirm" v-model="resetPasswordConfirm"
                      :type="showResetPasswordConfirm ? 'text' : 'password'"
                      placeholder="Повторите новый пароль" autocomplete="new-password" maxlength="128" aria-required="true"
                      :invalid="Boolean(fieldErrors.resetPasswordConfirm)"
                      @update:model-value="onResetPasswordConfirmInput" />
                    <button type="button" class="password-toggle"
                      :aria-label="showResetPasswordConfirm ? 'Скрыть пароль' : 'Показать пароль'"
                      :aria-pressed="showResetPasswordConfirm" @pointerdown.prevent
                      @click="togglePasswordVisibility('resetConfirm', $event)">
                      <EyeOff v-if="showResetPasswordConfirm" :size="20" />
                      <Eye v-else :size="20" />
                    </button>
                  </div>
                </AppFormField>
              </div>
              <div v-if="resetMessage || error" class="auth-form__messages">
                <p v-if="resetMessage" class="success-text" role="status">{{ resetMessage }}</p>
                <p v-if="error" class="error-text" role="alert">{{ error }}</p>
              </div>
              <AppButton type="submit" variant="primary" class="submit-btn" :loading="isConfirmingReset"
                :disabled="isConfirmingReset">
                {{ isConfirmingReset ? 'Сохраняем…' : 'Сохранить новый пароль' }}
              </AppButton>
            </form>

            <form v-else-if="resetMode" class="auth-form" @submit.prevent="requestPasswordReset">
              <div class="auth-form__fields">
                <AppFormField label="Электронная почта" for-id="auth-reset-email" hide-label
                  :error="fieldErrors.resetEmail || undefined">
                  <AppInput id="auth-reset-email" v-model="resetEmail" type="text" inputmode="email" name="email" aria-required="true"
                    placeholder="Электронная почта" autocomplete="username" maxlength="254" spellcheck="false"
                    autocapitalize="none" :invalid="Boolean(fieldErrors.resetEmail)"
                    @update:model-value="onResetEmailInput" />
                </AppFormField>
              </div>
              <div v-if="resetMessage || error || captchaRequested" class="auth-form__messages">
                <p v-if="resetMessage" class="success-text" role="status">{{ resetMessage }}</p>
                <p v-if="error" class="error-text" role="alert">{{ error }}</p>
                <AuthTurnstile v-if="captchaRequested" v-model="turnstileToken" />
              </div>
              <AppButton type="submit" variant="primary" class="submit-btn" :loading="isRequestingReset"
                :disabled="isRequestingReset">
                {{ isRequestingReset ? 'Отправляем…' : 'Отправить письмо' }}
              </AppButton>
              <AppButton type="button" variant="link" class="inline-action" @click="goBack">
                Вернуться ко входу
              </AppButton>
            </form>

            <form v-else class="auth-form" @submit.prevent="emailOpen && submit()">
              <div v-if="!emailOpen" class="oauth-actions" :class="{ 'is-register': isRegister }" role="group" :aria-label="oauthGroupLabel">
                <div class="auth-method">
                  <span v-if="lastMethod === 'google'" id="last-google" class="last-login">Последний вход</span>
                  <AppButton type="button" variant="secondary" class="oauth-button" :disabled="isStartingOAuth"
                    :aria-describedby="lastMethod === 'google' ? 'last-google' : undefined" @click="startOAuth('google')">
                    <svg class="oauth-icon" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285f4"
                        d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.41Z" />
                      <path fill="#34a853"
                        d="M12 22c2.7 0 4.97-.9 6.62-2.36l-3.24-2.54c-.9.6-2.05.96-3.38.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.62A10 10 0 0 0 12 22Z" />
                      <path fill="#fbbc05"
                        d="M6.39 13.93A6.02 6.02 0 0 1 6.07 12c0-.67.11-1.32.32-1.93V7.45H3.04A10 10 0 0 0 2 12c0 1.61.39 3.14 1.04 4.55l3.35-2.62Z" />
                      <path fill="#ea4335"
                        d="M12 5.94c1.47 0 2.79.51 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.96 5.45l3.35 2.62C7.18 7.7 9.39 5.94 12 5.94Z" />
                    </svg>
                    {{ isRegister ? 'Продолжить с Google' : 'Войти через Google' }}
                  </AppButton>
                </div>
                <div class="auth-method">
                  <span v-if="lastMethod === 'yandex'" id="last-yandex" class="last-login">Последний вход</span>
                  <AppButton type="button" variant="secondary" class="oauth-button" :disabled="isStartingOAuth"
                    :aria-describedby="lastMethod === 'yandex' ? 'last-yandex' : undefined" @click="startOAuth('yandex')">
                    <span class="oauth-icon yandex-icon" aria-hidden="true">Я</span>
                    {{ isRegister ? 'Продолжить с Яндексом' : 'Войти через Яндекс' }}
                  </AppButton>
                </div>
                <div class="auth-method">
                  <span v-if="lastMethod === 'email'" id="last-email" class="last-login">Последний вход</span>
                  <AppButton id="email-method" type="button" variant="primary" class="oauth-button"
                    :aria-describedby="lastMethod === 'email' ? 'last-email' : undefined"
                    :disabled="isStartingOAuth" @click="openEmail">
                    <Mail class="mail-icon" :size="20" aria-hidden="true" />
                    {{ isRegister ? 'Зарегистрироваться по почте' : 'Войти по почте' }}
                  </AppButton>
                </div>
              </div>

              <div v-else class="auth-form__fields">
                <AppFormField v-if="isRegister" label="Имя" for-id="auth-name" hide-label
                  :error="fieldErrors.name || undefined">
                  <AppInput id="auth-name" v-model="form.name" placeholder="Ваше имя"
                    autocomplete="name" maxlength="40" aria-required="true"
                    :invalid="Boolean(fieldErrors.name)" @update:model-value="onNameInput" />
                </AppFormField>

                <AppFormField label="Электронная почта" for-id="auth-email" hide-label :error="fieldErrors.email || undefined">
                  <AppInput id="auth-email" :key="`email-${effectiveMode}`" v-model="form.email" type="text"
                    inputmode="email" name="email" aria-required="true" placeholder="Электронная почта" autocomplete="username"
                    maxlength="254" spellcheck="false" autocapitalize="none"
                    :invalid="Boolean(fieldErrors.email)" @update:model-value="onEmailInput" />
                </AppFormField>
                <AppFormField
                  label="Пароль"
                  for-id="auth-password" hide-label
                  :hint="isRegister ? 'От 8 символов, включая цифру и спецсимвол' : undefined"
                  :error="fieldErrors.password || undefined"
                >
                  <div class="password-field">
                    <AppInput
                      id="auth-password"
                      aria-required="true"
                      v-model="form.password"
                      :type="showPassword ? 'text' : 'password'"
                      placeholder="Пароль"
                      maxlength="128"
                      :autocomplete="isRegister ? 'new-password' : 'current-password'"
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
                      <EyeOff v-if="showPassword" :size="20" />
                      <Eye v-else :size="20" />
                    </button>
                  </div>
                </AppFormField>

                <AppFormField
                  v-if="isRegister"
                  label="Повторите пароль"
                  for-id="auth-password-confirm" hide-label
                  :error="fieldErrors.passwordConfirm || undefined"
                >
                  <div class="password-field">
                    <AppInput
                      id="auth-password-confirm"
                      aria-required="true"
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
                      :aria-label="showPasswordConfirm ? 'Скрыть пароль' : 'Показать пароль'"
                      :aria-pressed="showPasswordConfirm"
                      @pointerdown.prevent
                      @click="togglePasswordVisibility('confirm', $event)"
                    >
                      <EyeOff v-if="showPasswordConfirm" :size="20" />
                      <Eye v-else :size="20" />
                    </button>
                  </div>
                </AppFormField>
              </div>

              <div v-if="isRegister" class="consent-block">
                <div class="oauth-consent">
                  <AppCheckbox v-model="form.acceptedTerms"
                    :invalid="Boolean(fieldErrors.terms)" @update:model-value="onTermsChange">
                    Принимаю<span class="consent-label-tail"> Условия использования и Политику конфиденциальности</span>
                  </AppCheckbox>
                  <NuxtLink to="/terms" target="_blank" rel="noopener noreferrer">Условия использования</NuxtLink>
                  и <NuxtLink to="/privacy" target="_blank" rel="noopener noreferrer">Политику конфиденциальности</NuxtLink>.
                </div>
                <p v-if="fieldErrors.terms" class="error-text" role="alert">
                  {{ fieldErrors.terms }}
                </p>
              </div>

              <template v-if="emailOpen">
                <div v-if="error || captchaRequested" class="auth-form__messages">
                  <p v-if="error" class="error-text" role="alert">{{ error }}</p>
                  <AuthTurnstile v-if="captchaRequested" v-model="turnstileToken" />
                </div>
                <div class="auth-form__cta">
                  <AppButton type="submit" variant="primary" class="submit-btn" :loading="authStore.isLoading"
                    :disabled="authStore.isLoading">
                    {{
                      authStore.isLoading
                        ? 'Подождите…'
                        : isRegister
                          ? 'Создать аккаунт'
                          : 'Войти'
                    }}
                  </AppButton>
                  <AppButton v-if="!isRegister" type="button" variant="link" class="inline-action forgot" @click="openResetMode">
                    Забыли пароль?
                  </AppButton>
                </div>
              </template>

              <template v-else>
                <p v-if="resetMessage" class="success-text" role="status">{{ resetMessage }}</p>
                <p v-if="oauthMessage" class="error-text error-text--oauth" role="alert">
                  {{ oauthMessage }}
                </p>
              </template>

              <p class="switch-mode">
                {{ isRegister ? 'Уже есть аккаунт?' : 'Нет аккаунта?' }}
                <button v-if="emailOpen && showRegisterHint && !isRegister" type="button"
                  class="switch-mode__link" @click="switchToRegister">
                  Зарегистрироваться
                </button>
                <NuxtLink
                  v-else
                  class="switch-mode__link"
                  :to="isRegister
                    ? { path: '/auth', query: { mode: 'login' } }
                    : { path: '/register', query: { mode: 'register' } }"
                >
                  {{ isRegister ? 'Войти' : 'Зарегистрироваться' }}
                </NuxtLink>
              </p>
            </form>
          </div>

          <footer class="auth-footer">
            <div class="legal-links">
              <NuxtLink to="/support" target="_blank" rel="noopener noreferrer">Поддержка</NuxtLink>
              <NuxtLink to="/terms" target="_blank" rel="noopener noreferrer">Условия</NuxtLink>
              <NuxtLink to="/privacy" target="_blank" rel="noopener noreferrer">Конфиденциальность</NuxtLink>
            </div>
          </footer>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import ArrowLeft from 'lucide-vue-next/dist/esm/icons/arrow-left.js'
import { beginLoginHint, finishLoginHint, lastLoginMethod, rememberLoginMethod, type LoginMethod } from '~/utils/lastLoginMethod'
import Mail from 'lucide-vue-next/dist/esm/icons/mail.js'
import Eye from 'lucide-vue-next/dist/esm/icons/eye.js'
import EyeOff from 'lucide-vue-next/dist/esm/icons/eye-off.js'
import {
  getBackendFetchOptions,
  getBackendUrl,
  getCaptchaErrorMessage,
} from '~/utils/backend'
import { markWelcomeRegistrationPending } from '~/utils/registrationWelcome'
import { oauthTermsQuery } from '~/shared/legal'

const props = defineProps<{ mode: 'login' | 'register' | 'auto' }>()
const accessStore = useAccessStore()
const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()
const knownAccount = ref(false)
const effectiveMode = computed(() => {
  if (props.mode !== 'auto') return props.mode
  return getQueryMode() ?? (route.path === '/auth' && knownAccount.value ? 'login' : 'register')
})

const isRegister = computed(() => effectiveMode.value === 'register')
useSeoMeta({
  title: () => isRegister.value ? 'Регистрация' : 'Вход',
  description: () => isRegister.value ? 'Создание профиля COF Board.' : 'Вход в личное пространство COF Board.',
})
const backendFetch = $fetch as unknown as <T = unknown>(
  url: string,
  options?: Record<string, unknown>
) => Promise<T>

const AUTH_FORM_SCROLL_KEY = 'carbon-auth-open-form'
const ACCOUNT_KNOWN_KEY = 'carbon-account-known'

const authFormPanel = ref<HTMLElement | null>(null)
const error = ref('')
const showRegisterHint = ref(false)
const form = reactive({
  name: '',
  email: '',
  password: '',
  passwordConfirm: '',
  acceptedTerms: false,
})
const fieldErrors = reactive({
  name: '',
  email: '',
  password: '',
  passwordConfirm: '',
  terms: '',
  code: '',
  resetEmail: '',
  resetPassword: '',
  resetPasswordConfirm: '',
})
const pendingVerification = reactive({ active: false, email: '', code: '' })
const resetMode = ref(false)
const resetEmail = ref('')
const resetPassword = ref('')
const resetPasswordConfirm = ref('')
const showPassword = ref(false)
const showPasswordConfirm = ref(false)
const showResetPassword = ref(false)
const showResetPasswordConfirm = ref(false)

function togglePasswordVisibility(
  which: 'password' | 'confirm' | 'reset' | 'resetConfirm',
  event: MouseEvent
) {
  const flag =
    which === 'password'
      ? showPassword
      : which === 'confirm'
        ? showPasswordConfirm
        : which === 'reset'
          ? showResetPassword
          : showResetPasswordConfirm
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
    if (!['text', 'search', 'url', 'tel', 'password'].includes(input.type)) return
    input.setSelectionRange(start, end)
  })
}
const resetMessage = ref('')
const resetRequest = shallowRef<AbortController | null>(null)
const isRequestingReset = computed(() => Boolean(resetRequest.value))
const isConfirmingReset = ref(false)
const isStartingOAuth = ref(false)
const oauthMessage = ref('')
const lastMethod = ref<LoginMethod | null>(null)
const emailOpen = ref(false)

async function openEmail() {
  emailOpen.value = true
  oauthMessage.value = ''
  resetMessage.value = ''
  fieldErrors.terms = ''
  await nextTick()
  authFormPanel.value?.querySelector<HTMLInputElement>('#auth-name, #auth-email')?.focus()
}
const resetToken = computed(() => {
  const value = route.query.resetToken
  return typeof value === 'string' ? value : ''
})

const formTitle = computed(() => {
  if (pendingVerification.active) return 'Проверьте почту'
  if (resetToken.value) return 'Новый пароль'
  if (resetMode.value) return 'Сброс пароля'
  if (emailOpen.value) return isRegister.value ? 'Регистрация по почте' : 'Вход по почте'
  return isRegister.value ? 'Регистрация' : 'Вход'
})

const formDescription = computed(() => resetToken.value ? 'Придумайте новый пароль.' : 'Пришлём ссылку для смены пароля.')

const oauthGroupLabel = computed(() =>
  isRegister.value ? 'Регистрация через сервис' : 'Вход через сервис'
)

const localPreview = import.meta.dev
const emailAvailable = ref<boolean | null>(null)
let emailStatus: Promise<boolean | null> | undefined

function checkEmailAvailability() {
  emailStatus ??= backendFetch<{ emailAvailable?: boolean }>(
    getBackendUrl('/api/auth/providers'),
    { ...getBackendFetchOptions(), retry: 0, timeout: 5000 }
  ).then((providers) => {
    emailAvailable.value = typeof providers.emailAvailable === 'boolean' ? providers.emailAvailable : null
    return emailAvailable.value
  }).catch(() => null).finally(() => { emailStatus = undefined })
  return emailStatus
}

async function emailServiceUnavailable() {
  if ((emailAvailable.value ?? await checkEmailAvailability()) !== false) return false
  refreshCaptcha()
  return true
}

const captchaEnabled = Boolean(useRuntimeConfig().public.turnstileSiteKey)
const turnstileToken = ref('')
const captchaRequested = ref(false)
const isResendingVerification = ref(false)
let resumeAfterCaptcha: (() => Promise<void>) | null = null

function refreshCaptcha() {
  resumeAfterCaptcha = null
  captchaRequested.value = false
  turnstileToken.value = ''
}

function missingCaptcha(action: () => Promise<void>) {
  if (!captchaEnabled || turnstileToken.value) return false
  resumeAfterCaptcha = action
  captchaRequested.value = true
  return true
}

watch(turnstileToken, (token) => {
  if (!token || !captchaRequested.value || !resumeAfterCaptcha) return
  const resume = resumeAfterCaptcha
  resumeAfterCaptcha = null
  void resume()
})

// An old click must not send a changed form or reopen an abandoned step.
watch(
  () => [
    emailOpen.value, resetMode.value, resetToken.value, pendingVerification.active,
    pendingVerification.email, resetEmail.value, form.email, form.name, form.password,
    form.passwordConfirm, form.acceptedTerms,
  ],
  refreshCaptcha,
  { flush: 'sync' }
)

function clearFieldErrors() {
  fieldErrors.name = ''
  fieldErrors.email = ''
  fieldErrors.password = ''
  fieldErrors.passwordConfirm = ''
  fieldErrors.terms = ''
  fieldErrors.code = ''
  fieldErrors.resetEmail = ''
  fieldErrors.resetPassword = ''
  fieldErrors.resetPasswordConfirm = ''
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

function onResetPasswordConfirmInput(value: string | number | undefined) {
  resetPasswordConfirm.value = formatPasswordInput(String(value ?? ''))
  fieldErrors.resetPasswordConfirm = ''
}

function onTermsChange() {
  fieldErrors.terms = ''
}

function validateAuthForm() {
  clearFieldErrors()

  if (isRegister.value) {
    fieldErrors.name = validateName(form.name)
    fieldErrors.passwordConfirm = validatePasswordConfirm(
      form.password,
      form.passwordConfirm
    )
    fieldErrors.password = validatePassword(form.password, { strict: true })
    if (!form.acceptedTerms) {
      fieldErrors.terms = 'Примите условия и политику конфиденциальности.'
    }
  } else {
    fieldErrors.password = validatePassword(form.password)
  }

  fieldErrors.email = validateEmail(form.email)

  return ![
    fieldErrors.name,
    fieldErrors.email,
    fieldErrors.password,
    fieldErrors.passwordConfirm,
    fieldErrors.terms,
  ].some(Boolean)
}

function getQueryMode(): 'login' | 'register' | null {
  const value = route.query.mode
  return value === 'register' || value === 'login' ? value : null
}

function closeEmail() {
  emailOpen.value = false
  showRegisterHint.value = false
  form.password = ''
  form.passwordConfirm = ''
  showPassword.value = false
  showPasswordConfirm.value = false
  turnstileToken.value = ''
  error.value = ''
  clearFieldErrors()
}

function focusFirstMethod() {
  authFormPanel.value?.querySelector<HTMLButtonElement>('.oauth-actions button:enabled')?.focus()
}

watch(
  effectiveMode,
  () => {
    closeEmail()
    form.acceptedTerms = false
    pendingVerification.active = false
    pendingVerification.code = ''
    resetMode.value = false
    resetMessage.value = ''
    oauthMessage.value = ''
    void nextTick(focusFirstMethod)
  },
  { flush: 'sync' }
)

watch(
  () => pendingVerification.active,
  (active) => {
    if (active) authFormPanel.value?.querySelector<HTMLInputElement>('#auth-verification-code')?.focus()
  },
  { flush: 'post' }
)

function onPageShow(event: PageTransitionEvent) {
  if (!event.persisted || !isStartingOAuth.value) return
  isStartingOAuth.value = false
  finishLoginHint(false)
  lastMethod.value = lastLoginMethod()
}

onBeforeUnmount(() => {
  window.removeEventListener('pageshow', onPageShow)
  resetRequest.value?.abort()
})

onMounted(() => {
  window.addEventListener('pageshow', onPageShow)
  void checkEmailAvailability()
  lastMethod.value = lastLoginMethod()
  knownAccount.value = Boolean(authStore.hasRegisteredUsers || lastMethod.value)
  try {
    knownAccount.value ||= localStorage.getItem(ACCOUNT_KNOWN_KEY) === '1'
  } catch {
    // Private browsing may disable persistence.
  }
  const history = window.history.state
  if ([history?.back, history?.forward].some(path => /^\/(auth|register)(?:[?#]|$)/.test(path ?? ''))) {
    void nextTick(focusFirstMethod)
  }

  try {
    if (sessionStorage.getItem(AUTH_FORM_SCROLL_KEY) === '1') {
      sessionStorage.removeItem(AUTH_FORM_SCROLL_KEY)
      scheduleAuthFormScroll()
    }
  } catch {
    // No saved scroll preference.
  }

  const oauthError =
    typeof route.query.oauthError === 'string' ? route.query.oauthError : ''
  const oauthSuccess = route.query.oauth === 'success'

  if (oauthSuccess) {
    if (route.query.welcome === '1') {
      markWelcomeRegistrationPending()
    }
    void authStore.init({ force: true }).then(() => {
      if (authStore.isAuthenticated && authStore.currentUser) window.location.replace('/app')
      else oauthMessage.value = getOAuthErrorMessage('failed')
    })
    return
  }

  if (!oauthError) return

  finishLoginHint(false)
  oauthMessage.value = getOAuthErrorMessage(oauthError)
  void router.replace({ path: route.path, query: { mode: effectiveMode.value } })
})

async function switchToRegister() {
  await router.replace({ path: route.path, query: { mode: 'register' } })
  if (isRegister.value) await openEmail()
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
  if (resetMode.value && !resetToken.value) {
    resetRequest.value?.abort()
    resetRequest.value = null
    resetMode.value = false
    error.value = ''
    turnstileToken.value = ''
    clearFieldErrors()
    void openEmail()
    return
  }
  if (emailOpen.value && !resetToken.value && !pendingVerification.active) {
    closeEmail()
    void nextTick(() => authFormPanel.value?.querySelector<HTMLButtonElement>('#email-method')?.focus())
    return
  }
  const prev = import.meta.client ? window.history.state?.back : null
  const safe = typeof prev === 'string' && prev.startsWith('/') && !prev.startsWith('/auth') && !prev.startsWith('/register')
  if (safe) {
    router.back()
    return
  }
  void router.push('/')
}

function startOAuth(provider: 'google' | 'yandex') {
  error.value = ''
  resetMessage.value = ''
  oauthMessage.value = ''
  fieldErrors.terms = ''

  if (isRegister.value && !form.acceptedTerms) {
    fieldErrors.terms = 'Примите условия и политику конфиденциальности.'
    return
  }

  beginLoginHint(provider)
  isStartingOAuth.value = true
  const query = oauthTermsQuery(isRegister.value, form.acceptedTerms)
  window.location.assign(getBackendUrl(`/api/auth/${provider}${query}`))
}

function getOAuthErrorMessage(reason: string) {
  const map: Record<string, string> = {
    terms: 'Аккаунт не найден. Зарегистрируйтесь или выберите другой способ входа.',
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
  turnstileToken.value = ''
  pendingVerification.active = false
  resetEmail.value = form.email
  resetMode.value = true
  void nextTick(() => authFormPanel.value?.querySelector<HTMLInputElement>('#auth-reset-email')?.focus())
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
  rememberLoginMethod('email')
  window.location.replace('/app')
}

async function resendEmailVerification() {
  if (isResendingVerification.value) return
  error.value = ''
  resetMessage.value = ''
  const email = pendingVerification.email || form.email.trim().toLowerCase()
  if (!email.includes('@')) {
    error.value = 'Укажите email профиля'
    return
  }
  if (await emailServiceUnavailable() || isResendingVerification.value) return
  if (missingCaptcha(resendEmailVerification)) return

  isResendingVerification.value = true
  try {
    await backendFetch<{ ok: boolean; accepted?: boolean }>(
      getBackendUrl('/api/auth/email-verification/resend'),
      {
        method: 'POST',
        body: { email, turnstileToken: turnstileToken.value },
        ...getBackendFetchOptions(),
      }
    )
    resetMessage.value = 'Запрос принят. Проверьте почту и папку «Спам» через несколько минут.'
  } catch (requestError) {
    error.value =
      getCaptchaErrorMessage(requestError) ||
      'Не удалось отправить новый код. Попробуйте ещё раз чуть позже.'
  } finally {
    pendingVerification.code = ''
    isResendingVerification.value = false
    refreshCaptcha()
  }
}

async function requestPasswordReset() {
  if (isRequestingReset.value) return
  error.value = ''
  resetMessage.value = ''
  fieldErrors.resetEmail = validateEmail(resetEmail.value)
  if (fieldErrors.resetEmail) return
  if (await emailServiceUnavailable() || isRequestingReset.value) return
  if (missingCaptcha(requestPasswordReset)) return

  const email = resetEmail.value.trim().toLowerCase()

  const request = new AbortController()
  resetRequest.value = request
  try {
    await backendFetch<{ ok: boolean; accepted?: boolean }>(
      getBackendUrl('/api/auth/password-reset/request'),
      {
        method: 'POST',
        body: { email, turnstileToken: turnstileToken.value },
        ...getBackendFetchOptions(),
        signal: request.signal,
      }
    )
    if (request.signal.aborted) return
    resetMessage.value = 'Запрос принят. Если аккаунт существует, письмо должно прийти в течение нескольких минут. Проверьте также папку «Спам».'
  } catch (requestError) {
    if (request.signal.aborted) return
    error.value =
      getCaptchaErrorMessage(requestError) ||
      'Не удалось отправить письмо. Проверьте email и попробуйте ещё раз.'
  } finally {
    if (!request.signal.aborted) {
      resetRequest.value = null
      refreshCaptcha()
    }
  }
}

async function confirmPasswordReset() {
  error.value = ''
  resetMessage.value = ''
  fieldErrors.resetPassword = validatePassword(resetPassword.value)
  if (fieldErrors.resetPassword) return
  fieldErrors.resetPasswordConfirm = validatePasswordConfirm(
    resetPassword.value,
    resetPasswordConfirm.value
  )
  if (fieldErrors.resetPasswordConfirm) return

  isConfirmingReset.value = true
  try {
    await backendFetch(getBackendUrl('/api/auth/password-reset/confirm'), {
      method: 'POST',
      body: { token: resetToken.value, password: resetPassword.value },
      ...getBackendFetchOptions(),
    })
    resetPassword.value = ''
    resetPasswordConfirm.value = ''
    await router.replace({ path: '/auth', query: { mode: 'login' } })
    resetMessage.value = 'Пароль обновлён. Теперь можно войти.'
    void nextTick(focusFirstMethod)
  } catch {
    error.value = 'Не удалось изменить пароль. Если ссылка устарела, запросите новую.'
  } finally {
    isConfirmingReset.value = false
  }
}

async function submit() {
  if (authStore.isLoading) return
  error.value = ''
  form.email = form.email.trim()
  form.name = form.name.trim()

  if (!validateAuthForm()) {
    await nextTick()
    authFormPanel.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  if (await emailServiceUnavailable() || authStore.isLoading) return
  if (missingCaptcha(submit)) return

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
        '',
        turnstileToken.value
      )
      : await authStore.login(
        form.email,
        form.password,
        'cloud',
        turnstileToken.value
      )
  refreshCaptcha()
  if (!result.success) {
    error.value = result.error || 'Проверьте данные и попробуйте снова.'
    showRegisterHint.value = !wasRegister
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
    resetMessage.value = 'Проверьте почту и папку «Спам». Если кода нет, запросите новый.'
    return
  }
  accessStore.wipeLocalWorkspace()
  accessStore.activateSubscription()
  if (wasRegister) markWelcomeRegistrationPending()
  rememberLoginMethod('email')
  window.location.replace('/app')
}
</script>

<style scoped lang="scss">
.auth-page {
  block-size: 100dvh;
  background: var(--color-bg);
  color: var(--color-text-primary);
}

.auth-card {
  position: relative;
  --auth-brand-width: 65%;
  display: grid;
  grid-template-columns: minmax(0, 65fr) minmax(0, 35fr);
  grid-template-rows: minmax(0, 1fr);
  block-size: 100%;
}

.auth-theme-toggle {
  position: absolute;
  inset-block-start: max(var(--space-6), env(safe-area-inset-top, 0px));
  inset-inline-start: calc(var(--auth-brand-width) - var(--touch-target) - var(--space-6));
  z-index: 2;
}

.auth-card__brand-slot {
  padding: var(--space-4);
  min-inline-size: 0;
  overflow: hidden;
}

.auth-card__brand {
  block-size: 100%;
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.auth-card__form-slot {
  min-inline-size: 0;
  min-block-size: 0;
}

.auth-card__form {
  --control-height: var(--space-14);
  --inset: var(--space-6);
  --step-gap: var(--space-3);
  --heading-gap: var(--space-5);
  --links-gap: var(--space-6);
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  inline-size: min(100%, 25rem + 2 * var(--inset));
  block-size: 100%;
  margin-inline: auto;
  padding-inline: var(--inset);
  padding-block-start: max(var(--space-4), env(safe-area-inset-top, 0px));
  padding-block-end: max(var(--space-4), env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;

  // Split spare height around the form, but keep support below both spacers.
  &::before,
  &::after {
    content: '';
    pointer-events: none;
  }

  &::before,
  &::after {
    flex: 1 0 0;
  }

  &::after { order: 1; }
}

.auth-card__intro,
.auth-card__content,
.auth-footer {
  flex: none;
  min-inline-size: 0;
}

.auth-card__intro {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-block-size: var(--touch-target);
  margin-block-end: var(--heading-gap);
  padding-inline: calc(var(--touch-target) + var(--space-1));
  text-align: center;

  .back-action {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: 0;
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
    min-block-size: var(--touch-target);
    flex: none;
  }

  h1 {
    @include heading-2;
    overflow-wrap: break-word;
    word-break: normal;
    text-wrap: balance;
  }
}

.auth-card__content,
.auth-form,
.auth-form__fields,
.auth-form__cta,
.oauth-actions,
.auth-form__messages {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--step-gap);
}

.auth-method,
.consent-block,
.verification-card {
  display: grid;
  gap: var(--space-1);
  grid-template-columns: minmax(0, 1fr);
}

.auth-description,
.verification-card {
  @include body-text;
  color: var(--color-text-secondary);
}

.auth-live-link { @include inline-link; }

.verification-card strong {
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
}

.auth-form {
  .oauth-button,
  .submit-btn {
    inline-size: 100%;
    min-block-size: var(--control-height);
    padding-inline: var(--space-3);
    white-space: normal;
    line-height: var(--leading-tight);
  }

  .inline-action {
    justify-self: center;
    min-block-size: var(--touch-target);
  }

  :deep(.app-input) {
    block-size: var(--control-height);
    min-inline-size: 0;
    padding-inline-start: var(--space-4);
  }
}

.last-login {
  text-align: center;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.oauth-icon {
  inline-size: var(--control-glyph);
  block-size: var(--control-glyph);
  flex: none;
}

.yandex-icon {
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius-full);
  background: var(--brand-yandex);
  color: var(--color-text-inverse);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
}

@container (max-width: 18rem) {
  .is-register .mail-icon { display: none; }
}

.password-field {
  position: relative;

  :deep(.app-input) {
    padding-inline-end: calc(var(--touch-target) + var(--space-2));
  }
}

.password-toggle {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-end: var(--space-1);
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);

  &:hover, &:focus-visible {
    color: var(--color-text-primary);
  }
}

:deep(input[autocomplete='username']) {
  -webkit-text-security: none !important;
}

.oauth-consent {
  --checkbox-indent: calc(var(--control-glyph) + var(--space-2));
  padding-inline-start: var(--checkbox-indent);
  color: var(--color-text-secondary);
  font-size: var(--body-size);
  font-weight: var(--weight-normal);
  line-height: var(--body-leading);
  overflow-wrap: break-word;
  word-break: normal;

  :deep(.app-checkbox) {
    margin-inline-start: calc(-1 * var(--checkbox-indent));
    margin-inline-end: var(--space-1);
    min-height: var(--space-6);
    color: inherit;
    vertical-align: baseline;
  }

  .consent-label-tail {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }

  :deep(.app-checkbox__input:not(:checked, [data-invalid], [aria-invalid="true"]) + .app-checkbox__box) {
    border-color: var(--color-text-secondary);
  }

  :deep(a) {
    @include inline-link;
  }
}

.error-text,
.success-text {
  @include body-text;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.error-text { color: var(--color-error); }
.success-text { color: var(--color-success); }

.switch-mode {
  @include body-text;
  color: var(--color-text-secondary);
  text-align: center;

  .switch-mode__link {
    display: inline;
    padding: 0;
    border: 0;
    font: inherit;
    @include inline-link;
    font-weight: var(--weight-semibold);
    cursor: pointer;

    @media (pointer: coarse) {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--touch-target);
    }
  }
}

.auth-footer {
  order: 2;
  margin-block-start: var(--links-gap);
  text-align: center;
}

.legal-links {
  @include meta-text;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  column-gap: var(--space-4);

  a {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--space-7);
    @include inline-link(var(--color-text-secondary), var(--color-text-primary));
  }
}

@media (pointer: coarse) {
  .legal-links a { min-block-size: var(--touch-target); }
}

@media (900px < width < 1200px) {
  .auth-card {
    --auth-brand-width: 60%;
    grid-template-columns: minmax(0, 60fr) minmax(0, 40fr);
  }
}

@media (max-width: 900px) {
  .auth-card {
    --auth-sheet-radius: var(--radius-xl);
    --auth-art-min: clamp(9rem, 40dvh, 26rem);

    position: relative;
    isolation: isolate;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(var(--auth-art-min), 1fr) max-content;
    overflow-y: auto;
  }

  .auth-theme-toggle {
    inset-inline-start: auto;
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    inset-block-start: max(var(--space-3), env(safe-area-inset-top, 0px));
  }

  .auth-card--long-form {
    --auth-art-min: clamp(6rem, 22dvh, 12rem);
  }

  .auth-card__brand-slot {
    position: absolute;
    inset: 0;
    z-index: -1;
    padding: 0;
  }

  .auth-card__brand-slot > .auth-card__brand {
    min-block-size: 0;
    block-size: 100%;
    border-radius: 0;
  }

  .auth-card__form-slot {
    @include ui-matte-surface(var(--color-surface-1));
    --ui-matte-opacity: 90%;
    position: relative;
    grid-row: 2;
    border-block-start: var(--ui-border);
    border-start-start-radius: var(--auth-sheet-radius);
    border-start-end-radius: var(--auth-sheet-radius);
  }

  .auth-card__form {
    --inset: var(--space-4);
    --step-gap: var(--space-2);
    --heading-gap: var(--space-2);
    --links-gap: var(--space-2);

    inline-size: min(100%, 24rem);
    block-size: auto;
    padding-block-start: var(--space-3);
    padding-block-end: max(var(--space-2), env(safe-area-inset-bottom, 0px));
    overflow: visible;
  }

  .auth-card__form::before,
  .auth-card__form::after {
    display: none;
  }

  .auth-card__intro h1 {
    font-size: var(--text-xl);
  }

  .auth-description,
  .verification-card {
    text-align: center;
  }

  .verification-card {
    display: block;

    strong {
      margin-inline-start: var(--space-1);
    }

    p {
      margin-block-start: var(--space-1);
    }
  }

  .legal-links {
    column-gap: var(--space-3);
  }

}

@media (max-width: 900px) and (max-height: 600px) {
  .auth-card {
    --auth-art-min: clamp(7rem, 29dvh, 13rem);
    --auth-sheet-radius: var(--radius-lg);
  }

  .auth-card--long-form {
    --auth-art-min: clamp(4rem, 18dvh, 8rem);
  }
}

@media (max-height: 700px) {
  .auth-card__form {
    --step-gap: var(--space-2);
    --heading-gap: var(--space-2);
    --links-gap: var(--space-2);
    padding-block-start: max(var(--space-3), env(safe-area-inset-top, 0px));
    padding-block-end: max(var(--space-2), env(safe-area-inset-bottom, 0px));
  }
}

@media (prefers-reduced-motion: no-preference) {
  .auth-form__fields,
  .oauth-actions {
    animation: auth-step var(--duration-normal) var(--ease-standard) both;
  }
}

@keyframes auth-step {
  from {
    opacity: 0;
    transform: translateY(var(--space-1));
  }
}
</style>
