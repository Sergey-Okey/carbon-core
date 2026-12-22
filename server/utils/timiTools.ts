import { markTimiProgress } from './timiProgress'
import type { AiConfig } from './aiConfig'
import type { ChatMessage } from './aiProvider'
import { AiProviderError } from './aiProvider'
import { normalizeReply, type TimiAction } from './aiProtocol'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import { allowsGuideChanges, allowedGuideActions, safeGuideValue } from './timiGuide'
import { buildSearchBlock, readPages, searchWeb } from './aiSearch'

const str = { type: 'string' }
const horizon = { type: 'string', enum: ['day','week','month','year'] }
const strings = { type: 'array', items: str, maxItems: 5 }
const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
  type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } },
})

// Tools propose typed local actions. Only the authenticated route and client
// may authorize/apply them; read tools never accept arbitrary user IDs.
export const TIMI_TOOLS = [
  tool('decompose_goal', 'Строит дерево цели. Передай черновик этапов, только запись на доску требует прямой команды.', { goal_text: str, horizon, stages: { type: 'array', maxItems: 12, items: { type: 'object', properties: { title: str, tasks: { type: 'array', items: str, maxItems: 3 }, description: str, parent: { type: 'integer' } }, required: ['title'] } } }, ['goal_text','horizon']),
  tool('create_task', 'Предложить конкретную задачу на текущей доске', { title: str, horizon, date: str, time: str }, ['title','horizon']),
  tool('archive_task', 'Предложить архивирование одной открытой задачи из workspace', { task_id: str }, ['task_id']),
  tool('move_task', 'Перенести задачу на другой временной горизонт либо дату, не на чужую доску', { task_id: str, horizon, date: str, time: str }, ['task_id']),
  tool('create_board', 'Предложить новую доску, только на компьютере и если прямо попросили; имена друзей должны быть точными', { title: str, shared: { type: 'boolean' }, collaborators: strings }, ['title']),
  tool('get_life_profile', 'Получить только относящиеся к текущей просьбе разрешённые поля своего профиля', {}, []),
  tool('update_life_profile', 'Проверить возможность сохранения поля; изменение только по явной команде пользователя и с согласием', { field: str, value: str }, ['field','value']),
  tool('get_weather', 'Получить открытые сведения о погоде, если нужны для текущей цели', { city: str }, ['city']),
  tool('get_economic_snapshot', 'Получить открытые актуальные сведения об экономике региона, если нужны для текущей цели', { region: str }, ['region']),
  tool('get_conversation_memory', 'Получить уже найденные релевантные фрагменты прошлого разговора этого аккаунта', { query: str }, ['query']),
]

interface ToolContext {
  input: string
  snapshot: AiPromptWorkspaceSnapshot | null
  lifeProfile: string[]
  memory: string[]
  readOnly: boolean
}

type ModelCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
type AssistantToolMessage = { content?: string | null; reasoning_content?: string | null; tool_calls?: ModelCall[] }
type ToolResult = { result: unknown; action?: TimiAction }

function parsedArgs(raw: string): Record<string, unknown> | null {
  try {
    if (typeof raw !== 'string' || raw.length > 12_000) return null
    const object = JSON.parse(raw)
    return object && typeof object === 'object' && !Array.isArray(object) ? object : null
  } catch { return null }
}

function normalizedProposal(action: unknown, ctx: ToolContext): TimiAction | undefined {
  if (ctx.readOnly || !allowsGuideChanges(ctx.input)) return undefined
  const reply = normalizeReply(JSON.stringify({ message: 'Предложение', actions: [action] }))
  const proposed = allowedGuideActions(ctx.input, reply?.actions ?? [])[0]
  if (!proposed) return undefined
  if (proposed.kind === 'createBoard' && ctx.snapshot?.activeBoardOnly) return undefined
  if (['archiveTask','updateTask'].includes(proposed.kind) && !ctx.snapshot?.tasks?.some(task => task.id === proposed.payload.id)) return undefined
  return proposed
}

