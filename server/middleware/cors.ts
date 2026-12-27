import { getHeader, setHeader, setResponseStatus } from 'h3'

import { isSharedBoardApiPath, SHARED_EXPECTED_ACCOUNT_HEADER } from '../../shared/sharedAccountBinding'
import { allowedWebOrigins } from '../utils/webOriginPolicy'

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  const origin = getHeader(event, 'origin')
  const allowed = allowedWebOrigins(
    String(process.env.SECURITY_ALLOWED_ORIGINS || ''),
    String(process.env.NUXT_PUBLIC_WEB_APP_URL || ''),
    process.env.NODE_ENV === 'production',
  )
  if (!origin || !allowed.has(origin)) return

  setHeader(event, 'access-control-allow-origin', origin)
  setHeader(event, 'access-control-allow-credentials', 'true')
  setHeader(event, 'access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  if (/^\/api\/ai\/attachments\/[a-f0-9-]{36}$/i.test(event.path.split('?')[0] ?? '')) {
    setHeader(event, 'access-control-allow-headers', 'content-type,authorization,x-attachment-offset')
  } else if (isSharedBoardApiPath(event.path) || event.path.split('?')[0] === '/api/auth/account') {
    setHeader(event, 'access-control-allow-headers', 'content-type,authorization,' + SHARED_EXPECTED_ACCOUNT_HEADER)
  } else {
    setHeader(event, 'access-control-allow-headers', 'content-type,authorization')
  }
  setHeader(event, 'vary', 'origin')

  if (event.method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }
})
