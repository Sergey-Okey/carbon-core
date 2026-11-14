import {
  dropPushDeviceByToken,
  listPushDeviceTokens,
  markPushSent,
} from './notificationsStorage'
import { pushPresentationFor } from './notificationPolicy'

export interface ExpoPushSummary {
  sent: number
  dropped: number
  failed: number
}

export interface ExpoPushOptions {
  notificationId?: string
  kind?: string
  title?: string
  body?: string
  sentAt?: number
}

const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send'
const CHUNK_SIZE = 100
const TITLE_MAX = 160
const BODY_MAX = 400
const UNREAD_MAX = 999_999

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

const sendTimeoutMs = envInt('EXPO_PUSH_TIMEOUT_MS', 8_000)
const ttlSeconds = envInt('EXPO_PUSH_TTL_SECONDS', 3_600)

function eventTime(value: unknown): number {
  const ms = Math.trunc(Number(value))
  return Number.isFinite(ms) && ms > 0 ? ms : Date.now()
}

interface ExpoTicket {
  status?: string
  details?: { error?: string }
}

export async function sendExpoPushSignal(
  userId: string,
  unread: number,
  options: ExpoPushOptions = {},
): Promise<ExpoPushSummary> {
  const summary: ExpoPushSummary = { sent: 0, dropped: 0, failed: 0 }
  const owner = String(userId ?? '').trim()
  if (!owner) return summary

  let tokens: string[]
  try {
    tokens = await listPushDeviceTokens(owner)
  } catch {
    return summary
  }
  if (!tokens.length) return summary

  const presentation = pushPresentationFor(options.kind, options.title, options.body)
  const title = presentation.title.slice(0, TITLE_MAX)
  const body = presentation.body.slice(0, BODY_MAX)
  const safeUnread = Math.max(0, Math.min(Math.trunc(Number(unread) || 0), UNREAD_MAX))
  const data = {
    type: 'notifications',
    unread: safeUnread,
    tag: presentation.tag,
    ts: eventTime(options.sentAt),
  }

  const accessToken = String(process.env.EXPO_PUSH_ACCESS_TOKEN || '').trim()
  let markedSent = false

  for (let start = 0; start < tokens.length; start += CHUNK_SIZE) {
    const chunk = tokens.slice(start, start + CHUNK_SIZE)
    const messages = chunk.map((token) => ({
      to: token,
      title,
      body,
      sound: 'default',
      priority: 'high',
      ttl: ttlSeconds,
      data,
    }))

    let tickets: ExpoTicket[]
    try {
      const response = await fetch(EXPO_SEND_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(sendTimeoutMs),
      })
      if (!response.ok) {
        summary.failed += chunk.length
        continue
      }
      const payload = (await response.json()) as { data?: unknown }
      if (!Array.isArray(payload?.data) || !payload.data.length) {
        summary.failed += chunk.length
        continue
      }
      tickets = payload.data as ExpoTicket[]
    } catch {
      summary.failed += chunk.length
      continue
    }

    for (let index = 0; index < chunk.length; index += 1) {
      const ticket = tickets[index]
      if (ticket?.status === 'ok') {
        summary.sent += 1
        if (!markedSent && options.notificationId) {
          markedSent = true
          await markPushSent(options.notificationId).catch(() => false)
        }
        continue
      }
      if (ticket?.details?.error === 'DeviceNotRegistered') {
        await dropPushDeviceByToken(chunk[index]).catch(() => false)
        summary.dropped += 1
        continue
      }
      summary.failed += 1
    }
  }

  return summary
}