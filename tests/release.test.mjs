import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const root = new URL('../', import.meta.url)

async function findMergeConflictMarkers(directory = root) {
  const ignored = new Set(['.git', '.nuxt', '.output', 'node_modules'])
  const markers = ['<'.repeat(7), '='.repeat(7), '>'.repeat(7)]
  const matches = []

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue
    const url = new URL(entry.name, directory)
    if (entry.isDirectory()) {
      matches.push(...await findMergeConflictMarkers(new URL(`${url.href}/`)))
      continue
    }
    if (!entry.isFile()) continue

    const content = await readFile(url, 'utf8').catch(() => '')
    if (content.split(/\r?\n/).some((line) => markers.some((marker) => line.startsWith(marker)))) {
      matches.push(url.pathname)
    }
  }

  return matches
}

test('repository has no unresolved merge conflicts', async () => {
  assert.deepEqual(await findMergeConflictMarkers(), [])
})

test('public trust pages remain accessible without authentication', async () => {
  const middleware = await read('middleware/entry.global.ts')
  for (const route of ['/privacy', '/terms', '/support']) assert.match(middleware, new RegExp(route))
  const privacy = await read('pages/privacy.vue')
  const terms = await read('pages/terms.vue')
  assert.match(privacy, /Cookies и внешние сервисы/)
  assert.match(privacy, /Срок обработки и хранения/)
  assert.match(terms, /Аккаунт и безопасность/)
})

