import { readAccessMode } from '~/utils/accessStorage'
import { LEGACY_APP_QUERY_KEYS } from '~/utils/appRoute'

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback

  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export default defineNuxtRouteMiddleware(async (to) => {
  if (!import.meta.client) return

  if (
    to.path === '/' &&
    LEGACY_APP_QUERY_KEYS.some((key) => to.query[key] !== undefined)
  ) {
    return navigateTo({ path: '/app', query: to.query, hash: to.hash }, { replace: true })
  }

  const authStore = useAuthStore()
  const accessMode = readAccessMode()
  const shouldRefreshAfterOAuth = to.query.oauth === 'success'
  await authStore.init({ force: shouldRefreshAfterOAuth })

  const onboardingState = safeParse<{ hasSeenOnboarding: boolean } | null>(
    localStorage.getItem('carbon-onboarding'),
    null
  )
  const users = safeParse<unknown[]>(localStorage.getItem('carbon-users'), [])
  const isAuthenticated = Boolean(
    authStore.isAuthenticated && authStore.currentUser
  )
  const hasSeenOnboarding = Boolean(onboardingState?.hasSeenOnboarding)
  const hasUsers = users.length > 0
  const isDemo = accessMode === 'demo'
  const isPublicRoute = [
    '/',
    '/auth',
    '/register',
    '/onboarding',
    '/privacy',
    '/terms',
    '/support',
    '/roadmap',
    '/admin',
    '/errordocs/404',
    '/errordocs/500',
  ].includes(to.path)

  // Ссылка из письма о восстановлении пароля важнее любых редиректов.
  const hasResetToken =
    to.path === '/auth' &&
    typeof to.query.resetToken === 'string' &&
    to.query.resetToken.trim().length > 0
  if (hasResetToken) return

  if ((to.path === '/auth' || to.path === '/register') && isAuthenticated) {
    return navigateTo('/app', { replace: true })
  }

  if (isAuthenticated) return

  if (!hasSeenOnboarding && !hasUsers && !isPublicRoute) {
    return navigateTo('/', { replace: true })
  }

  if (!isAuthenticated && !isDemo && !isPublicRoute) {
    return navigateTo('/auth', { replace: true })
  }
})
