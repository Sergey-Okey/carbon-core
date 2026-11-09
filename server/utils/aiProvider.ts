import type { AiConfig } from './aiConfig'

/**
 * Один вызов OpenAI-совместимого chat/completions. Без SDK: один fetch,
 * жёсткий таймаут, аккуратные коды ошибок. Ключ и провайдер наружу не уходят.
 */
export class AiProviderError extends Error {
  statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'AiProviderError'
    this.statusCode = statusCode
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function requestChatCompletion(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens = 1600,
): Promise<string> {
  try {
    return await requestOnce(config, messages, maxTokens)
  } catch (error) {
    // Основной провайдер не ответил — пробуем резервный, если он задан.
    if (!config.fallback) throw error
    try {
      return await requestOnce(config.fallback, messages, maxTokens)
    } catch {
      throw error
    }
  }
}

async function requestOnce(
  config: AiConfig,
  messages: ChatMessage[],
  maxTokens: number,
): Promise<string> {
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
        temperature: 0.4,
        // План с десятками этапов не влезает в 1200 токенов.
        max_tokens: maxTokens,
        // Модели без поддержки response_format просто проигнорируют поле,
        // а парсер ниже всё равно достаёт JSON из текста.
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
      // Редирект на другой хост — не наш сценарий: не следуем за ним.
      redirect: 'error',
    })

    if (!response.ok) {
      const status = response.status
      if (status === 401 || status === 403) {
        throw new AiProviderError('Агент не настроен на сервере.', 503)
      }
      if (status === 429) {
        throw new AiProviderError('Модель перегружена, попробуй через минуту.', 429)
      }
      throw new AiProviderError('Модель не ответила.', 502)
    }

    const bodyText = await response.text()
    // Ответ модели короткий по протоколу; огромное тело — не наш случай.
    if (bodyText.length > 200_000) {
      throw new AiProviderError('Модель вернула слишком большой ответ.', 502)
    }
    let payload: { choices?: Array<{ message?: { content?: unknown } }> }
    try {
      payload = JSON.parse(bodyText)
    } catch {
      throw new AiProviderError('Модель вернула не JSON.', 502)
    }
    const content = payload.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) {
      throw new AiProviderError('Модель вернула пустой ответ.', 502)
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
