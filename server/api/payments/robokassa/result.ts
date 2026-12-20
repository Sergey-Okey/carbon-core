import { createError, getMethod, getQuery, readBody, setHeader } from 'h3'
import { getClientIp } from '../../../utils/clientIp'
import { enforceRateLimit } from '../../../utils/rateLimit'
import {
  isHostedCheckoutAvailable,
  parseHostedRobokassaPayment,
  recordRobokassaPayment,
} from '../../../utils/subscriptionStorage'

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, 'robokassa-result', 120, 15 * 60 * 1000)
  if (!isHostedCheckoutAvailable()) {
    throw createError({ statusCode: 503, statusMessage: 'Payment integration is not configured' })
  }
  const method = getMethod(event)
  if (method !== 'GET' && method !== 'POST') {
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
  }
  const payment = parseHostedRobokassaPayment(
    getClientIp(event), getQuery(event), method === 'POST' ? await readBody(event) : undefined,
  )
  await recordRobokassaPayment(payment)
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return `OK${payment.invoiceId}`
})