export async function executeTimiTool(call: ModelCall, ctx: ToolContext): Promise<ToolResult> {
  const args = parsedArgs(call.function.arguments)
  if (!args || !TIMI_TOOLS.some(tool => tool.function.name === call.function.name)) return { result: { error: 'Неизвестный или неверный инструмент' } }
  const taskType = typeof args.horizon === 'string' && ['day','week','month','year'].includes(args.horizon) ? 'TASK_' + args.horizon.toUpperCase() : undefined
  let proposal: unknown = null
  switch (call.function.name) {
    case 'decompose_goal':
      if (!Array.isArray(args.stages)) return { result: 'Планируй через GROW: цель, этапы, проверяемые задачи. До трёх активных на горизонт.' }
      proposal = { kind: 'createBoardPlan', payload: { horizon: args.horizon, stages: args.stages } }
      if (!allowsGuideChanges(ctx.input)) return { result: { draft: args.stages.slice(0, 12), note: 'Текстовый черновик. Не записан на доску.' } }
      break
    case 'create_task':
      if (!taskType) return { result: { error: 'Укажи горизонт' } }
      proposal = { kind: 'createTask', payload: { title: args.title, type: taskType, dueDate: args.date, dueTime: args.time } }
      break
    case 'archive_task':
      proposal = { kind: 'archiveTask', payload: { id: args.task_id } }
      break
    case 'move_task':
      proposal = { kind: 'updateTask', payload: { id: args.task_id, type: taskType, dueDate: args.date, dueTime: args.time } }
      break
    case 'create_board':
      proposal = { kind: 'createBoard', payload: { name: args.title, shared: args.shared, collaborators: args.collaborators } }
      break
    case 'get_life_profile':
      return { result: ctx.lifeProfile }
    case 'get_conversation_memory':
      return { result: ctx.memory }
    case 'update_life_profile':
      return { result: 'Модель не изменяет память. Пользователь управляет профилем отдельной текстовой командой; для чувствительных полей требуется отдельное согласие.' }
    case 'get_weather':
    case 'get_economic_snapshot': {
      const weather = call.function.name === 'get_weather'
      if (!(weather ? /(?:погод|поезд|праздник|пикник|прогул|дожд|снег)/iu : /(?:эконом|инфляц|курс|ставк|бизнес|бюджет|рынок)/iu).test(ctx.input)) return { result: 'Внешний контекст не связан с запросом' }
      const city = safeGuideValue('city', String(weather ? args.city ?? '' : args.region ?? ''))
      if (!city) return { result: 'Нужен безопасный публичный город или регион' }
      const query = weather ? 'прогноз погоды сегодня и на неделю ' + city : 'официальные ключевая ставка инфляция курсы валют ' + city
      const results = await searchWeb(query).catch(() => [])
      return { result: buildSearchBlock(query, results, await readPages(results).catch(() => [])) }
    }
  }
  const action = normalizedProposal(proposal, ctx)
  return action ? { result: { proposed: action, applied: false }, action } : { result: { error: 'Нет прямого разрешения, данных или доступного действия. Ничего не изменено.' } }
}

export function acceptsNativeTools(config: AiConfig) {
  return process.env.AI_NATIVE_TOOLS === '1' && (config.transport === 'deepseek' || config.transport === 'polza' && config.model.startsWith('deepseek/'))
}

export async function requestTimiTools(config: AiConfig, messages: ChatMessage[], maxTokens: number, ctx: ToolContext) {
  async function call(input: unknown[], useTools: boolean): Promise<AssistantToolMessage> {
    markTimiProgress('model')
    const response = await fetch(config.baseUrl + '/chat/completions', {
      method: 'POST', headers: { authorization: 'Bearer ' + config.apiKey, 'content-type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(config.timeoutMs),
      body: JSON.stringify({
        model: config.model, messages: input, max_tokens: Math.min(maxTokens, 8000),
        ...(config.transport === 'polza' ? { reasoning: { enabled: config.thinking === true } } : { thinking: { type: config.thinking ? 'enabled' : 'disabled' } }),
        ...(useTools ? { tools: TIMI_TOOLS, tool_choice: 'auto' } : { tools: TIMI_TOOLS, tool_choice: 'none', response_format: { type: 'json_object' } }),
      }),
    })
    if (!response.ok) throw new AiProviderError(response.status === 402 ? 'Лимит расходов модели исчерпан. Попробуй позже.' : 'Модель не ответила.', response.status === 402 ? 503 : 502)
    const raw = await response.text()
    if (raw.length > 200_000) throw new AiProviderError('Ответ модели слишком большой.', 502)
    const choice = JSON.parse(raw).choices?.[0]
    if (!choice?.message || choice.finish_reason === 'length') throw new AiProviderError('Ответ модели не завершён.', 502)
    return choice.message as AssistantToolMessage
  }
  const first = await call(messages, true)
  if (!first.tool_calls?.length) {
    if (typeof first.content !== 'string' || !first.content.trim()) throw new AiProviderError('Модель не ответила.', 502)
    return { raw: first.content, proposals: [] as TimiAction[] }
  }
  if (!Array.isArray(first.tool_calls) || first.tool_calls.length > 4 || first.tool_calls.some(call => call?.type !== 'function' || typeof call.id !== 'string' || typeof call.function?.name !== 'string')) throw new AiProviderError('Слишком много или некорректный формат инструментов.', 502)
  const outputs: unknown[] = []
  const proposals: TimiAction[] = []
  let external = 0
  for (const invocation of first.tool_calls) {
    markTimiProgress('tools')
    const externalTool = ['get_weather','get_economic_snapshot'].includes(invocation.function.name)
    const result = externalTool && ++external > 1 ? { result: 'Лимит внешних запросов' } : await executeTimiTool(invocation, ctx)
    if (result.action) proposals.push(result.action)
    outputs.push({ role: 'tool', tool_call_id: invocation.id, content: JSON.stringify(result.result).slice(0, 16_000) })
  }
  const final = await call([...messages, { role: 'assistant', content: first.content ?? null, tool_calls: first.tool_calls, ...(typeof first.reasoning_content === 'string' ? { reasoning_content: first.reasoning_content } : {}) }, ...outputs, { role: 'system', content: 'Дай полезный окончательный ответ строго в исходном JSON-формате. Вызовы предложили действия, но ничего не применили.' }], false)
  if (typeof final.content !== 'string' || !final.content.trim() || final.tool_calls?.length) throw new AiProviderError('Модель не завершила ответ.', 502)
  return { raw: final.content, proposals }
}
