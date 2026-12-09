import { readAccessMode } from '~/utils/accessStorage'
import { LEGACY_APP_QUERY_KEYS } from '~/utils/appRoute'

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

  const isAuthenticated = Boolean(
    authStore.isAuthenticated && authStore.currentUser
  )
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

  if (!isAuthenticated && !isDemo && !isPublicRoute) {
    return navigateTo('/auth', { replace: true })
  }
})
