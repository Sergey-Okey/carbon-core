import { AsyncLocalStorage } from 'node:async_hooks'

type Kind = 'model' | 'search' | 'source' | 'dns'

export class TimiBudgetError extends Error {
  readonly statusCode: number
  constructor(readonly reason: 'deadline' | 'cancelled' | 'limit') {
    super(reason === 'cancelled' ? 'Запрос отменён.' : reason === 'limit' ? 'Лимит работы Тими исчерпан. Попробуй более короткий запрос.' : 'Тими не успел завершить ответ. Попробуй ещё раз.')
    this.name = 'TimiBudgetError'
    this.statusCode = reason === 'cancelled' ? 499 : reason === 'limit' ? 429 : 504
  }
}

export interface TimiBudgetOptions {
  deadline: number
  signal?: AbortSignal
}
type BudgetState = TimiBudgetOptions & {
  counts: Record<Kind, number>
  requestedTokens: number
  actualTokens: number
  started: number
  signal: AbortSignal
  requestSignal?: AbortSignal
  planning: boolean
}
const state = new AsyncLocalStorage<BudgetState>()
const MAX_CALLS: Record<Kind, number> = { model: 6, search: 12, source: 6, dns: 6 }
const MAX_REQUESTED_TOKENS = 32_000
const MAX_PLANNING_REQUESTED_TOKENS = 65_536
export const MAX_TIMI_PLAN_COMPLETION_TOKENS = 24_576
const MAX_ORDINARY_COMPLETION_TOKENS = 8_000
const MAX_ORDINARY_RESPONSE_BYTES = 200_000
const MAX_PLAN_RESPONSE_BYTES = 512_000

/** Escalation is only by server-classified planner intent, never a body flag.
 * The route still stays below the existing proxy deadline. Larger output is
 * particularly important because reasoning tokens and JSON tree share a cap. */
export function configureTimiPlanningBudget(stageCount?:number) {
  const budget=state.getStore()
  if(budget)budget.planning=true
  const count=typeof stageCount==='number'&&Number.isSafeInteger(stageCount)&&stageCount>0?stageCount:undefined
  const large=count===undefined||count>=16
  return {
    answerTokens: large?MAX_TIMI_PLAN_COMPLETION_TOKENS:count!<=6?8_000:16_384,
    briefTokens: large?6_144:4_096,
    modelTimeoutMs: large?75_000:60_000,
    briefTimeoutMs: large?12_000:10_000,
  }
}

export function timiCompletionTokenLimit(requested:number):number {
  const max=state.getStore()?.planning?MAX_TIMI_PLAN_COMPLETION_TOKENS:MAX_ORDINARY_COMPLETION_TOKENS
  return Number.isFinite(requested)?Math.max(1,Math.min(max,Math.floor(requested))):max
}

export function timiProviderResponseLimit():number {
  return state.getStore()?.planning?MAX_PLAN_RESPONSE_BYTES:MAX_ORDINARY_RESPONSE_BYTES
}

/** One request's absolute deadline and cancellation cover all nested provider,
 * search, read-page and retry attempts, not just individual fetches. */
export async function withTimiBudget<T>(options: TimiBudgetOptions, task: () => Promise<T>): Promise<T> {
  const parent = state.getStore()
  if (parent) return task() // nested helpers cannot reset the original budget
  const started = Date.now()
  const deadline = Number.isFinite(options.deadline) ? Math.min(options.deadline, started + 80_000) : started
  const expiry = AbortSignal.timeout(Math.max(0, Math.ceil(deadline - started)))
  const signal = options.signal ? AbortSignal.any([options.signal, expiry]) : expiry
  const budget: BudgetState = { deadline, signal, requestSignal: options.signal, started, counts: { model: 0, search: 0, source: 0, dns: 0 }, requestedTokens: 0, actualTokens: 0, planning: false }
  return state.run(budget, async () => {
    let outcome: 'success' | 'error' = 'error'
    try {
      throwIfTimiBudgetExhausted()
      const result = await task()
      throwIfTimiBudgetExhausted()
      outcome = 'success'
      return result
    } finally {
      // Numeric counters only. No account IDs, model names, URLs, text, secrets,
      // provider payloads or internal reasoning. Actual cost requires pricing.
      if (process.env.TIMI_BUDGET_TELEMETRY === '1') console.info('[timi] budget', {
        durationMs: Date.now() - started, ...budget.counts, requestedTokens: budget.requestedTokens,
        actualTokens: budget.actualTokens, outcome,
      })
    }
  })
}

