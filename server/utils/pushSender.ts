import { createHash } from 'node:crypto'
import { WebPushError, sendNotification, setVapidDetails } from 'web-push'
import {
  removePushSubscription,
  listPushSubscriptions,
  markPushSent,
  markSubscriptionError,
} from './notificationsStorage'
import { pushPresentationFor } from './notificationPolicy'
import { createPinnedPushAgent, validPushKeys } from './pushEndpointPolicy'

export interface PushSendSummary {
  sent: number
  dropped: number
  failed: number
}

export interface PushSendOptions {
  notificationId?: string
  kind?: string
  title?: string
  body?: string
  action?: PushSendAction
  urgency?: 'very-low' | 'low' | 'normal' | 'high'
  sentAt?: number
}

export interface PushSendAction {
  kind: string
  id: string
}

const ACTION_KIND_PATTERN = /^[a-z0-9-]{1,32}$/
const ACTION_ID_MAX = 64

// Кнопки пуша несут только машиночитаемый идентификатор действия; тексты
// кнопок задаёт service worker, чтобы не пушить пользовательский контент.
function normalizePushAction(action: unknown): PushSendAction | null {
  if (!action || typeof action !== 'object') return null
  const candidate = action as { kind?: unknown; id?: unknown }
  const kind = typeof candidate.kind === 'string' ? candidate.kind.trim().toLowerCase() : ''
  const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
  if (!ACTION_KIND_PATTERN.test(kind) || !id || id.length > ACTION_ID_MAX) return null
  return { kind, id }
}

const PAYLOAD_MAX_BYTES = 4096
const UNREAD_MAX = 999_999
const TITLE_MAX = 160
const BODY_MAX = 400
const VALID_URGENCY = new Set(['very-low', 'low', 'normal', 'high'])

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

let cachedSignature = ''
let cachedReady = false

export function pushChannelEnabled(): boolean {
  const publicKey = String(process.env.NUXT_PUSH_VAPID_PUBLIC_KEY || '').trim()
  const privateKey = String(process.env.NUXT_PUSH_VAPID_PRIVATE_KEY || '').trim()
  const subject = String(process.env.NUXT_PUSH_VAPID_SUBJECT || '').trim()
  if (!publicKey || !privateKey || !subject) {
    cachedSignature = ''
    cachedReady = false
    return false
  }
  const signature = createHash('sha256')
    .update(`${subject}|${publicKey}|${privateKey}`)
    .digest('hex')
  if (signature === cachedSignature) return cachedReady
  try {
    setVapidDetails(subject, publicKey, privateKey)
    cachedReady = true
  } catch {
    cachedReady = false
  }
  cachedSignature = signature
  return cachedReady
}

export function pushVapidPublicKey(): string {
  return pushChannelEnabled() ? String(process.env.NUXT_PUSH_VAPID_PUBLIC_KEY || '').trim() : ''
}

function eventTime(value: unknown): number {
  const ms = Math.trunc(Number(value))
  return Number.isFinite(ms) && ms > 0 ? ms : Date.now()
}

function buildSignalPayload(unread: number, options: PushSendOptions = {}): string {
  const safe = Math.max(0, Math.min(Math.trunc(Number(unread) || 0), UNREAD_MAX))
  const presentation = pushPresentationFor(options.kind, options.title, options.body)
  const action = normalizePushAction(options.action)
  const title = presentation.title.slice(0, TITLE_MAX)
  const body = presentation.body.slice(0, BODY_MAX)
  const ts = eventTime(options.sentAt)
  const payload = JSON.stringify({
    type: 'notifications',
    unread: safe,
    tag: presentation.tag,
    ts,
    ...(title ? { title } : {}),
    ...(body ? { body } : {}),
    ...(action ? { action } : {}),
  })
  if (Buffer.byteLength(payload) > PAYLOAD_MAX_BYTES) {
    return JSON.stringify({ type: 'notifications', unread: safe, tag: presentation.tag, ts })
  }
  return payload
}

const maxParallel = envInt('PUSH_SEND_CONCURRENCY', 4)
const sendTimeoutMs = envInt('PUSH_SEND_TIMEOUT_MS', 8_000)
const ttlSeconds = envInt('PUSH_SEND_TTL_SECONDS', 3_600)

let active = 0
const waiters: Array<() => void> = []

async function acquire(): Promise<void> {
  if (active < maxParallel) {
    active += 1
    return
  }
  await new Promise<void>((resolve) => waiters.push(resolve))
}

function release(): void {
  const next = waiters.shift()
  if (next) {
    next()
    return
  }
  active -= 1
}

export async function sendPushSignal(
  userId: string,
  unread: number,
  options: PushSendOptions = {},
): Promise<PushSendSummary> {
  const summary: PushSendSummary = { sent: 0, dropped: 0, failed: 0 }
  const owner = String(userId ?? '').trim()
  if (!owner || !pushChannelEnabled()) return summary

  const subscriptions = await listPushSubscriptions(owner)
  if (!subscriptions.length) return summary

  const payload = buildSignalPayload(unread, options)
  const urgency = VALID_URGENCY.has(options.urgency ?? '')
    ? (options.urgency as NonNullable<PushSendOptions['urgency']>)
    : 'normal'
  let markedSent = false

  await Promise.all(subscriptions.map(async (subscription) => {
    await acquire()
    let agent: Awaited<ReturnType<typeof createPinnedPushAgent>> | undefined
    try {
      if (!validPushKeys(subscription.p256dh, subscription.auth)) throw Error('Invalid push keys')
      agent = await createPinnedPushAgent(subscription.endpoint)
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: ttlSeconds, urgency, timeout: sendTimeoutMs, agent },
      )
      summary.sent += 1
      if (!markedSent && options.notificationId) {
        markedSent = true
        await markPushSent(options.notificationId)
      }
    } catch (error) {
      const statusCode = error instanceof WebPushError ? error.statusCode : 0
      if (statusCode === 404 || statusCode === 410) {
        await removePushSubscription(owner, subscription.endpoint)
        summary.dropped += 1
      } else {
        await markSubscriptionError(owner, subscription.endpoint)
        summary.failed += 1
      }
    } finally {
      agent?.destroy()
      release()
    }
  }))

  return summary
}

export function resetPushSenderStateForTests(): void {
  cachedSignature = ''
  cachedReady = false
  active = 0
  waiters.length = 0
}
