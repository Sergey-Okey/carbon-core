import { markTimiProgress, type TimiWorkPhase } from './timiProgress'
import type { AiConfig } from './aiConfig'
import type { ChatMessage } from './aiProvider'
import { AiProviderError, timiCompletionParams } from './aiProvider'
import { normalizeReply, type TimiAction } from './aiProtocol'
import { TIMI_RESULT_INSTRUCTION, type AiPromptWorkspaceSnapshot } from './aiPrompt'
import { parseTimiResult, timiResultTool, type ResultKind } from './timiResult'
import { allowsGuideChanges, allowedGuideActions, safeGuideValue } from './timiGuide'
import { collectTimiSearch, publicSearchQuery, refinedPublicSearchQuery, timiWebMode, type TimiSearchEvidence } from './aiSearch'
import { TIMI_OPTION_ICON_IDS } from '../../shared/timiOptionIcons'

const str = { type: 'string' }
const horizon = { type: 'string', enum: ['day','week','month','year'] }
const strings = { type: 'array', items: str, maxItems: 5 }
const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
  type: 'function', function: { name, description, parameters: { type: 'object', properties: {
    ...properties,
    progress_label: { type: 'string', description: 'Короткая публичная подпись работы именно этого инструмента в настоящем времени от первого лица (до 75 знаков, без личных данных, скрытых рассуждений и заявлений об успехе). Например «Ищу свежие материалы» для поиска, «Готовлю задачи на неделю» для предложения задач.' },
    progress_icon: { type: 'string', enum: [...TIMI_OPTION_ICON_IDS], description: 'Подходящая по смыслу иконка текущей работы.' },
  }, required: [...required, 'progress_label', 'progress_icon'], additionalProperties: false } },
})

