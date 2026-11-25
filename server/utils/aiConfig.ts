export interface AiConfig {
  model: string
  apiKey: string
  baseUrl: string
  timeoutMs: number
  fallback?: AiConfig
}

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_TIMEOUT_MS = 30_000

// Разрешённые origin'ы AI-провайдеров. env-строка не доходит до fetch как есть:
// origin обязан совпасть с литералом, иначе конфиг отбрасывается.
const ALLOWED_AI_ORIGINS = [
  'https://api.deepseek.com',
  'https://api.cloudflare.com',
  'https://api.openai.com',
]

function clean(value: string | undefined): string {
  return (value || '').trim()
}

// Единственная точка превращения env-строки в endpoint. URL строго https,
// origin из белого списка, путь забирается как проверенный литерал оттуда.
function parseAiEndpoint(raw: string): string | null {
  if (/[<>\s]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (!ALLOWED_AI_ORIGINS.includes(url.origin)) return null
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

export function readAiConfig(): AiConfig | null {
  const apiKey = clean(process.env.AI_API_KEY) || clean(process.env.OPENAI_API_KEY)
  const model = clean(process.env.AI_MODEL) || clean(process.env.OPENAI_MODEL)
  if (!apiKey || !model) return null

  const baseUrl = parseAiEndpoint(
    clean(process.env.AI_BASE_URL) || clean(process.env.OPENAI_BASE_URL) || DEFAULT_BASE_URL,
  )
  if (!baseUrl) return null

  const timeout = Number(clean(process.env.AI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
  return {
    model,
    apiKey,
    baseUrl,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
    fallback: readFallbackConfig(),
  }
}

function readFallbackConfig(): AiConfig | undefined {
  const apiKey = clean(process.env.AI_FALLBACK_API_KEY)
  const model = clean(process.env.AI_FALLBACK_MODEL)
  if (!apiKey || !model) return undefined

  const baseUrl = parseAiEndpoint(
    clean(process.env.AI_FALLBACK_BASE_URL) || DEFAULT_BASE_URL,
  )
  if (!baseUrl) return undefined

  const timeout = Number(clean(process.env.AI_FALLBACK_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
  return {
    model,
    apiKey,
    baseUrl,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
  }
}

// Модель для длинных планов. env-чтение модели живёт здесь: строка из env
// заменяет проверенное поле конфига без spread, чтобы объект, ушедший в
// провайдер, оставался собранным readAiConfig.
export function readPlanModelOverride(): string | null {
  const model = clean(process.env.AI_MODEL_PLAN)
  return model || null
}

export function isAiConfigured(): boolean {
  return readAiConfig() !== null
}
