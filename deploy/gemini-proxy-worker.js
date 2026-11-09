/**
 * Прокси к Gemini API для Core of Life.
 *
 * Зачем: Google отвечает «User location is not supported» на запросы с
 * российских адресов. Worker выполняется в сети Cloudflare и ходит к Gemini
 * оттуда, поэтому агент получает ответ.
 *
 * Схема:
 *  - клиент (наш сервер) шлёт Authorization: Bearer <PROXY_SECRET>;
 *  - Worker проверяет секрет и подменяет его на ключ Google (x-goog-api-key);
 *  - наружу отдаётся только OpenAI-совместимый чат и список моделей.
 */
const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com'
const ALLOWED_PATHS = new Set(['/v1beta/openai/chat/completions', '/v1beta/openai/models'])

function isAllowedMethod(pathname, method) {
  if (pathname === '/v1beta/openai/models') return method === 'GET' || method === 'HEAD'
  return method === 'POST'
}

export default {
  async fetch(request, env) {
    const secret = String(env.PROXY_SECRET || '')
    const apiKey = String(env.GEMINI_API_KEY || '')
    if (!secret || !apiKey) return new Response('proxy is not configured', { status: 503 })

    const authorization = request.headers.get('authorization') || ''
    if (authorization !== `Bearer ${secret}`) {
      return new Response('forbidden', { status: 403 })
    }

    const incoming = new URL(request.url)
    if (!ALLOWED_PATHS.has(incoming.pathname) || !isAllowedMethod(incoming.pathname, request.method)) {
      return new Response('not found', { status: 404 })
    }

    // OpenAI-совместимый endpoint Gemini ждёт обычный Bearer, а не x-goog-api-key.
    const headers = new Headers({
      accept: 'application/json',
      'user-agent': 'CoreOfLife/1.0',
      authorization: `Bearer ${apiKey}`,
    })
    const contentType = request.headers.get('content-type')
    if (contentType) headers.set('content-type', contentType)

    const init = { method: request.method, headers }
    if (request.method === 'POST') init.body = request.body

    return fetch(new URL(incoming.pathname + incoming.search, GEMINI_ORIGIN), init)
  },
}
