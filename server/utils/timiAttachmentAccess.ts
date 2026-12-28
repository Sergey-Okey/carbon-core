import { requireOptionalAccountBinding } from './accountMutationBinding'
import { createError, getRequestWebStream, setResponseHeader, type H3Event } from 'h3'
import { readOAuthSession } from './oauth'
import { requireActorSubscription } from './subscriptionEntitlement'
import { AttachmentError } from './timiAttachmentStore'

export async function attachmentActor(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sign in required' })
  await requireActorSubscription(session.id)
  return session.id
}

export function attachmentFailure(error: unknown): never {
  if (error instanceof AttachmentError) throw createError({ statusCode: error.statusCode, statusMessage: error.message })
  throw createError({ statusCode: 500, statusMessage: 'Attachment processing failed' })
}

const chunkReaders = new Set<string>()
export function reserveChunkReader(actor: string) {
  if (chunkReaders.size >= 4 || chunkReaders.has(actor)) throw createError({ statusCode: 429, statusMessage: 'Too many active chunks' })
  chunkReaders.add(actor)
  return () => { chunkReaders.delete(actor) }
}

export async function attachmentJson<T>(event: H3Event): Promise<T> {
  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) throw createError({ statusCode: 400, statusMessage: 'Missing JSON request' })
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let raw = ''
  let bytes = 0
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}) }, 30_000)
  timer.unref()
  try {
    for (;;) {
      const row = await reader.read()
      if (row.done) break
      bytes += row.value.byteLength
      if (bytes > 12_000) {
        await reader.cancel().catch(() => {})
        throw createError({ statusCode: 413, statusMessage: 'Attachment JSON too large' })
      }
      raw += decoder.decode(row.value, { stream: true })
    }
    if (timedOut) throw createError({ statusCode: 408, statusMessage: 'Attachment JSON timeout' })
    return JSON.parse(raw + decoder.decode()) as T
  } catch (error) {
    if ([408, 413].includes((error as { statusCode?: number }).statusCode ?? 0)) throw error
    throw createError({ statusCode: 400, statusMessage: 'Invalid attachment JSON' })
  } finally { clearTimeout(timer); reader.releaseLock() }
}