import { awaitTimiSignal, timiBudgetSignal, timiRetryDelay, readTimiResponseText, recordTimiTokenUsage, throwIfTimiBudgetExhausted, TimiBudgetError, timiCompletionTokenLimit, timiProviderResponseLimit } from './timiBudget'
import { TIMI_POLZA_LUNA, type AiConfig } from './aiConfig'
import { markTimiProgress } from './timiProgress'
import { TIMI_OPTION_ICON_IDS } from '../../shared/timiOptionIcons'

export class AiProviderError extends Error {
  statusCode: number
  retryWithMoreTokens = false
  emptyResponse = false

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'AiProviderError'
    this.statusCode = statusCode
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[]
}

const MAX_ATTEMPTS = 3
const RETRY_BASE_MS = 400


function isRetryable(error: unknown): boolean {
  return (
    error instanceof AiProviderError &&
    (error.statusCode === 429 || error.statusCode === 502)
  )
}

async function requestWithRetry(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<string> {
  let lastError: unknown
  let budget = timiCompletionTokenLimit(maxTokens)
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await requestOnce(config, messages, budget)
    } catch (error) {
      if (error instanceof TimiBudgetError) throw error
      throwIfTimiBudgetExhausted()
      lastError = error
      if (
        error instanceof AiProviderError &&
        error.retryWithMoreTokens &&
        attempt < MAX_ATTEMPTS &&
        budget < timiCompletionTokenLimit(Number.MAX_SAFE_INTEGER)
      ) {
        budget = timiCompletionTokenLimit(budget * 2)
        await timiRetryDelay(200)
        continue
      }
      if (error instanceof AiProviderError && error.retryWithMoreTokens) throw error
      if (!isRetryable(error) || attempt === MAX_ATTEMPTS) throw error
      await timiRetryDelay(RETRY_BASE_MS * attempt + Math.floor(Math.random() * 150))
    }
  }
  throw lastError instanceof Error ? lastError : new AiProviderError('Модель не ответила.', 502)
}

export async function requestChatCompletion(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens = 1600,
): Promise<string> {
  try {
    return await requestWithRetry(config, messages, maxTokens)
  } catch (error) {
    if (error instanceof TimiBudgetError) throw error
    throwIfTimiBudgetExhausted()
    if (!config.fallback || (error instanceof AiProviderError && error.statusCode === 422)) throw error
    try {
      return await requestWithRetry(config.fallback, messages, maxTokens)
    } catch (fallbackError) {
      if (fallbackError instanceof TimiBudgetError) throw fallbackError
      throwIfTimiBudgetExhausted()
      throw error
    }
  }
}

export function timiCompletionParams(config: AiConfig, maxTokens: number) {
  if (config.transport === 'openai-gpt5' || (config.transport === 'polza' && config.model === TIMI_POLZA_LUNA)) {
    return { reasoning_effort: config.reasoningEffort ?? 'none', max_completion_tokens: maxTokens }
  }
  if (config.transport === 'polza' && config.model.startsWith('deepseek/')) {
    return { max_tokens: maxTokens, reasoning: { enabled: config.thinking === true } }
  }
  if (config.transport === 'deepseek') {
    return { max_tokens: maxTokens, thinking: { type: config.thinking ? 'enabled' : 'disabled' } }
  }
  return { temperature: 0.4, max_tokens: maxTokens }
}

const TIMI_BRIEF_INSTRUCTION = 'Подготовь краткую сводку по текущей цели. Верни только JSON {"constraints":[],"risks":[],"priority":"","progress_label":"","progress_icon":""}. В constraints перечисли подтверждённые ограничения с учётом последних поправок, в risks — возможные препятствия, в priority — один рекомендуемый приоритет. Если данных нет, оставь поля пустыми. progress_label — короткая публичная подпись предстоящей работы над ответом (до 75 знаков, в настоящем времени от первого лица; например «Распределяю этапы по срокам»), без личных данных, скрытых рассуждений, утверждений о выполненных действиях и обещаний. Подбери progress_icon по смыслу из списка: ' + TIMI_OPTION_ICON_IDS.join(', ') + '. Не раскрывай ход рассуждений, не вызывай инструменты и ничего не изменяй.'

function briefList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 6 && value.every(item => typeof item === 'string' && item.length <= 240)
}