// Tools propose typed local actions. Only the authenticated route and client
// may authorize/apply them; read tools never accept arbitrary user IDs.
export const TIMI_TOOLS = [
  tool('decompose_goal', 'Строит дерево цели. Передай черновик этапов, только запись на доску требует прямой команды.', { goal_text: str, horizon, stages: { type: 'array', maxItems: 12, items: { type: 'object', properties: { title: str, tasks: { type: 'array', items: str, maxItems: 3 }, description: str, parent: { type: 'integer' } }, required: ['title'] } } }, ['goal_text','horizon']),
  tool('create_task', 'Предложить конкретную задачу на текущей доске', { title: str, horizon, date: str, time: str }, ['title','horizon']),
  tool('create_habit', 'Создать ежедневную привычку, не разовую задачу', { title: str }, ['title']),
  tool('update_board', 'Переименовать одну явно выбранную доступную доску по точному id', { board_id: str, name: str }, ['board_id','name']),
  tool('delete_board', 'Предложить удаление одной явно указанной личной доски; сервер запросит отдельное подтверждение', { board_id: str }, ['board_id']),
  tool('delete_task', 'Удалить одну личную задачу или привычку по точному ID из workspace, с возможностью восстановления из корзины', { task_id: str }, ['task_id']),
  tool('delete_tasks', 'Предложить массовое удаление только по прямой просьбе; привычки исключаются по умолчанию. При просьбе удалить все привычки применяется только к ним. Требуется подтверждение', {}, []),
  tool('reset_analytics', 'Предложить сброс личной истории выполнений, уровней и очков лиги; выполненные задачи снова откроются. Требует отдельного подтверждения', {}, []),
  tool('complete_task', 'Отметить выполненной одну задачу или сегодняшнюю привычку по точному ID', { task_id: str }, ['task_id']),
  tool('update_task', 'Переименовать или изменить срок задачи, переименовать привычку по точному ID', { task_id: str, title: str, horizon, date: str, time: str }, ['task_id']),
  tool('create_branch', 'Создать ветку на текущей доске только по прямой просьбе', { title: str }, ['title']),
  tool('update_branch', 'Переименовать ветку текущей доски по точному ID', { branch_id: str, name: str }, ['branch_id','name']),
  tool('move_branch_to_board', 'Перенести ветку со связанными этапами на другую личную доску по точным ID; потребуется подтверждение', { branch_id: str, target_board_id: str }, ['branch_id','target_board_id']),
  tool('delete_branch', 'Удалить пустую ветку или отсоединить ветку с этапами; потребуется подтверждение', { branch_id: str }, ['branch_id']),
  tool('create_milestone', 'Создать этап в указанной ветке текущей доски; необязательные задачи этапа', { title: str, branch: str, tasks: strings }, ['title','branch']),
  tool('update_milestone', 'Переименовать или обновить описание этапа на текущей доске по точному ID', { stage_id: str, name: str, description: str }, ['stage_id']),
  tool('move_milestone', 'Переместить этап между ветками текущей доски по точным ID', { stage_id: str, branch: str }, ['stage_id','branch']),
  tool('delete_milestone', 'Удалить этап текущей доски по точному ID', { stage_id: str }, ['stage_id']),
  tool('add_stage_tasks', 'Добавить задачи указанному этапу текущей доски', { stage_id: str, tasks: strings }, ['stage_id','tasks']),
  tool('link_stages', 'Связать два этапа текущей доски по точным ID', { from: str, to: str }, ['from','to']),
  tool('restore_task', 'Восстановить из корзины личную задачу или привычку по точному ID из deletedTasks', { task_id: str }, ['task_id']),
  tool('unarchive_task', 'Вернуть личную задачу из архива с необязательным новым горизонтом', { task_id: str, horizon }, ['task_id']),
  tool('reopen_task', 'Вернуть завершённую личную задачу в работу', { task_id: str }, ['task_id']),
  tool('archive_task', 'Предложить архивирование одной открытой задачи из workspace', { task_id: str }, ['task_id']),
  tool('move_task', 'Перенести задачу на другой временной горизонт либо дату, не на чужую доску', { task_id: str, horizon, date: str, time: str }, ['task_id']),
  tool('create_board', 'Предложить новую доску, только на компьютере и если прямо попросили; имена друзей должны быть точными', { title: str, shared: { type: 'boolean' }, collaborators: strings }, ['title']),
  tool('get_life_profile', 'Получить только относящиеся к текущей просьбе разрешённые поля своего профиля', {}, []),
  tool('update_life_profile', 'Проверить возможность сохранения поля; изменение только по явной команде пользователя и с согласием', { field: str, value: str }, ['field','value']),
  tool('search_web', 'Поиск публичных фактов и реальных страниц по текущему запросу до ответа. Не передавай личную информацию, историю или содержимое доски.', { query: str }, ['query']),
  tool('search_images', 'Найти изображения и страницы файлов в Wikimedia Commons по текущей публичной просьбе пользователя.', { query: str }, ['query']),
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
  externalAlreadyUsed?: boolean
}

type ModelCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
type AssistantToolMessage = { content?: string | null; reasoning_content?: string | null; tool_calls?: ModelCall[] }
type ToolResult = { result: unknown; action?: TimiAction; search?: TimiSearchEvidence }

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
  if (['createBoard','deleteBoard'].includes(proposed.kind) && ctx.snapshot?.activeBoardOnly) return undefined
  if (['archiveTask','updateTask','deleteTask','completeTask'].includes(proposed.kind) &&
      ![...(ctx.snapshot?.tasks ?? []), ...(ctx.snapshot?.habits ?? [])].some(task => task.id === proposed.payload.id)) return undefined
  return proposed
}

