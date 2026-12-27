export interface AiConfig {
  model: string
  apiKey: string
  baseUrl: string
  timeoutMs: number
  fallback?: AiConfig
  transport?: 'openai-gpt5' | 'polza' | 'deepseek'
  thinking?: boolean
  reasoningEffort?: 'none' | 'low' | 'medium'
}

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_TIMEOUT_MS = 30_000

export const TIMI_POLZA_BASE_URL = 'https://polza.ai/api/v1'
export const TIMI_POLZA_MODEL = 'deepseek/deepseek-v4.1-flash-1214'
export const TIMI_POLZA_LUNA = 'openai/gpt-6-luna'

// Keep deployment overrides local to the same provider and approved models.
export function timiPolzaChatModel(): string {
  return clean(process.env.TIMI_POLZA_CHAT_MODEL) === TIMI_POLZA_MODEL ? TIMI_POLZA_MODEL : TIMI_POLZA_LUNA
}

const ALLOWED_AI_ORIGINS = [
  'https://api.deepseek.com',
  'https://api.cloudflare.com',
  'https://api.openai.com',
  'https://polza.ai',
]

const GPT54_MINI = /^gpt-5\.4-mini(?:-\d{4}-\d{2}-\d{2})?$/

function clean(value: string | undefined): string {
  return (value || '').trim()
}

function parseAiEndpoint(raw: string): string | null {
  if (/[<>\s]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (!ALLOWED_AI_ORIGINS.includes(url.origin) || url.username || url.password || url.search || url.hash) return null
  if (url.origin === 'https://polza.ai' && url.pathname.replace(/\/+$/, '') !== '/api/v1') return null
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
    ...(baseUrl === DEFAULT_BASE_URL && GPT54_MINI.test(model) ? { transport: 'openai-gpt5' as const } : {}),
    ...(baseUrl === 'https://polza.ai/api/v1' ? { transport: 'polza' as const } : {}),
    ...(baseUrl.startsWith('https://api.deepseek.com') ? { transport: 'deepseek' as const } : {}),
  }
}

export function readBrandedTimiAiConfig(): AiConfig | null {
  const model = clean(process.env.TIMI_AI_MODEL) || 'gpt-5.4-mini'
  if (!GPT54_MINI.test(model)) return null
  const apiKey = clean(process.env.TIMI_OPENAI_API_KEY) || (process.env.TIMI_AI_MODEL ? clean(process.env.OPENAI_API_KEY) : '')
  if (!apiKey) return null
  return { model, apiKey, baseUrl: 'https://api.openai.com/v1', timeoutMs: DEFAULT_TIMEOUT_MS, transport: 'openai-gpt5' }
}

export function readTimiAiConfig(): AiConfig | null {
  const provider = clean(process.env.TIMI_AI_PROVIDER).toLowerCase()
  if (provider && provider !== 'polza') return null

  const polzaKey = clean(process.env.TIMI_POLZA_API_KEY) || clean(process.env.POLZA_AI_API_KEY)
  // Never transmit a generic credential unless its own endpoint is Polza.
  const genericEndpoint = parseAiEndpoint(clean(process.env.AI_BASE_URL) || clean(process.env.OPENAI_BASE_URL))
  const genericPolza = genericEndpoint === TIMI_POLZA_BASE_URL
  if (provider === 'polza' || polzaKey || genericPolza) {
    const apiKey = polzaKey || (genericPolza ? clean(process.env.AI_API_KEY) : '')
    if (!apiKey) return null
    const timeout = Number(clean(process.env.AI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)
    return {
      model: timiPolzaChatModel(),
      apiKey,
      baseUrl: TIMI_POLZA_BASE_URL,
      timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
      transport: 'polza',
    }
  }

  if (clean(process.env.TIMI_AI_MODEL) || clean(process.env.TIMI_OPENAI_API_KEY)) return readBrandedTimiAiConfig()
  return readAiConfig()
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
    ...(baseUrl === DEFAULT_BASE_URL && GPT54_MINI.test(model) ? { transport: 'openai-gpt5' as const } : {}),
    ...(baseUrl === 'https://polza.ai/api/v1' ? { transport: 'polza' as const } : {}),
    ...(baseUrl.startsWith('https://api.deepseek.com') ? { transport: 'deepseek' as const } : {}),
  }
}

export function readPlanModelOverride(): string | null {
  const model = clean(process.env.AI_MODEL_PLAN)
  return model || null
}

export function isAiConfigured(): boolean {
  return readAiConfig() !== null
}

/** Reuse the effective Polza credential only for its own trusted origin. */
export function readTimiPolzaMediaConfig(): AiConfig | null {
  const config = readTimiAiConfig()
  return config?.transport === 'polza' && config.baseUrl === TIMI_POLZA_BASE_URL ? config : null
}

/** Luna accepts image input. Explicit vision overrides never fall back to another origin. */
export function readAiVisionConfig(): AiConfig | null {
  const model = clean(process.env.AI_VISION_MODEL)
  const explicitKey = clean(process.env.AI_VISION_API_KEY)
  const endpoint = clean(process.env.AI_VISION_BASE_URL)
  const polza = readTimiPolzaMediaConfig()
  if (!model && !explicitKey && !endpoint) {
    return polza ? { model: TIMI_POLZA_LUNA, apiKey: polza.apiKey, baseUrl: TIMI_POLZA_BASE_URL,
      timeoutMs: polza.timeoutMs, transport: 'polza', reasoningEffort: 'none' } : null
  }
  if (!model) return null
  const primary = readAiConfig()
  // An explicit legacy vision credential without an endpoint belongs to the direct OpenAI API.
  // Never send that credential to Polza just because the chat provider has changed.
  const baseUrl = endpoint ? parseAiEndpoint(endpoint) : explicitKey ? DEFAULT_BASE_URL : polza?.baseUrl ?? primary?.baseUrl ?? DEFAULT_BASE_URL
  if (!baseUrl || baseUrl.startsWith('https://api.deepseek.com')) return null
  const apiKey = explicitKey || (baseUrl === TIMI_POLZA_BASE_URL && polza ? polza.apiKey : primary?.baseUrl === baseUrl ? primary.apiKey : '')
  if (!apiKey || (baseUrl === TIMI_POLZA_BASE_URL ? !model.includes('/') : baseUrl === DEFAULT_BASE_URL && model.includes('/'))) return null
  return {
    model, apiKey, baseUrl, timeoutMs: polza?.timeoutMs ?? primary?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    ...(baseUrl === TIMI_POLZA_BASE_URL ? { transport: 'polza' as const, reasoningEffort: 'none' as const } : {}),
  }
}