// This optional pass has its own token cap. Never pass reasoning_content, tools
// or raw provider output to the final turn, to storage or to logs.
export async function prepareTimiResult(config: AiConfig, messages: ChatMessage[], maxTokens: number, phase: 'plan' | 'model' = 'plan'): Promise<ChatMessage[]> {
  if (config.transport !== 'deepseek' && config.transport !== 'polza') return messages
  const user = messages.at(-1)
  if (user?.role !== 'user') return messages
  const context = messages.slice(0, -1)
  try {
    const raw = await requestOnce({ ...config, thinking: true, reasoningEffort: 'medium' }, [
      ...context, { role: 'system', content: TIMI_BRIEF_INSTRUCTION }, user,
    ], timiCompletionTokenLimit(maxTokens))
    const brief = JSON.parse(raw)
    if (!brief || !briefList(brief.constraints) || !briefList(brief.risks) ||
      typeof brief.priority !== 'string' || brief.priority.length > 240 ||
      (!brief.constraints.length && !brief.risks.length && !brief.priority.trim())) return messages
    const { constraints, risks, priority } = brief
    markTimiProgress(phase, { label: brief.progress_label, icon: brief.progress_icon })
    return [
      ...context,
      { role: 'assistant', content: JSON.stringify({ constraints, risks, priority }) },
      user,
    ]
  } catch (error) {
    if (error instanceof TimiBudgetError) throw error
    throwIfTimiBudgetExhausted()
    // requestOnce maps authentication and billing failures to 503.
    if (error instanceof AiProviderError && (error.statusCode === 503 || error.statusCode === 429 || error.statusCode === 422)) throw error
    return messages
  }
}

export async function requestOnce(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<string> {
  markTimiProgress('model')
  maxTokens = timiCompletionTokenLimit(maxTokens)
  const signal = timiBudgetSignal(config.timeoutMs, 'model', maxTokens)

  try {
    const response = await awaitTimiSignal(signal, () => fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        ...timiCompletionParams(config, maxTokens),
        response_format: { type: 'json_object' },
      }),
      signal,
      redirect: 'error',
    }))

    if (!response.ok) {
      const status = response.status
      // A provider rejecting an input/parameter budget is not transient.
      // Never repeatedly retry the same oversized or unsupported request.
      if ([400,413,422].includes(status)) throw new AiProviderError('Модель не приняла параметры ответа. Попробуй разделить большой план или повторить позже.', 422)
      if (status === 401 || status === 403) {
        throw new AiProviderError('Агент не настроен на сервере.', 503)
      }
      if (status === 402) {
        throw new AiProviderError('Лимит расходов модели исчерпан. Попробуй позже.', 503)
      }
      if (status === 429) {
        throw new AiProviderError('Модель перегружена, попробуй через минуту.', 429)
      }
      throw new AiProviderError('Модель не ответила.', 502)
    }

    const bodyText = await readTimiResponseText(response, signal, timiProviderResponseLimit())
    if (!bodyText.trim()) {
      const empty = new AiProviderError('Модель вернула пустой ответ.', 502)
      empty.emptyResponse = true
      throw empty
    }
    if (bodyText.length > timiProviderResponseLimit()) {
      throw new AiProviderError('Модель вернула слишком большой ответ.', 502)
    }
    let payload: {
      usage?: unknown
      choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown; refusal?: unknown } }>
    }
    try {
      payload = JSON.parse(bodyText)
    } catch {
      throw new AiProviderError('Модель вернула не JSON.', 502)
    }
    recordTimiTokenUsage(payload.usage)
    const choice = payload.choices?.[0]
    if (choice?.finish_reason === 'content_filter' || choice?.message?.refusal) {
      // A refused/filtered reply may contain valid-looking partial JSON. Do
      // not pass it to the action layer or bypass the refusal through retry/fallback.
      throw new AiProviderError('Модель не смогла безопасно завершить ответ.', 422)
    }
    const content = choice?.message?.content
    // Even non-empty content can be truncated inside a JSON action. Never
    // forward that fragment to the repair prompt as if it were complete.
    if (choice?.finish_reason === 'length' || typeof content !== 'string' || !content.trim()) {
      const empty = new AiProviderError('Модель вернула пустой ответ.', 502)
      empty.emptyResponse = true
      empty.retryWithMoreTokens = choice?.finish_reason === 'length'
      throw empty
    }
    return content
  } catch (error) {
    if (error instanceof TimiBudgetError) throw error
    throwIfTimiBudgetExhausted()
    if (error instanceof AiProviderError) throw error
    if (signal.aborted || (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))) {
      throw new AiProviderError('Модель думала слишком долго.', 504)
    }
    throw new AiProviderError('Не удалось связаться с моделью.', 502)
  }
}