export async function executeTimiTool(call: ModelCall, ctx: ToolContext): Promise<ToolResult> {
  const args = parsedArgs(call.function.arguments)
  if (!args || !TIMI_TOOLS.some(tool => tool.function.name === call.function.name)) return { result: { error: 'Неизвестный или неверный инструмент' } }
  const taskProgress = (phase: 'tools' | 'search', subject?: RegExp) => {
    const label = typeof args.progress_label === 'string' && (!subject || subject.test(args.progress_label)) ? args.progress_label : undefined
    markTimiProgress(phase, { label, icon: args.progress_icon })
  }
  const toolSubjects: Record<string, RegExp> = {
    decompose_goal: /цел|план|этап|задач/iu, create_task: /задач|дел|список/iu,
    create_habit: /привыч|повтор|ритм/iu, update_board: /доск|назван/iu, delete_board: /доск|удален/iu,
    delete_task: /задач|привыч|удален/iu, delete_tasks: /задач|удален|список/iu,
    reset_analytics: /аналитик|статистик|сброс/iu, complete_task: /задач|привыч|отмет/iu,
    update_task: /задач|привыч|срок|назван/iu, create_branch: /ветк/iu, update_branch: /ветк|назван/iu,
    delete_branch: /ветк|удален/iu, move_branch_to_board: /ветк|доск|перенос/iu, create_milestone: /этап|план/iu, update_milestone: /этап|план/iu,
    move_milestone: /этап|перенос|ветк/iu, delete_milestone: /этап|удален/iu, add_stage_tasks: /этап|задач/iu, link_stages: /этап|связ/iu,
    restore_task: /корзин|задач|восстанов/iu, unarchive_task: /архив|задач/iu, reopen_task: /задач|работ/iu,
    archive_task: /архив|задач/iu, move_task: /срок|задач|дат|перенос/iu, create_board: /доск|проект/iu,
    get_life_profile: /профил|предпочтен|контекст/iu, update_life_profile: /профил|предпочтен|поле/iu,
    get_conversation_memory: /контекст|истори|разговор|предыдущ/iu,
  }
  if (toolSubjects[call.function.name]) taskProgress('tools', toolSubjects[call.function.name])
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
    case 'create_habit':
      proposal = { kind: 'createHabit', payload: { title: args.title, frequency:'daily' } }
      break
    case 'update_board':
      proposal = { kind:'updateBoard', payload:{id:args.board_id,name:args.name} }
      break
    case 'delete_board':
      proposal = { kind:'deleteBoard', payload:{id:args.board_id} }
      break
    case 'delete_task':
      proposal = { kind: 'deleteTask', payload: { id: args.task_id } }; break
    case 'delete_tasks':
      proposal = { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT'] } }; break
    case 'reset_analytics':
      proposal = { kind: 'resetAnalytics', payload: { scope: 'completion' } }; break
    case 'complete_task':
      proposal = { kind: 'completeTask', payload: { id: args.task_id } }; break
    case 'update_task':
      proposal = { kind: 'updateTask', payload: { id: args.task_id, newTitle: args.title, type: taskType, dueDate: args.date, dueTime: args.time } }; break
    case 'create_branch':
      proposal = { kind: 'createBranch', payload: { title: args.title } }; break
    case 'update_branch':
      proposal = { kind: 'updateBranch', payload: { id: args.branch_id, name: args.name } }; break
    case 'move_branch_to_board':
      proposal = { kind: 'moveBranchToBoard', payload: { id: args.branch_id, targetBoardId: args.target_board_id } }; break
    case 'delete_branch':
      proposal = { kind: 'deleteBranch', payload: { id: args.branch_id } }; break
    case 'create_milestone':
      proposal = { kind: 'createMilestone', payload: { title: args.title, branch: args.branch, tasks: args.tasks } }; break
    case 'update_milestone':
      proposal = { kind: 'updateMilestone', payload: { id: args.stage_id, name: args.name, description: args.description } }; break
    case 'move_milestone':
      proposal = { kind: 'moveMilestone', payload: { id: args.stage_id, branch: args.branch } }; break
    case 'delete_milestone':
      proposal = { kind: 'deleteMilestone', payload: { id: args.stage_id } }; break
    case 'add_stage_tasks':
      proposal = { kind: 'addStageTasks', payload: { id: args.stage_id, tasks: args.tasks } }; break
    case 'link_stages':
      proposal = { kind: 'linkStages', payload: { from: args.from, to: args.to } }; break
    case 'restore_task':
      proposal = { kind: 'restoreTask', payload: { id: args.task_id } }; break
    case 'unarchive_task':
      proposal = { kind: 'unarchiveTask', payload: { id: args.task_id, type: taskType } }; break
    case 'reopen_task':
      proposal = { kind: 'reopenTask', payload: { id: args.task_id } }; break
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
    case 'search_web':
    case 'search_images': {
      const images = call.function.name === 'search_images'
      if (images && timiWebMode(ctx.input) !== 'images') return { result: 'Пользователь не просил искать изображения. Не добавляй их автоматически.' }
      const query = refinedPublicSearchQuery(ctx.input, args.query, images)
      if (!query) return { result: 'Не определён публичный поисковый запрос без личных сведений. Уточни тему.' }
      // Permit only words from the current public text, never from memory or workspace.
      taskProgress('search')
      const evidence = await collectTimiSearch(query, images ? 'images' : 'web')
      return { result: evidence.block, search: evidence }
    }
    case 'get_weather':
    case 'get_economic_snapshot': {
      const weather = call.function.name === 'get_weather'
      if (!(weather ? /(?:погод|поезд|праздник|пикник|прогул|дожд|снег)/iu : /(?:эконом|инфляц|курс|ставк|бизнес|бюджет|рынок)/iu).test(ctx.input)) return { result: 'Внешний контекст не связан с запросом' }
      const city = safeGuideValue('city', String(weather ? args.city ?? '' : args.region ?? ''))
      if (!city) return { result: 'Нужен безопасный публичный город или регион' }
      if (!publicSearchQuery(ctx.input)) return { result: 'Нужен безопасный публичный запрос без личных сведений' }
      if (!ctx.input.toLocaleLowerCase().includes(city.toLocaleLowerCase())) return { result: 'Уточни город или регион в текущем запросе' }
      const query = weather ? 'прогноз погоды сегодня и на неделю ' + city : 'официальные ключевая ставка инфляция курсы валют ' + city
      taskProgress('search', weather ? /погод|прогноз|температур/iu : /эконом|курс|ставк|цен|инфляц/iu)
      const evidence = await collectTimiSearch(query)
      return { result: evidence.block, search: evidence }
    }
  }
  const action = normalizedProposal(proposal, ctx)
  return action ? { result: { proposed: action, applied: false }, action } : { result: { error: 'Нет прямого разрешения, данных или доступного действия. Ничего не изменено.' } }
}

