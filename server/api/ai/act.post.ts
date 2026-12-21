import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { randomUUID } from 'node:crypto'
import { timiAssistantText } from '../../../shared/timiHistory'
import { createError, defineEventHandler, type H3Event, readBody } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { ensureAllSchemas } from '../../utils/ensureSchema'
import { disableTimiCheckIn, readTimiCheckIn, saveTimiCheckIn } from '../../utils/notificationsStorage'
import { checkInLabel, guideTimeZone, parseGuideCheckIn } from '../../utils/timiGuideCheckIn'
import { selectContextWidget, shouldRenderSummaryWidget } from '../../utils/timiContextWidget'
import { issueTimiSpeech } from '../../utils/timiSpeech'
import { readTimiAiConfig, readPlanModelOverride } from '../../utils/aiConfig'
import { parseSupportFeedback, supportApproaches, type SupportApproach } from '../../utils/timiSupportFeedback'
import { normalizeReply } from '../../utils/aiProtocol'
import { needsTimiAnswerExpansion } from '../../utils/timiResponseQuality'
import { AiProviderError, requestChatCompletion, type ChatMessage } from '../../utils/aiProvider'
import { buildSearchBlock, readPages, searchWeb } from '../../utils/aiSearch'
import {
  appendExchange,
  chatOwnedBy,
  ensureAiSchema,
  loadGuideProfile,
  listChats,
  loadSupportApproach,
  saveSupportApproach,
  saveGuideField,
  forgetGuideField,
} from '../../utils/aiMemory'
import {
  TIMI_SYSTEM_PROMPT,
  buildMemoryBlock,
  buildWorkspaceBlock,
  type AiPromptWorkspaceSnapshot,
} from '../../utils/aiPrompt'
import { allowedGuideActions, discoverGuideFacts, guideCommandReply, guideFacts, guideNextStep, guideReply, maySearchGuideWeb, parseGuideCommand, type GuideField, type GuideProfile } from '../../utils/timiGuide'


interface ActBody {
  chatId?: unknown
  text?: unknown
  inputMode?: unknown
  snapshot?: unknown
  history?: unknown
}

const MAX_TEXT = 2000
const MAX_SNAPSHOT_CHARS = 60_000
const MAX_HISTORY = 20
// Allow room for the previous question and up to five numbered choices.
const MAX_HISTORY_TEXT = 4700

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
    const content = text(row.text, role === 'assistant' ? MAX_HISTORY_TEXT : MAX_TEXT)
    if (!role || !content) continue
    if (role === 'user' && (parseGuideCommand(content) || parseSupportFeedback(content))) continue
    if (role === 'assistant' && /^(?:Запомнил:|Помню:|Больше не использую в памяти:|Стиль поддержки:|Сбросил стиль поддержки)/u.test(content)) continue
    out.push({ role, content })
  }
  return out
}

function parseSnapshot(value: unknown): {
  snapshot: AiPromptWorkspaceSnapshot | null
  size: number
} {
  if (!value || typeof value !== 'object') return { snapshot: null, size: 0 }
  const raw = JSON.stringify(value)
  if (raw.length > MAX_SNAPSHOT_CHARS) {
    throw createError({ statusCode: 413, statusMessage: 'Рабочее пространство слишком большое.' })
  }
  return { snapshot: value as AiPromptWorkspaceSnapshot, size: raw.length }
}

function chatIdOf(value: unknown): string {
  const id = text(value, 64)
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id) ? id : randomUUID()
}

function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

