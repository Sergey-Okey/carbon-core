import { randomUUID } from 'node:crypto'
import { createError, defineEventHandler, readBody } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readAiConfig } from '../../utils/aiConfig'
import { normalizeReply, looksLikeSecret } from '../../utils/aiProtocol'
import { AiProviderError, requestChatCompletion, type ChatMessage } from '../../utils/aiProvider'
import { buildSearchBlock, readPages, searchWeb } from '../../utils/aiSearch'
import {
  appendExchange,
  chatOwnedBy,
  ensureAiSchema,
  loadMemoryFacts,
  saveMemoryFacts,
} from '../../utils/aiMemory'
import {
  TIMI_SYSTEM_PROMPT,
  buildMemoryBlock,
  buildWorkspaceBlock,
  type WorkspaceSnapshot,
} from '../../utils/aiPrompt'

/**
 * POST /api/ai/act — единственная дверь к мозгу агента.
 *
 * Клиент присылает текст, снимок рабочего пространства, недавнюю переписку и
 * локальную память. Сервер собирает промпт, зовёт модель, нормализует ответ по
 * протоколу и (для аккаунта с базой) сохраняет обмен и новые факты памяти.
 * Действия не выполняются здесь: их применяет клиент к своему workspace.
 */

interface ActBody {
  chatId?: unknown
  text?: unknown
  snapshot?: unknown
  history?: unknown
  localMemory?: unknown
}

const MAX_TEXT = 2000
const MAX_SNAPSHOT_CHARS = 60_000
const MAX_HISTORY = 20
const MAX_HISTORY_TEXT = 4000
const MAX_LOCAL_MEMORY = 20

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function parseHistory(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return []
  const out: ChatMessage[] = []
  for (const item of value.slice(-MAX_HISTORY)) {
    if (!item || typeof item !== 'object') continue
    const row = item as { role?: unknown; text?: unknown }
    const role = row.role === 'assistant' ? 'assistant' : row.role === 'user' ? 'user' : null
    const content = text(row.text, MAX_HISTORY_TEXT)
    if (!role || !content) continue
    out.push({ role, content })
  }
  return out
}

function parseLocalMemory(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const fact = text(item, 240)
    if (!fact || looksLikeSecret(fact) || out.includes(fact)) continue
    out.push(fact)
    if (out.length >= MAX_LOCAL_MEMORY) break
  }
  return out
}

function parseSnapshot(value: unknown): { snapshot: WorkspaceSnapshot | null; size: number } {
  if (!value || typeof value !== 'object') return { snapshot: null, size: 0 }
  const raw = JSON.stringify(value)
  if (raw.length > MAX_SNAPSHOT_CHARS) {
    throw createError({ statusCode: 413, statusMessage: 'Рабочее пространство слишком большое.' })
  }
  return { snapshot: value as WorkspaceSnapshot, size: raw.length }
}

function chatIdOf(value: unknown): string {
  const id = text(value, 64)
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id) ? id : randomUUID()
}

/** Порог из env: не число или не положительное — берём безопасный дефолт. */
function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

