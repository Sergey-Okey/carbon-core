import { getRequestURL, setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
import { readSecurityFacts } from '../../utils/adminSecurity'

function resolveOrigin(event: Parameters<typeof getRequestURL>[0]): string {
  const configured = String(useRuntimeConfig().public.webAppUrl || '').trim().replace(/\/$/, '')
  if (configured) return configured
  return getRequestURL(event).origin
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const facts = await readSecurityFacts(resolveOrigin(event))
  return facts
})