export function throwIfTimiBudgetExhausted(): void {
  const budget = state.getStore()
  if (!budget) return
  if (budget.requestSignal?.aborted) throw new TimiBudgetError('cancelled')
  if (budget.signal.aborted || Date.now() >= budget.deadline) throw new TimiBudgetError('deadline')
}

/** Starts a bounded external operation. Per-operation limits cannot extend the
 * absolute deadline; global counters are shared by fallback and retry paths. */
export function timiBudgetSignal(timeoutMs: number, kind?: Kind, tokens = 0): AbortSignal {
  throwIfTimiBudgetExhausted()
  const budget = state.getStore()
  const cap = Number.isFinite(timeoutMs) ? Math.max(1, Math.ceil(timeoutMs)) : 5_000
  if (!budget) return AbortSignal.timeout(Math.min(cap, 80_000))
  if (kind) {
    const maxRequested=budget.planning?MAX_PLANNING_REQUESTED_TOKENS:MAX_REQUESTED_TOKENS
    const maxActual=budget.planning?240_000:160_000
    if (budget.counts[kind] >= MAX_CALLS[kind] || (kind === 'model' && (budget.requestedTokens + tokens > maxRequested || budget.actualTokens >= maxActual))) throw new TimiBudgetError('limit')
    budget.counts[kind]++
    if (kind === 'model') budget.requestedTokens += Math.max(0, Math.floor(tokens))
  }
  return AbortSignal.any([budget.signal, AbortSignal.timeout(Math.max(1, Math.min(cap, Math.ceil(budget.deadline - Date.now()))))])
}

export function recordTimiTokenUsage(value: unknown): void {
  const budget = state.getStore()
  if (!budget || !value || typeof value !== 'object') return
  const total = (value as Record<string, unknown>).total_tokens
  if (typeof total === 'number' && Number.isFinite(total) && total >= 0 && total <= 1_000_000) budget.actualTokens += Math.floor(total)
}

/** The result of non-cancellable work such as DNS lookup is discarded on
 * abort. No next network request can start after that result arrives late. */
export function awaitTimiSignal<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve().then(() => { signal.throwIfAborted(); return task() }).then(value => {
      if (signal.aborted) reject(signal.reason)
      else resolve(value)
    }, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

export async function timiRetryDelay(ms: number): Promise<void> {
  throwIfTimiBudgetExhausted()
  const budget = state.getStore()
  const signal = budget?.signal
  await new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal?.reason) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, ms)
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
  }).catch(error => { throwIfTimiBudgetExhausted(); throw error })
  throwIfTimiBudgetExhausted()
}

/** Bound provider bytes while streaming (Content-Length isn't trustworthy).
 * Never log or retry malformed provider output as instructions. */
export async function readTimiResponseText(response: Response, signal: AbortSignal, limit = 200_000): Promise<string> {
  if (Number(response.headers.get('content-length') ?? 0) > limit) { void response.body?.cancel().catch(() => undefined); throw new RangeError('Provider response too large') }
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let out = '', length = 0
  try {
    for (;;) {
      const row = await awaitTimiSignal(signal, () => reader.read())
      if (row.done) break
      length += row.value.byteLength
      if (length > limit) throw new RangeError('Provider response too large')
      out += decoder.decode(row.value, { stream: true })
    }
    return out + decoder.decode()
  } finally {
    if (signal.aborted || length > limit) void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