test('registration requires explicit legal consent', async () => {
  const authPanel = await read('components/auth/AuthPanel.vue')
  const registerApi = await read('server/api/auth/register.post.ts')
  const oauthRoute = await read('server/api/auth/[provider].get.ts')
  const authStorage = await read('server/utils/authStorage.ts')
  const privacy = await read('pages/privacy.vue')
  assert.match(authPanel, /form\.acceptedTerms/)
  assert.match(authPanel, /AppCheckbox/)
  assert.match(registerApi, /acceptedTerms === true/)
  assert.match(oauthRoute, /acceptedTerms === 'true'/)
  assert.match(authStorage, /Terms consent is required/)
  assert.match(privacy, /Отзыв согласия/)
  assert.match(privacy, /Удаление данных/)
  assert.match(
    authPanel,
    /register\(\s*form\.email,\s*form\.password,\s*form\.name,\s*'cloud'/
  )
  assert.doesNotMatch(authPanel, /class="auth-mode"/)
  assert.doesNotMatch(authPanel, /class="auth-topbar"/)
  assert.match(await read('pages/index.vue'), /Попробовать демо/)
  assert.doesNotMatch(authPanel, /Уже оплатил/)
  assert.match(authPanel, /overflow-wrap: break-word/)
  assert.match(authPanel, /word-break: normal/)
  const consent = authPanel.match(/<AppCheckbox\b[^>]*v-model="form\.acceptedTerms"[\s\S]*?<\/AppCheckbox>/)?.[0]
  assert.ok(consent, 'registration checkbox is explicitly bound to consent')
  assert.match(consent, /Условия использования и Политику конфиденциальности/)
  assert.doesNotMatch(consent, /<NuxtLink/)
  const links = authPanel.match(/class="consent-block"[\s\S]*?<\/AppCheckbox>([\s\S]*?)<\/div>/)?.[1]
  assert.match(links, /to="\/terms" target="_blank" rel="noopener noreferrer"/)
  assert.match(links, /to="\/privacy" target="_blank" rel="noopener noreferrer"/)
})

test('OAuth can only present terms acceptance on an explicit registration', async () => {
  const { oauthTermsQuery, TERMS_VERSION } = await import('../shared/legal.ts')
  assert.equal(oauthTermsQuery(false, false), '')
  assert.equal(oauthTermsQuery(false, true), '')
  assert.equal(oauthTermsQuery(true, false), '')
  assert.deepEqual(Object.fromEntries(new URLSearchParams(oauthTermsQuery(true, true))), {
    acceptedTerms: 'true',
    termsVersion: TERMS_VERSION,
  })
  const panel = await read('components/auth/AuthPanel.vue')
  assert.match(panel, /oauthTermsQuery\(isRegister\.value, form\.acceptedTerms\)/)
  assert.match(await read('stores/auth.store.ts'), /termsVersion: TERMS_VERSION/)
  assert.match(await read('server/api/auth/register.post.ts'), /termsVersion === TERMS_VERSION/)
  assert.match(await read('server/api/auth/[provider].get.ts'), /termsVersion === TERMS_VERSION/)
  assert.match(await read('server/utils/oauth.ts'), /termsVersion === TERMS_VERSION/)
  const storage = (await read('server/utils/authStorage.ts')).split('function upsertOAuthAccount')[1]
  assert.match(storage, /if \(!sql\) \{\s*requireCurrentTerms\(termsVersion\)/)
  assert.match(storage, /if \(byEmail\.length\)[\s\S]*?created: false[\s\S]*?requireCurrentTerms\(termsVersion\)[\s\S]*?INSERT INTO cof_users/)
})

test('registration does not require a phone number', async () => {
  const authPanel = await read('components/auth/AuthPanel.vue')
  const registerApi = await read('server/api/auth/register.post.ts')

  assert.doesNotMatch(authPanel, /auth-phone|form\.phone|fieldErrors\.phone/)
  assert.match(registerApi, /const invalidPhone = phone \? validatePhone\(phone\) : ''/)
  assert.match(registerApi, /invalidPhone/)
})

test('auth forms use rate limits and reset mail supports STARTTLS', async () => {
  const registerApi = await read('server/api/auth/register.post.ts')
  const loginApi = await read('server/api/auth/login.post.ts')
  const resetApi = await read('server/api/auth/password-reset/request.post.ts')
  const smtp = await read('server/utils/smtp.ts')

  assert.match(registerApi, /enforceRateLimit/)
  assert.match(loginApi, /enforceRateLimit/)
  assert.match(resetApi, /enforceRateLimit/)
  assert.doesNotMatch(registerApi, /verifyCaptcha/)
  assert.doesNotMatch(loginApi, /verifyCaptcha/)
  assert.doesNotMatch(resetApi, /verifyCaptcha/)
  assert.match(smtp, /process\.env\.SMTP_HOST/)
  assert.match(smtp, /process\.env\.SMTP_PASSWORD/)
  assert.match(smtp, /STARTTLS/)
  assert.match(smtp, /net\.connect/)
})

test('password reset can create a password for oauth accounts', async () => {
  const authStorage = await read('server/utils/authStorage.ts')
  const createResetBlock = authStorage.match(/export async function createPasswordResetToken[\s\S]*?export async function resetAccountPassword/)?.[0] || ''
  const resetBlock = authStorage.match(/export async function resetAccountPassword[\s\S]*?export async function upsertOAuthAccount/)?.[0] || ''

  assert.doesNotMatch(createResetBlock, /provider\)\s*!==\s*'local'/)
  assert.match(resetBlock, /SET password_hash/)
  assert.doesNotMatch(resetBlock, /provider\s*=\s*'local'/)
})

test('email registration requires a mailed verification code before session', async () => {
  const registerApi = await read('server/api/auth/register.post.ts')
  const verifyApi = await read('server/api/auth/email-verification/verify.post.ts')
  const resendApi = await read('server/api/auth/email-verification/resend.post.ts')
  const authStorage = await read('server/utils/authStorage.ts')
  const authStore = await read('stores/auth.store.ts')
  const authPanel = await read('components/auth/AuthPanel.vue')

  assert.match(registerApi, /createPendingRegistration/)
  assert.match(registerApi, /requiresVerification/)
  assert.doesNotMatch(registerApi, /setOAuthSession/)
  assert.match(verifyApi, /verifyEmailCode/)
  assert.match(verifyApi, /setOAuthSession/)
  assert.match(resendApi, /sendMail/)
  assert.match(authStorage, /email_verified_at/)
  assert.match(authStorage, /cof_pending_registrations/)
  assert.match(authStorage, /INSERT INTO cof_users/)
  assert.match(authStorage, /Verification code is invalid/)
  assert.match(authStore, /verifyEmail/)
  assert.match(authPanel, /pendingVerification/)
})

test('Robokassa signatures cover Shp fields and payment replay keeps its email', async () => {
  const subscriptionStorage = await read('server/utils/subscriptionStorage.ts')
  const signatureBlock = subscriptionStorage.match(/export function verifyRobokassaSignature[\s\S]*$/)?.[0] || ''
  const conflictBlock = subscriptionStorage.match(/ON CONFLICT \(invoice_id\)[\s\S]*?updated_at = NOW\(\)/)?.[0] || ''

  assert.match(signatureBlock, /startsWith\('shp_'\)/)
  assert.match(signatureBlock, /timingSafeEqual/)
  assert.doesNotMatch(conflictBlock, /email\s*=\s*EXCLUDED\.email/)
})

test('onboarding stays a standalone landing with GSAP motion and reduced-motion support', async () => {
  const onboarding = await read('pages/index.vue')
  const nuxtConfig = await read('nuxt.config.ts')
  assert.match(onboarding, /definePageMeta\(\{\s*layout:\s*false,?\s*\}\)/)
  assert.match(onboarding, /onboardingStore\.markAsSeen\(\)/)
  assert.match(onboarding, /navigateTo\([^)]*'\/auth'/)
  assert.match(onboarding, /accessStore\.startDemo\(\)/)
  assert.doesNotMatch(onboarding, /id="scene-[a-z-]+"/)
  assert.match(onboarding, /prefers-reduced-motion: reduce/)
  assert.match(onboarding, /useGSAP\(\)/)
  assert.match(onboarding, /destroyLenis\(LENIS_ID\)/)
  assert.match(onboarding, /board-preview-1440\.jpg/)
  assert.match(nuxtConfig, /'@vueuse\/motion'/)
})

test('PWA manifest has standalone display and launch icons', async () => {
  const manifest = JSON.parse(await read('public/site.webmanifest'))
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.length >= 2)
})