export function acceptsNativeTools(config: AiConfig) {
  return process.env.AI_NATIVE_TOOLS !== '0' && (config.transport === 'deepseek' ||
    (config.transport === 'polza' && /^(deepseek|openai)\//.test(config.model)))
}

export function incompleteTimiResponse() {
  const error = new AiProviderError('Не удалось получить ответ целиком. Попробуй ещё раз.', 502)
  error.emptyResponse = true
  return error
}

async function call(config: AiConfig, input: unknown[], maxTokens: number, mode: 'auto' | 'none' | 'result', phase: TimiWorkPhase = 'model'): Promise<AssistantToolMessage> {
  markTimiProgress(phase)
  // Named tool_choice requires non-thinking mode on DeepSeek. The reasoning
  // pass runs separately. Only the direct DeepSeek API uses the beta URL.
  const strict = mode === 'result'
  const baseUrl = strict && config.transport === 'deepseek' ? 'https://api.deepseek.com/beta' : config.baseUrl
  const params = strict
    ? { tools: [timiResultTool], tool_choice: { type: 'function', function: { name: timiResultTool.function.name } } }
    : mode === 'auto' ? { tools: TIMI_TOOLS, tool_choice: 'auto' }
      : { tools: TIMI_TOOLS, tool_choice: 'none', response_format: { type: 'json_object' } }
  try {
    const response = await fetch(baseUrl + '/chat/completions', {
      method: 'POST', headers: { authorization: 'Bearer ' + config.apiKey, 'content-type': 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(config.timeoutMs),
      body: JSON.stringify({
        model: config.model, messages: input,
        ...timiCompletionParams(config, Math.min(maxTokens, 8000)),
        ...params,
      }),
    })
    if (response.status === 401 || response.status === 403) throw new AiProviderError('Агент не настроен на сервере.', 503)
    if (response.status === 429) throw new AiProviderError('Модель перегружена, попробуй через минуту.', 429)
    if (!response.ok) throw new AiProviderError(response.status === 402 ? 'Лимит расходов модели исчерпан. Попробуй позже.' : 'Модель не ответила.', response.status === 402 ? 503 : 502)
    const raw = await response.text()
    if (raw.length > 200_000) throw new AiProviderError('Ответ модели слишком большой.', 502)
    const choice = JSON.parse(raw)?.choices?.[0]
    if (!choice?.message || choice.finish_reason === 'length' || (strict && choice.finish_reason !== 'tool_calls')) {
      throw incompleteTimiResponse()
    }
    return choice.message as AssistantToolMessage
  } catch (error) {
    if (error instanceof AiProviderError) throw error
    if (error instanceof SyntaxError || (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))) throw incompleteTimiResponse()
    throw new AiProviderError('Не удалось связаться с моделью.', 502)
  }
}

export async function requestTimiResult(config: AiConfig, messages: ChatMessage[], maxTokens: number, kind: ResultKind, voice: boolean, materialize = false) {
  const finalConfig = config.transport === 'openai-gpt5' ? config : { ...config, thinking: false, reasoningEffort: 'none' as const }
  const input = [...messages, { role: 'system', content: TIMI_RESULT_INSTRUCTION + '\nresult_kind=' + kind }]
  const answer = await call(finalConfig, input, maxTokens, 'result', kind === 'options' ? 'model' : 'plan')
  const calls = answer.tool_calls
  if (!Array.isArray(calls) || calls.length !== 1 || calls[0]?.type !== 'function' ||
    calls[0]?.function?.name !== timiResultTool.function.name) throw incompleteTimiResponse()
  const raw = parseTimiResult(calls[0].function.arguments, kind, voice, materialize)
  if (!raw) throw incompleteTimiResponse()
  return raw
}

export async function requestTimiTools(config: AiConfig, messages: ChatMessage[], maxTokens: number, ctx: ToolContext) {
  const first = await call(config, messages, maxTokens, 'auto')
  if (!first.tool_calls?.length) {
    if (typeof first.content !== 'string' || !first.content.trim()) throw incompleteTimiResponse()
    return { raw: first.content, proposals: [] as TimiAction[], search: null as TimiSearchEvidence | null }
  }
  if (!Array.isArray(first.tool_calls) || first.tool_calls.length > 4 || first.tool_calls.some(call => call?.type !== 'function' || typeof call.id !== 'string' || typeof call.function?.name !== 'string')) throw new AiProviderError('Слишком много или некорректный формат инструментов.', 502)
  const outputs: unknown[] = []
  const proposals: TimiAction[] = []
  let external = ctx.externalAlreadyUsed ? 1 : 0
  let search: TimiSearchEvidence | null = null
  for (const invocation of first.tool_calls) {
    markTimiProgress('tools')
    const externalTool = ['get_weather','get_economic_snapshot','search_web','search_images'].includes(invocation.function.name)
    const result = externalTool && ++external > 1 ? { result: 'Лимит внешних запросов' } : await executeTimiTool(invocation, ctx)
    if (result.action) proposals.push(result.action)
    if ('search' in result && result.search) search = result.search
    outputs.push({ role: 'tool', tool_call_id: invocation.id, content: JSON.stringify(result.result).slice(0, 16_000) })
  }
  const deepseek = config.transport === 'deepseek' || config.model.startsWith('deepseek/')
  const final = await call(config, [...messages, {
    role: 'assistant', content: first.content ?? null, tool_calls: first.tool_calls,
    ...(deepseek && typeof first.reasoning_content === 'string' ? { reasoning_content: first.reasoning_content } : {}),
  }, ...outputs, { role: 'system', content: 'Дай полезный окончательный ответ строго в исходном JSON-формате. Вызовы предложили действия, но ничего не применили.' }], maxTokens, 'none')
  if (typeof final.content !== 'string' || !final.content.trim() || final.tool_calls?.length) throw incompleteTimiResponse()
  return { raw: final.content, proposals, search }
}
