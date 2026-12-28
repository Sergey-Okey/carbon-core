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
    '/subscription',
    '/roadmap',
    '/admin',
    '/errordocs/401',
    '/errordocs/403',
    '/errordocs/404',
    '/errordocs/429',
    '/errordocs/500',
    '/errordocs/503',
  ].includes(to.path)

  const hasResetToken =
    to.path === '/auth' &&
    typeof to.query.resetToken === 'string' &&
    to.query.resetToken.trim().length > 0
  if (hasResetToken) return

  const isAuthRoute = to.path === '/auth' || to.path === '/register'
  try {
    const key = 'cof:subscription-return'
    if (isAuthRoute && to.query.intent === 'subscription') {
      sessionStorage.setItem(key, String(Date.now()))
    }
    const saved = Number(sessionStorage.getItem(key) || 0)
    if (isAuthenticated && (isAuthRoute || to.path === '/app') && saved > 0) {
      sessionStorage.removeItem(key)
      if (Date.now() - saved < 30 * 60 * 1000) {
        return navigateTo('/subscription', { replace: true })
      }
    }
  } catch {
    // Браузер может отключить sessionStorage; обычный вход всё равно работает.
  }

  if ((to.path === '/auth' || to.path === '/register') && isAuthenticated) {
    return navigateTo('/app', { replace: true })
  }

  if (isAuthenticated) return

  if (!isAuthenticated && !isDemo && !isPublicRoute) {
    return navigateTo('/auth', { replace: true })
  }
})