test('tags remain shared between tasks and habits', async () => {
  const tagsStore = await read('stores/tags.store.ts')
  const taskForm = await read('components/task/TaskForm.vue')

  assert.match(tagsStore, /function normalizeTags\(tasks: Task\[\] = \[\]\)/)
  assert.match(tagsStore, /scope: undefined/)
  assert.match(tagsStore, /function mergeTags/)
  assert.match(tagsStore, /function updateTag/)
  assert.match(tagsStore, /task\.tagIds = task\.tagIds/)
  assert.doesNotMatch(taskForm, /getTagsByScope\(currentScope/)
})

test('strict typecheck inherits Nuxt module resolution', async () => {
  const tsconfig = JSON.parse((await read('tsconfig.json')).replace(/^\uFEFF/, ''))
  assert.equal(tsconfig.extends, './.nuxt/tsconfig.json')
  assert.equal(tsconfig.compilerOptions.moduleResolution, undefined)
})

test('theme settings keep light, dark and system without a time schedule', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')

  const appearance = settings.match(/<article\b[^>]*\bid="settings-appearance"[^>]*>[\s\S]*?<\/article>/)?.[0]
  assert.ok(appearance)
  assert.match(appearance, /<AppChoiceCards\b[^>]*:options="themeOptions"/)
  const modes = settings.match(/const themeOptions\s*=\s*\[([\s\S]*?)\]/)?.[1]
  assert.ok(modes)
  assert.deepEqual([...modes.matchAll(/value:\s*['"](\w+)['"]/g)].map(match => match[1]).sort(), ['dark', 'light', 'system'])
  assert.doesNotMatch(appearance, /Тема по времени/)
  assert.doesNotMatch(appearance, /<AppTimePicker/)
  assert.doesNotMatch(appearance, /type="time"/)
})

test('ui primitives live in the design-system folder structure', async () => {
  const expected = [
    'components/ui/primitives/AppButton.vue',
    'components/ui/primitives/AppInput.vue',
    'components/ui/forms/AppFormField.vue',
    'components/ui/overlays/AppModal.vue',
    'components/ui/feedback/EmptyState.vue',
    'components/ui/navigation/AppSegmentedControl.vue',
  ]

  for (const path of expected) {
    await assert.doesNotReject(() => read(path))
  }

  await assert.rejects(() => read('components/ui/AppButton.vue'))
})

test('demo mode persists locally with a three hour TTL', async () => {
  const accessStorage = await read('utils/accessStorage.ts')
  const accessStore = await read('stores/access.store.ts')

  assert.match(accessStorage, /DEMO_TTL_MS = 3 \* 60 \* 60 \* 1000/)
  assert.match(accessStorage, /DEMO_STORAGE_KEY/)
  assert.match(accessStorage, /carbon-demo-storage/)
  assert.match(accessStore, /expiresAt/)
  assert.match(accessStore, /DEMO_TTL_MS/)
})

test('app keeps launch animation', async () => {
  const app = await read('app.vue')
  const launch = await read('components/base/AppLaunchScreen.vue')

  assert.match(app, /<AppLaunchScreen :ready="launchReady"[^>]*@retry="retryStartup" \/>/)
  assert.match(launch, /DotSphereLoader/)
  assert.match(launch, /mode="boot"/)
})

test('onboarding marks itself seen and every guest redirect lands on auth', async () => {
  const onboarding = await read('pages/index.vue')
  const middleware = await read('middleware/entry.global.ts')

  assert.match(onboarding, /onboardingStore\.markAsSeen\(\)/)
  assert.match(onboarding, /navigateTo\([^)]*'\/auth'/)
  assert.match(middleware, /navigateTo\('\/auth', \{ replace: true \}\)/)
  assert.match(middleware, /navigateTo\('\/auth', \{ replace: true \}\)/)
  assert.doesNotMatch(middleware, /navigateTo\([^)]*'\/register'/)
})

test('production secrets stay out of the git tree', async () => {
  const { existsSync } = await import('node:fs')
  const gitignore = await read('.gitignore')
  const example = await read('deploy/.env.production.example')
  assert.equal(existsSync(new URL('../deploy/.env.production', import.meta.url)), false)
  assert.match(gitignore, /\.env\.production/)
  assert.match(example, /replace-with-at-least-32-random-characters/)
  assert.match(example, /replace-me@127\.0\.0\.1/)
  assert.doesNotMatch(example, /postgresql:\/\/cof:[^r]/)
})