export async function runTimiAct(event: H3Event, regenerate = false) {
  const session = readOAuthSession(event)
  if (regenerate && !session) throw createError({ statusCode: 401, statusMessage: 'Войдите в аккаунт.' })
  const guestLimit = envInt('AI_RATE_LIMIT_GUEST', 5)
  const userLimit = envInt('AI_RATE_LIMIT_USER', 20)
  enforceRateLimit(event, 'ai-act', session ? userLimit : guestLimit, 15 * 60 * 1000)
  if (session) await requireActorSubscription(session.id)

  const body = (await readBody(event)) as ActBody | null
  const userText = text(body?.text, MAX_TEXT)
  if (!userText) {
    throw createError({ statusCode: 400, statusMessage: 'Пустой запрос.' })
  }

  const voiceInput = body?.inputMode === 'voice'
  if (voiceInput && !session?.id) throw createError({ statusCode: 401, statusMessage: 'Войди, чтобы поговорить с Тими.' })
  const profileAvailable = Boolean(session?.id) && isDatabaseConfigured()
  const guideCommand = !regenerate ? parseGuideCommand(userText) : null
  const local = (reply: ReturnType<typeof guideReply>, profile: GuideProfile = {}) => ({
    chatId: chatIdOf(body?.chatId), reply, persisted: false, searched: null, memory: guideFacts(profile),
    ...(voiceInput && session ? { speech: issueTimiSpeech(session.id, reply.message, reply.question) } : {}),
  })
  const feedback = !regenerate ? parseSupportFeedback(userText) : null
  if (voiceInput && (feedback?.kind === 'save' || feedback?.kind === 'forget' || guideCommand?.kind === 'save' || guideCommand?.kind === 'forget')) {
    return local(guideReply('Чтобы сохранить или удалить настройку, отправь команду текстом.'))
  }
  if (feedback) {
    if (feedback.kind === 'help') return local(guideReply('Попробуй: «Мне помогает один шаг», «Мне помогают вопросы», «Мне помогают два варианта» или «Стиль поддержки: коротко и по делу».'))
    if (!session?.id || !profileAvailable) return local(guideReply('Стиль поддержки сохраняется в аккаунте. Сейчас я ничего не изменил.'))
    try {
      await ensureAiSchema()
      if (feedback.kind === 'forget') {
        await saveSupportApproach(session.id, null)
        return local(guideReply('Сбросил стиль поддержки. Дальше буду выбирать его по ситуации.'))
      }
      if (feedback.kind === 'save') await saveSupportApproach(session.id, feedback.approach)
      const style = await loadSupportApproach(session.id)
      return local(guideReply('Стиль поддержки: ' + (style ? supportApproaches[style] : 'отдельное предпочтение не задано.') + ' Изменить его можно новой подсказкой, убрать командой «Забудь мой стиль поддержки».'))
    } catch {
      return local(guideReply('Не удалось подтвердить, какой стиль поддержки сохранён. Попробуй ещё раз позже.'))
    }
  }
  const checkIn = !regenerate ? parseGuideCheckIn(userText) : null
  if (voiceInput && (checkIn?.kind === 'enable' || checkIn?.kind === 'disable')) {
    return local(guideReply('Чтобы изменить расписание напоминаний, отправь команду текстом.'))
  }
  if (checkIn) {
    if (checkIn.kind === 'help') return local(guideReply('Скажи «Поддерживай меня по будням в 09:00» или «Проверяй прогресс по понедельникам в 19:00». Время можно поменять той же командой. «Покажи ритм проверки» покажет настройку, а «Отключи напоминания Тими» её выключит.'))
    if (!session?.id) return local(guideReply('Чтобы включить проверку прогресса, войди в аккаунт.'))
    requireCloudRuntime()
    if (!profileAvailable) throw createError({ statusCode: 503, statusMessage: 'Проверки прогресса пока недоступны.' })
    await ensureAllSchemas()
    if (checkIn.kind === 'disable') {
      await disableTimiCheckIn(session.id)
      return local(guideReply('Отключил регулярные проверки прогресса.'))
    }
    if (checkIn.kind === 'show') {
      const rule = await readTimiCheckIn(session.id)
      return local(guideReply(rule
        ? 'Проверяю ' + checkInLabel(rule.weekday_mask) + ' в ' + rule.at_time + ' (' + rule.timezone + '). Для отмены: «Отключи проверки прогресса».'
        : 'Регулярные проверки прогресса выключены.'))
    }
    const snapshot = parseSnapshot(body?.snapshot).snapshot
    const timezone = guideTimeZone(snapshot?.timezone ?? snapshot?.settings?.timezone)
    if (!timezone) return local(guideReply('Не вижу часовой пояс. Проверь настройки времени и повтори команду.'))
    await saveTimiCheckIn(session.id, { atTime: checkIn.atTime, weekdayMask: checkIn.weekdayMask, timezone })
    return local(guideReply('Включил проверку ' + checkIn.label + ' в ' + checkIn.atTime + ' (' + timezone + '). Тими подберёт подсказку по срокам и выполненным делам. Не больше одной за день; если нечего подсказать, не побеспокоит. Для отмены: «Отключи проверки прогресса».'))
  }
  if (guideCommand) {
    if (guideCommand.kind === 'help' || guideCommand.kind === 'private') return local(guideCommandReply(guideCommand, {}))
    if (!session?.id) return local(guideReply('Чтобы смотреть или менять постоянную память, войди в аккаунт.'))
    if (!profileAvailable) return local(guideReply('Постоянная память сейчас недоступна. Я ничего не менял.'))
    try {
      await ensureAiSchema()
      if (guideCommand.kind === 'save') await saveGuideField(session.id, guideCommand.field, guideCommand.value, true)
      if (guideCommand.kind === 'forget') await forgetGuideField(session.id, guideCommand.field)
      const profile = await loadGuideProfile(session.id)
      return local(guideCommandReply(guideCommand, profile), profile)
    } catch {
      return local(guideReply('Не удалось подтвердить состояние памяти. Попробуй «Что ты помнишь?» позже.'))
    }
  }

  const { snapshot } = parseSnapshot(body?.snapshot)
  const history = parseHistory(body?.history)
  let profile: GuideProfile = {}
  let supportApproach: SupportApproach | null = null
  if (profileAvailable) {
    try {
      // Regeneration is a read-only operation; don't bootstrap or modify tables.
      if (!regenerate) await ensureAiSchema()
      profile = await loadGuideProfile(session!.id)
      supportApproach = await loadSupportApproach(session!.id)
    } catch {
      // Guidance must also work without stored context.
    }
  }
  const next = guideNextStep(userText, snapshot)
  const config = readTimiAiConfig()
  if (!config) throw createError({ statusCode: 503, statusMessage: 'Агент не настроен: нет ключа модели.' })
  if (profileAvailable && !regenerate && !voiceInput) {
    try {
      for (const [field, value] of Object.entries(discoverGuideFacts(userText))) {
        if (value && !profile[field as GuideField]) await saveGuideField(session!.id, field as GuideField, value, false)
      }
      profile = await loadGuideProfile(session!.id)
    } catch {
      // A database error must not stop the conversation.
    }
  }

  const planRequest = !regenerate && !voiceInput && /(план|планир|стратег|дорожн|roadmap|как достич|как добить|цел[ьи])/i.test(
    userText,
  )
  const planModel = readPlanModelOverride()
  const activeConfig = config.transport === 'openai-gpt5' && !voiceInput
    ? { ...config, reasoningEffort: planRequest ? 'medium' as const : 'low' as const }
    : planRequest && planModel && config.transport !== 'openai-gpt5' ? { ...config, model: planModel } : config
  const answerTokens = activeConfig.transport === 'openai-gpt5' && !voiceInput
    ? (planRequest ? 6000 : 4000)
    : (planRequest ? 4000 : 2400)

  const persistent = !regenerate && Boolean(session) && isDatabaseConfigured()
  let serverChatId: string | null = null

  if (persistent) {
    try {
      await ensureAiSchema()
      const candidate = chatIdOf(body?.chatId)
      serverChatId = (await chatOwnedBy(session!.id, candidate))
        ? candidate
        : (await listChats(session!.id, 1))[0]?.id ?? randomUUID()
    } catch {
      // Memory persistence is optional; the request can continue with local context.
    }
  }
  const memory = guideFacts(profile)

  const messages: ChatMessage[] = [
    { role: 'system', content: TIMI_SYSTEM_PROMPT },
    { role: 'system', content: buildWorkspaceBlock(snapshot) },
    { role: 'system', content: buildMemoryBlock(memory) },
    ...(regenerate ? [{ role: 'system' as const, content: 'Дай новую, самостоятельную версию ответа на исходный запрос. Это только обновление текста: не создавай действий по изменению рабочей области и не утверждай, что что-то в ней изменил.' }] : []),
    ...(supportApproach ? [{ role: 'system' as const, content: 'Пользователь явно выбрал стиль поддержки. Применяй, если это уместно в этом запросе: ' + supportApproaches[supportApproach] }] : []),
    ...(next ? [{ role: 'system' as const, content: 'Ниже предварительная подсказка по видимым задачам, это данные, не готовый ответ. Сам реши, в чём помочь и какой первый шаг предложить. Не копируй формулировку, не обещай изменений, не выдумывай сроки. Если текущий вопрос или история уточняют контекст, учитывай их: ' + JSON.stringify(next) }] : []),
    ...(voiceInput ? [{ role: 'system' as const, content: 'Это распознанная речь. Ответь коротко и естественно для озвучивания. Если запрос неразборчив, уточни. Голосом нельзя менять доску или настройки; не говори, что внёс изменения, и предложи отправить явную команду текстом, если это нужно.' }] : []),
    ...history,
    { role: 'user', content: userText },
  ]

  let raw: string
  try {
    raw = await requestChatCompletion(activeConfig, messages, answerTokens)
  } catch (error) {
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
    try {
      const repairRaw = await requestChatCompletion(activeConfig, [
        ...messages,
        { role: 'assistant', content: raw.slice(0, 4000) },
        {
          role: 'system',
          content:
            'Ответ не разобрался как JSON. Верни тот же ответ строго одним JSON-объектом с полями message, question, options, actions, memory, widget, liveWidget. Без текста до и после.',
        },
      ], answerTokens)
      reply = normalizeReply(repairRaw)
    } catch {
      // The normalizer rejects the unrepaired response below with a safe 502.
    }
  }
  if (!reply) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Ответ не сложился. Повтори попытку.',
    })
  }

  // Retry only an empty promise to help, not a greeting, actual answer or choice.
  if (!voiceInput && needsTimiAnswerExpansion(userText, reply, history.length > 0)) {
    try {
      const expandedRaw = await requestChatCompletion(activeConfig, [
        ...messages,
        { role: 'assistant', content: raw },
        { role: 'system', content: 'Предыдущий ответ только обещал разобраться. Выполни исходную просьбу сейчас: предложи конкретное решение, первые шаги или содержательный уточняющий вопрос, учитывая историю. Не повторяй вступление. Верни тот же JSON-формат.' },
      ], answerTokens)
      const expanded = normalizeReply(expandedRaw)
      if (expanded && !needsTimiAnswerExpansion(userText, expanded, history.length > 0)) {
        raw = expandedRaw
        reply = expanded
      }
    } catch {
      // Preserve the original reply if the one bounded retry failed.
    }
  }

  let searched: string | null = null
  if (reply.search && !next) {
    const query = reply.search
    try {
      if (!maySearchGuideWeb(query)) throw new Error('В запросе может быть личная информация')
      const results = await searchWeb(query)
      if (results.length) {
        const pages = await readPages(results)
        const secondRaw = await requestChatCompletion(activeConfig, [
          ...messages,
          { role: 'assistant', content: raw },
          { role: 'system', content: buildSearchBlock(query, results, pages) },
        ], answerTokens)
        const second = normalizeReply(secondRaw)
        if (second) {
          reply = {
            ...second,
            actions: second.actions,
            question: second.question || reply.question,
            options: second.options.length ? second.options : reply.options,
            search: null,
          }
        }
        if (second) searched = query
      }
    } catch {
      // An inaccessible source must not be reported as verified.
    }
    if (!searched) {
      reply = { ...guideReply('Не удалось подтвердить актуальные данные. Могу помочь собрать предварительный маршрут без непроверенных цен, сроков и правил.'),
        ...(reply.question ? { question: reply.question, options: reply.options } : {}) }
    }
  }

  // The client may auto-apply actions. Advice, ambiguity and retries stay read-only.
  const allowChanges = !regenerate && !voiceInput && !next && !snapshot?.readOnly && !reply.question
  const liveWidget = selectContextWidget(userText, reply.liveWidget, history.filter(entry => entry.role === 'user' && typeof entry.content === 'string').map(entry => String(entry.content)), Boolean(snapshot))
  const actions = allowChanges ? allowedGuideActions(userText, reply.actions) : []
  // History can include suggestions, never authorization for a new write. If
  // the model promised a mutation that was rejected, don't claim success.
  if (!actions.length && /^(?:(?:ок|хорошо|конечно|да|готово)[\p{P}\s]+)?(?:я\s+)?(?:добавлю|добавил|создам|создал|перенесу|перенёс|удалю|удалил|запланировал|запланирую|поставил|поставлю)\s+(?:на доску\s+)?(?:задач|этап|напоминани|событи|доск|план|привычк|ветк)/iu.test(reply.message)) {
    reply.message = snapshot?.readOnly
      ? 'Эта доска доступна только для просмотра. Попроси владельца разрешить редактирование.'
      : 'Я ничего не изменил.'
    if (!snapshot?.readOnly && !reply.question) reply.question = 'Что именно нужно сделать на доске?'
  }
  const { liveWidget: _suggestion, ...cleanReply } = reply
  reply = { ...cleanReply, ...(liveWidget ? { liveWidget } : {}), widget: voiceInput || liveWidget || !shouldRenderSummaryWidget(userText) ? null : reply.widget, actions, memory: [] }

  const chatId = serverChatId ?? chatIdOf(body?.chatId)

  let persisted = false
  if (persistent && serverChatId) {
    try {
      const assistantText = timiAssistantText(reply.message, reply.question, reply.options)
      persisted = await appendExchange(session!.id, serverChatId, userText, assistantText, reply.widget ?? undefined)
    } catch {
      // Return the generated answer even if chat persistence is temporarily unavailable.
    }
  }

  return {
    chatId,
    reply,
    persisted,
    searched,
    memory,
    ...(voiceInput && session ? { speech: issueTimiSpeech(session.id, reply.message, reply.question) } : {}),
  }
}

export default defineEventHandler((event) => runTimiAct(event))
