import type { AiConfig } from './aiConfig'
import { markTimiProgress } from './timiProgress'

export class AiProviderError extends Error {
  statusCode: number
  retryWithMoreTokens = false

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
const MAX_TOKENS_CAP = 8000

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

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
  let budget = maxTokens
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await requestOnce(config, messages, budget)
    } catch (error) {
      lastError = error
      if (
        error instanceof AiProviderError &&
        error.retryWithMoreTokens &&
        attempt < MAX_ATTEMPTS &&
        budget < MAX_TOKENS_CAP
      ) {
        budget = Math.min(MAX_TOKENS_CAP, budget * 2)
        await wait(200)
        continue
      }
      if (!isRetryable(error) || attempt === MAX_ATTEMPTS) throw error
      await wait(RETRY_BASE_MS * attempt + Math.floor(Math.random() * 150))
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
    if (!config.fallback) throw error
    try {
      return await requestWithRetry(config.fallback, messages, maxTokens)
    } catch {
      throw error
    }
  }
}

export async function requestOnce(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<string> {
  markTimiProgress('model')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        ...(config.transport === 'openai-gpt5'
          ? { reasoning_effort: config.reasoningEffort ?? 'none', max_completion_tokens: maxTokens }
          : config.transport === 'polza' && config.model.startsWith('deepseek/')
            ? { max_tokens: maxTokens, reasoning: { enabled: config.thinking === true } }
            : config.transport === 'deepseek'
              ? { max_tokens: maxTokens, thinking: { type: config.thinking === true ? 'enabled' : 'disabled' } }
              : { temperature: 0.4, max_tokens: maxTokens }),
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
      redirect: 'error',
    })

    if (!response.ok) {
      const status = response.status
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

    const bodyText = await response.text()
    if (bodyText.length > 200_000) {
      throw new AiProviderError('Модель вернула слишком большой ответ.', 502)
    }
    let payload: {
      choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }>
    }
    try {
      payload = JSON.parse(bodyText)
    } catch {
      throw new AiProviderError('Модель вернула не JSON.', 502)
    }
    const choice = payload.choices?.[0]
    const content = choice?.message?.content
    // Even non-empty content can be truncated inside a JSON action. Never
    // forward that fragment to the repair prompt as if it were complete.
    if (choice?.finish_reason === 'length' || typeof content !== 'string' || !content.trim()) {
      const empty = new AiProviderError('Модель вернула пустой ответ.', 502)
      empty.retryWithMoreTokens = choice?.finish_reason === 'length'
      throw empty
    }
    return content
  } catch (error) {
    if (error instanceof AiProviderError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiProviderError('Модель думала слишком долго.', 504)
    }
    throw new AiProviderError('Не удалось связаться с моделью.', 502)
  } finally {
    clearTimeout(timer)
  }
}