export default defineEventHandler(async (event) => {
  // Дорогая операция (LLM). Гость без аккаунта получает жёсткую квоту, чтобы
  // демо не жгло платную модель: 5 запросов за 15 минут на IP. Пороги — env,
  // как у остальных лимитов проекта.
  const session = readOAuthSession(event)
  const guestLimit = envInt('AI_RATE_LIMIT_GUEST', 5)
  const userLimit = envInt('AI_RATE_LIMIT_USER', 20)
  enforceRateLimit(event, 'ai-act', session ? userLimit : guestLimit, 15 * 60 * 1000)

  const config = readAiConfig()
  if (!config) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Агент не настроен: нет ключа модели.',
    })
  }

  const body = (await readBody(event)) as ActBody | null
  const userText = text(body?.text, MAX_TEXT)
  if (!userText) {
    throw createError({ statusCode: 400, statusMessage: 'Пустой запрос.' })
  }

  const { snapshot } = parseSnapshot(body?.snapshot)
  const history = parseHistory(body?.history)
  const localMemory = parseLocalMemory(body?.localMemory)

  // Планы на годы требуют более сильной модели: если она задана отдельно,
  // переключаемся только на запросы про план/цель.
  const planRequest = /(план|планир|стратег|дорожн|roadmap|как достич|как добить|цел[ьи])/i.test(
    userText,
  )
  const planModel = (process.env.AI_MODEL_PLAN || '').trim()
  const activeConfig = planRequest && planModel ? { ...config, model: planModel } : config

  const persistent = Boolean(session) && isDatabaseConfigured()
  let savedMemory: string[] = []
  let serverChatId: string | null = null

  if (persistent) {
    try {
      await ensureAiSchema()
      savedMemory = await loadMemoryFacts(session!.id)
      // Клиентский chatId принимаем только если он принадлежит этому
      // пользователю; иначе выдаём серверный UUID — чужие чаты не трогаем.
      const candidate = chatIdOf(body?.chatId)
      serverChatId = (await chatOwnedBy(session!.id, candidate)) ? candidate : randomUUID()
    } catch {
      // База настроена, но недоступна: отвечаем без истории и памяти.
    }
  }
  const memory = [...new Set([...savedMemory, ...localMemory])].slice(0, MAX_LOCAL_MEMORY)

  const messages: ChatMessage[] = [
    { role: 'system', content: TIMI_SYSTEM_PROMPT },
    { role: 'system', content: buildWorkspaceBlock(snapshot) },
    { role: 'system', content: buildMemoryBlock(memory) },
    ...history,
    { role: 'user', content: userText },
  ]

  let raw: string
  try {
    raw = await requestChatCompletion(activeConfig, messages, planRequest ? 4000 : 1600)
  } catch (error) {
    // AiProviderError — обычный Error: h3 не превратит его в HTTP-статус сам.
    const statusCode =
      error instanceof AiProviderError ? error.statusCode : 502
    throw createError({
      statusCode,
      statusMessage:
        error instanceof Error && error.message
          ? error.message
          : 'Модель не ответила.',
    })
  }

  let reply = normalizeReply(raw)
  if (!reply) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Ответ не сложился. Повтори попытку.',
    })
  }

  // Агент попросил свежие данные — ищем один раз и отдаём результаты модели.
  // Второй поиск за запрос не выполняется: это защита от циклов и расходов.
  let searched: string | null = null
  if (reply.search) {
    const query = reply.search
    try {
      const results = await searchWeb(query)
      if (results.length) {
        const pages = await readPages(results)
        const secondRaw = await requestChatCompletion(activeConfig, [
          ...messages,
          { role: 'assistant', content: raw },
          { role: 'system', content: buildSearchBlock(query, results, pages) },
        ])
        const second = normalizeReply(secondRaw)
        if (second) {
          // Второй проход иногда отвечает текстом без действий — тогда
          // сохраняем план из первого ответа, а не теряем его.
          reply = {
            ...second,
            actions: second.actions.length ? second.actions : reply.actions,
            question: second.question || reply.question,
            options: second.options.length ? second.options : reply.options,
            search: null,
          }
        }
        searched = query
      }
    } catch {
      // Поиск — вспомогательный: без него отвечаем тем, что уже есть.
    }
  }

  // План из одного ответа редко дотягивает до полусотни шагов: если модель уже
  // дала десяток, просим продолжение и склеиваем без повторов.
  if (planRequest && reply.actions.length >= 12 && reply.actions.length < 60) {
    try {
      const existing = reply.actions
        .map((action) => String(action.payload.title || ''))
        .filter(Boolean)
        .slice(0, 60)
        .join('; ')
      const extraRaw = await requestChatCompletion(activeConfig, [
        ...messages,
        { role: 'assistant', content: raw },
        {
          role: 'system',
          content: `Продолжи этот план. Уже добавлено: ${existing}. Добавь ещё 30 новых шагов (этапы и задачи), не повторяя эти названия. Верни тот же JSON: message — "Продолжаю план.", question — null, actions — только новые шаги.`,
        },
      ])
      const extra = normalizeReply(extraRaw)
      if (extra?.actions.length) {
        const seen = new Set(
          reply.actions.map(
            (action) => `${action.kind}:${String(action.payload.title || '').toLowerCase()}`,
          ),
        )
        const fresh = extra.actions.filter(
          (action) => !seen.has(`${action.kind}:${String(action.payload.title || '').toLowerCase()}`),
        )
        reply = { ...reply, actions: [...reply.actions, ...fresh].slice(0, 60) }
      }
    } catch {
      // Добор не критичен: отдаём тот план, что есть.
    }
  }

  const chatId = serverChatId ?? chatIdOf(body?.chatId)

  if (persistent && serverChatId) {
    try {
      await appendExchange(session!.id, serverChatId, userText, reply.message, reply.widget ?? undefined)
      if (reply.memory.length) await saveMemoryFacts(session!.id, reply.memory)
    } catch {
      // База может быть недоступна: ответ человеку важнее записи истории.
    }
  }

  return {
    chatId,
    reply,
    persisted: persistent && Boolean(serverChatId),
    searched,
    memory: [...new Set([...memory, ...reply.memory])].slice(0, MAX_LOCAL_MEMORY),
  }
})
