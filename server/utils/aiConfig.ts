/**
 * Конфигурация агента Тими. Владелец выбрал внешнюю модель без локального
 * фолбэка (2026-11-08), поэтому без ключа агент честно отвечает 503, а не
 * притворяется, что умеет думать.
 */
export interface AiConfig {
  model: string
  apiKey: string
  baseUrl: string
  timeoutMs: number
  /** Резервный провайдер: пробуем, если основной не ответил. */
  fallback?: AiConfig
}

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_TIMEOUT_MS = 30_000

function clean(value: string | undefined): string {
  return (value || '').trim()
}

export function readAiConfig(): AiConfig | null {
  const apiKey = clean(process.env.AI_API_KEY) || clean(process.env.OPENAI_API_KEY)
  const model = clean(process.env.AI_MODEL) || clean(process.env.OPENAI_MODEL)
  if (!apiKey || !model) return null

  const baseUrl = (clean(process.env.AI_BASE_URL) || clean(process.env.OPENAI_BASE_URL) || DEFAULT_BASE_URL).replace(/\/+$/, '')
  // Плейсхолдер из .env.example (`<account_id>`) — конфиг не заполнен: иначе
  // каждый запрос уходил бы на несуществующий URL и падал 502 вместо 503.
  if (/[<>]/.test(baseUrl)) return null

  const timeout = Number(clean(process.env.AI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
  return {
    model,
    apiKey,
    baseUrl,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
    fallback: readFallbackConfig(),
  }
}

/**
 * Резервный провайдер (например, Cloudflare при сбое Gemini).
 * Читается из AI_FALLBACK_*, чтобы переключение не ломало основной конфиг.
 */
function readFallbackConfig(): AiConfig | undefined {
  const apiKey = clean(process.env.AI_FALLBACK_API_KEY)
  const model = clean(process.env.AI_FALLBACK_MODEL)
  if (!apiKey || !model) return undefined

  const baseUrl = (clean(process.env.AI_FALLBACK_BASE_URL) || DEFAULT_BASE_URL).replace(/\/+$/, '')
  if (/[<>]/.test(baseUrl)) return undefined

  const timeout = Number(clean(process.env.AI_FALLBACK_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
  return {
    model,
    apiKey,
    baseUrl,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
  }
}

export function isAiConfigured(): boolean {
  return readAiConfig() !== null
}
