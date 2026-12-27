import { createError, getRequestURL, type H3Event } from 'h3'

/** Authentication/email links must not inherit a production request's Host. */
export function authLinkOrigin(event: H3Event) {
  const configured = String(useRuntimeConfig().public.webAppUrl || '').trim()
  const production = process.env.NODE_ENV === 'production'
  if (configured) {
    try {
      const url = new URL(configured)
      if ((url.protocol === 'https:' || (!production && url.protocol === 'http:')) &&
        !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) {
        return url.origin
      }
    } catch { /* Invalid configuration fails closed. */ }
  } else if (!production) {
    const request = getRequestURL(event)
    if (['localhost', '127.0.0.1', '[::1]'].includes(request.hostname)) return request.origin
  }
  throw createError({ statusCode: 503, statusMessage: 'Public authentication origin is not configured' })
}
