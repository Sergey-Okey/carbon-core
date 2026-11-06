import { createJiti } from 'jiti'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const jiti = createJiti(import.meta.url, { alias: { '~': root } })

const [
  { buildAiContext, compactAiContext },
  { extractJsonObject, parseAiResponse, parseAiTextResponse, remainingSlots },
  { containsSecretPayload, isSecretKey },
  { runLocalAgent },
  {
    POLLINATIONS_ANON_MODEL,
    POLLINATIONS_ORIGIN,
    buildPollinationsGetUrl,
    buildPollinationsPrompt,
    isPollinationsFailurePayload,
    runPollinationsAgent,
  },
  { linksFromApplyResults, linksFromQuotedTitles, stripPublicFallbackNotice, userFacingAiError },
] = await Promise.all([
  jiti.import('../utils/ai/context.ts'),
  jiti.import('../utils/ai/operations.ts'),
  jiti.import('../utils/ai/secrets.ts'),
  jiti.import('../utils/ai/localAgent.ts'),
  jiti.import('../utils/ai/pollinations.ts'),
  jiti.import('../utils/ai/chat.ts'),
])

test('secret detector blocks passwords, tokens, and email fields', () => {
  assert.equal(isSecretKey('password'), true)
  assert.equal(isSecretKey('passwordHash'), true)
  assert.equal(isSecretKey('email'), true)
  assert.equal(isSecretKey('smtpPassword'), true)
  assert.equal(isSecretKey('title'), false)
  assert.equal(isSecretKey('displayName'), false)
  assert.equal(
    containsSecretPayload({
      operations: [{ op: 'updateProfile', password: 'secret' }],
    }),
    true
  )
})

test('AI context drops confidential fields and keeps workspace facts', () => {
  const stripped = buildAiContext({
    password: 'hunter2',
    email: 'hidden@example.com',
    avatar: 'https://example.com/a.png',
    tasks: [{ id: '1', title: 'Read', type: 'HABIT' }],
  })
  assert.equal(stripped.tasks[0].title, 'Read')
  assert.equal(JSON.stringify(stripped).includes('hunter2'), false)
  assert.equal(JSON.stringify(stripped).includes('hidden@example.com'), false)

  const context = buildAiContext({
    today: '2026-08-25',
    tasks: [
      { id: 't1', title: 'Write post', type: 'TASK_DAY', done: false, tagIds: [] },
      { id: 't2', title: 'Write post 2', type: 'TASK_DAY', done: false, tagIds: [] },
      { id: 'h1', title: 'Run', type: 'HABIT', done: false, tags: [{ name: 'body' }] },
    ],
    branches: [
      {
        id: 'b1',
        displayName: 'Body',
        icon: 'dumbbell',
        milestones: [{ id: 'm1', name: 'Base', status: 'active', taskIds: ['h1'] }],
      },
    ],
    progress: { name: 'Serge', bio: 'Builder', level: 3, league: 'Серебро', leaguePoints: 1200 },
    memory: [{ at: Date.now(), request: 'Plan week', message: 'Done', applied: ['Ветка'] }],
  })

  assert.equal(context.today, '2026-08-25')
  assert.equal(context.slots.TASK_DAY.remaining, 1)
  assert.equal(context.slots.HABIT.remaining, null)
  assert.equal(context.tasks.length, 3)
  assert.equal(context.branches[0].milestones[0].name, 'Base')
  assert.equal(context.progress.email, undefined)
  assert.equal(context.progress.name, 'Serge')
  assert.equal(JSON.stringify(context).includes('hunter2'), false)
  assert.equal(JSON.stringify(context).includes('password'), false)
})

test('AI response parser keeps valid ops, sorts creates first, and rejects secrets', () => {
  const parsed = parseAiResponse({
    message: 'Разложил цель на ветку и задачи',
    operations: [
      { op: 'createTask', ref: '$t1', title: 'Сценарий', type: 'TASK_WEEK' },
      { op: 'createBranch', ref: '$b1', displayName: 'Канал', icon: 'rocket' },
      { op: 'linkTask', taskId: '$t1', branchId: '$b1' },
      { op: 'unknownOp', title: 'nope' },
      { op: 'createTask', title: '', type: 'TASK_DAY' },
    ],
  })

  assert.equal(parsed.operations[0].op, 'createBranch')
  assert.equal(parsed.operations[1].op, 'createTask')
  assert.equal(parsed.operations[2].op, 'linkTask')
  assert.equal(parsed.operations.length, 3)
  assert.equal(remainingSlots(buildAiContext({}), 'TASK_DAY'), 3)

  const stripped = parseAiResponse({
    message: 'ok',
    password: 'nope',
    operations: [{ op: 'updateProfile', name: 'X', password: 'nope' }],
  })
  assert.equal(stripped.message, 'ok')
  assert.equal(stripped.operations.length, 0)
  assert.equal(JSON.stringify(stripped).includes('nope'), false)
})

test('local agent plans, briefs, and adds habits without a cloud model', () => {
  const empty = buildAiContext({ today: '2026-08-25' })
  const planned = runLocalAgent('Разложи запуск канала', empty)
  assert.equal(planned.operations.some((item) => item.op === 'createBranch'), true)
  assert.equal(planned.operations.filter((item) => item.op === 'createMilestone').length, 3)
  assert.equal(planned.operations.some((item) => item.op === 'createTask' && item.type === 'HABIT'), true)
  assert.match(planned.message, /канал/i)
  assert.match(planned.message, /«Старт»/)
  assert.match(planned.message, /«Основной ход»/)

  const habit = runLocalAgent('Добавь привычку читать 20 минут', empty)
  assert.deepEqual(
    habit.operations.filter((item) => item.op === 'createTask').map((item) => [item.type, item.title]),
    [['HABIT', 'читать 20 минут']]
  )

  const briefing = runLocalAgent(
    'Что делать сегодня?',
    buildAiContext({
      today: '2026-08-25',
      tasks: [
        { id: 't1', title: 'Написать пост', type: 'TASK_DAY', done: false, targetDate: '2026-08-25' },
        { id: 'h1', title: 'Пробежка', type: 'HABIT', done: false },
      ],
    })
  )
  assert.equal(briefing.operations.length, 0)
  assert.match(briefing.message, /Написать пост/)
  assert.match(briefing.message, /Пробежка/)

  const hello = runLocalAgent('Привет', empty)
  assert.equal(hello.operations.length, 0)
  assert.match(hello.message, /привычку|задачу/i)

  const dayTask = runLocalAgent('Добавь задачу купить молоко', empty)
  assert.deepEqual(
    dayTask.operations.filter((item) => item.op === 'createTask').map((item) => [item.type, item.title]),
    [['TASK_DAY', 'купить молоко']]
  )

  const duplicate = runLocalAgent(
    'Добавь привычку читать 20 минут',
    buildAiContext({
      today: '2026-08-25',
      tasks: [{ id: 'h1', title: 'читать 20 минут', type: 'HABIT', done: false }],
    })
  )
  assert.equal(duplicate.operations.length, 0)
  assert.match(duplicate.message, /уже есть/)
})

test('local agent creates a separate board before planning a move', () => {
  const context = buildAiContext({
    today: '2026-09-22',
    board: { id: 'current', name: 'Текущая', shared: false, writable: true },
    boards: [
      {
        id: 'current',
        name: 'Текущая',
        icon: 'folder-kanban',
        shared: false,
        writable: true,
        branchCount: 0,
      },
    ],
  })
  const planned = runLocalAgent('Создай отдельную доску для переезда', context)
  assert.equal(planned.operations[0]?.op, 'createBoard')
  assert.equal(planned.operations[1]?.op, 'createBranch')
  assert.equal(planned.operations.filter((item) => item.op === 'createMilestone').length, 5)
  assert.match(planned.message, /отдельную доску/i)
  assert.match(planned.message, /Оформление документов/)
})

test('AI parser extracts JSON from model text and compact context drops bulky fields', () => {
  const fenced = extractJsonObject('Sure.\n```json\n{"message":"Ок","operations":[]}\n```')
  assert.equal(fenced?.message, 'Ок')
  const parsed = parseAiTextResponse(
    'Вот план:\n{"message":"Добавил привычку","operations":[{"op":"createTask","title":"Читать","type":"HABIT"}]}'
  )
  assert.equal(parsed.operations[0]?.op, 'createTask')
  assert.equal(isPollinationsFailurePayload('{"error":"402 Payment Required","status":402}'), true)
  assert.equal(isPollinationsFailurePayload('{"message":"Ок","operations":[]}'), false)

  const compact = compactAiContext(
    buildAiContext({
      tasks: Array.from({ length: 8 }, (_, index) => ({
        id: `t${index}`,
        title: `Task ${index}`,
        type: 'HABIT',
        description: 'long text that should not ship to the public URL',
      })),
    })
  )
  assert.equal(JSON.stringify(compact).includes('long text'), false)
})

test('compact context exposes edges, branch colours, and the trash for the model', () => {
  const compact = compactAiContext(
    buildAiContext({
      today: '2026-08-25',
      tasks: [{ id: 't1', title: 'Созвон', type: 'TASK_DAY', done: false }],
      deletedTasks: [{ id: 'd1', title: 'Отчёт', type: 'TASK_DAY' }],
      branches: [
        {
          id: 'b1',
          displayName: 'Тело',
          icon: 'heart',
          markerColor: '#3b82f6',
          taskIds: ['t1'],
          milestones: [{ id: 'm1', name: 'Сон', status: 'active', taskIds: ['t1'] }],
        },
      ],
      edges: [{ id: 'e1', source: 'b1', target: 'm1' }],
      tags: [{ id: 'g1', name: 'здоровье', branchId: 'b1' }],
    })
  )

  assert.deepEqual(compact.edges, [{ id: 'e1', source: 'b1', target: 'm1' }])
  assert.equal(compact.branches[0].markerColor, '#3b82f6')
  assert.equal(compact.branches[0].icon, 'heart')
  assert.deepEqual(compact.branches[0].milestones[0].taskIds, ['t1'])
  assert.deepEqual(compact.deletedTasks, [{ id: 'd1', title: 'Отчёт' }])
  assert.equal(compact.tags[0].branchId, 'b1')
})

test('operation parser accepts model wording for colours, ids, and settings', () => {
  const parsed = parseAiResponse({
    message: 'Готово',
    operations: [
      { op: 'updateBranch', id: 'b1', color: 'красный' },
      { op: 'updateBranch', branchId: 'b2', name: 'Продукт 2.0' },
      { op: 'deleteTask', taskId: 't1' },
      { op: 'disconnectNodes', id: 'e1' },
      { op: 'connectNodes', source: 'b1', target: 'm1' },
      { op: 'createTask', name: 'Читать', type: 'habit' },
      { op: 'updateSettings', themeMode: 'light' },
    ],
  })
  const byOp = (op) => parsed.operations.filter((item) => item.op === op)

  assert.equal(byOp('updateBranch')[0].markerColor, '#ef4444')
  assert.equal(byOp('updateBranch')[1].displayName, 'Продукт 2.0')
  assert.equal(byOp('deleteTask')[0].id, 't1')
  assert.equal(byOp('disconnectNodes')[0].edgeId, 'e1')
  assert.deepEqual(
    [byOp('connectNodes')[0].sourceId, byOp('connectNodes')[0].targetId],
    ['b1', 'm1']
  )
  assert.equal(byOp('createTask')[0].type, 'HABIT')
  assert.equal(byOp('updateSettings')[0].values.themeMode, 'light')

  
  const junk = parseAiResponse({
    message: 'Готово',
    operations: [{ op: 'updateBranch', id: 'b1', markerColor: 'ярко-переливающийся' }],
  })
  assert.equal(junk.operations[0].markerColor, undefined)
})

test('chat copy strips fallback notice and turns titles into workspace links', () => {
  assert.equal(
    stripPublicFallbackNotice('Публичная модель недоступна, сработал встроенный агент. Добавил привычку.'),
    'Добавил привычку.'
  )
  assert.equal(
    stripPublicFallbackNotice('OpenRouter is not configured. Добавил привычку.'),
    'Добавил привычку.'
  )
  // Тикет: 15 минут — честное окно из act.post.ts
  // (enforceRateLimit 'ai-act', 20, 15 * 60 * 1000), а не «подряд»;
  // порог 400 — trim().length > 1 в панели, а не «пара слов».
  assert.equal(userFacingAiError(429), 'Слишком много запросов. Подожди 15 минут.')
  assert.equal(userFacingAiError(400), 'Напиши чуть подробнее.')
  assert.doesNotMatch(userFacingAiError(429), /подряд/)
  assert.doesNotMatch(userFacingAiError(400), /пару слов/)
  assert.equal(userFacingAiError(502), 'Не вышло ответить.')
  assert.doesNotMatch(userFacingAiError(503), /OpenRouter|ключ|Pollinations|API/)
  const links = linksFromQuotedTitles('Сегодня: «Написать пост» и этап «Старт»', {
    tasks: [{ id: 't1', title: 'Написать пост' }],
    branches: [{ id: 'b1', displayName: 'Канал', milestones: [{ id: 'm1', name: 'Старт' }] }],
  })
  assert.deepEqual(
    links.map((item) => [item.kind, item.id]),
    [
      ['task', 't1'],
      ['milestone', 'm1'],
    ]
  )
  assert.deepEqual(
    linksFromApplyResults([
      { op: 'createBranch', ok: true, detail: 'Ветка', entity: { kind: 'branch', id: 'b1', label: 'Канал' } },
      { op: 'createTask', ok: false, detail: 'fail', entity: { kind: 'task', id: 'x', label: 'x' } },
    ]).map((item) => item.id),
    ['b1']
  )
})

test('Pollinations client uses the public GET API without a key and falls back on 402', async () => {
  const context = buildAiContext({ today: '2026-08-25' })
  const url = buildPollinationsGetUrl(buildPollinationsPrompt('Добавь привычку читать', context))
  assert.equal(url.startsWith(`${POLLINATIONS_ORIGIN}/`), true)
  assert.match(url, new RegExp(`[?&]model=${POLLINATIONS_ANON_MODEL}`))
  assert.doesNotMatch(url, /json=true/)
  assert.doesNotMatch(url, /Authorization|api[_-]?key/i)

  const mocked = await runPollinationsAgent('Добавь привычку читать', context, {
    fetcher: async () =>
      new Response(
        '{"message":"Добавил привычку","operations":[{"op":"createTask","title":"читать","type":"HABIT"}]}',
        { status: 200 }
      ),
  })
  assert.equal(mocked.operations[0]?.op, 'createTask')

  await assert.rejects(
    () =>
      runPollinationsAgent('x', context, {
        fetcher: async () =>
          new Response('{"error":"402 Payment Required","status":402}', { status: 402 }),
      }),
    /Pollinations request failed/
  )
})

test('AI endpoint stays server-side, rate limited, and defaults to OpenRouter', async () => {
  const endpoint = await read('server/api/ai/act.post.ts')
  const config = await read('nuxt.config.ts')
  const publicBlock = config.match(/public:\s*\{[\s\S]*?\n\s*\},/)?.[0] || ''
  const panel = await read('components/ai/AiAgentPanel.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const agentThread = await read('components/ai/AgentThread.vue')
  const agentComposer = await read('components/ai/AgentComposer.vue')
  const agentChats = await read('components/ai/AgentChats.vue')
  const agentCard = await read('components/ai/AgentResultCard.vue')
  const apply = await read('utils/ai/apply.ts')
  const llm = await read('server/utils/aiLlm.ts')
  const prompt = await read('utils/ai/prompt.ts')
  const envExample = await read('.env.example')
  const pollinations = await read('utils/ai/pollinations.ts')
  const pkg = await read('package.json')
  const app = await read('app.vue')

  assert.match(endpoint, /enforceRateLimit\(event, 'ai-act'/)
  assert.match(endpoint, /resolveAiApiKey/)
  assert.match(endpoint, /resolveAiBaseUrl/)
  assert.match(endpoint, /process\.env\.NUXT_AI_ENGINE \|\| process\.env\.AI_ENGINE/)
  assert.doesNotMatch(endpoint, /AI is not configured/)
  assert.doesNotMatch(endpoint, /Authentication required/)
  assert.match(config, /aiEngine: process\.env\.AI_ENGINE \|\| 'openai'/)
  assert.match(config, /OPENROUTER_PROXY_URL/)
  assert.match(config, /openrouter\.ai\/api\/v1/)
  assert.match(config, /process\.env\.OPENAI_API_KEY/)
  assert.match(llm, /resolveAiApiKey/)
  assert.match(llm, /resolveAiBaseUrl/)
  assert.match(llm, /OPENROUTER_PROXY_URL/)
  assert.match(llm, /NUXT_OPENAI_API_KEY/)
  assert.match(llm, /resolveOpenRouterProxySecret/)
  assert.match(llm, /x-cof-proxy-secret/)
  assert.doesNotMatch(config, /VERCEL|@vercel/)
  assert.doesNotMatch(publicBlock, /openaiApiKey|OPENAI_API_KEY/)
  assert.doesNotMatch(pkg, /@vercel\/analytics|@vercel\/speed-insights/)
  assert.doesNotMatch(app, /SpeedInsights|@vercel/)
  assert.match(panel, /agent-shell/)
  assert.match(agentThread, /agent-thread/)
  assert.match(agentComposer, /agent-composer/)
  // Пилюля ожидания больше не называет состояние «печатает»: локальный агент
  // отвечает мгновенно, а role="status" объявляет видимый текст сам.
  // Антидрейф утверждённых строк: ни одного из старых текстов быть не должно.
  assert.doesNotMatch(panel, /Собирает ответ|Отвечает, но доску не трогает|Вопрос про доску…|Одно уточнение:/)
  assert.match(surface, /'Думает'/)
  assert.match(surface, /'Только читает'/)
  assert.doesNotMatch(surface, /'Доска на чтение'/)
  assert.match(agentThread, /Уточню: \{\{ row\.question \}\}/)
  for (const source of [panel, surface, agentThread, agentComposer, agentChats, agentCard]) {
    assert.doesNotMatch(source, /Агент печатает|печатает/i)
    assert.doesNotMatch(source, /AppModal/)
    assert.doesNotMatch(source, /kicker/)
    assert.doesNotMatch(source, /Pollinations|OpenRouter|облачная модель|Запрос/)
    assert.doesNotMatch(source, /v-html/)
  }
  const agent = await read('composables/useAiAgent.ts')
  assert.doesNotMatch(agent, /OpenRouter|Pollinations|ключ OpenRouter|getHttpMessage/)
  assert.match(agent, /userFacingAiError/)
  assert.doesNotMatch(agent, /useNotification/)
  const hub = await read('components/ai/AiHub.vue')
  const header = await read('components/base/TheHeader.vue')
  const mobileBoard = await read('components/branch/BranchMobileView.vue')
  assert.match(hub, /ai-hub/)
  // Хаб перестал быть отдельным экраном: он рендерит общую поверхность в
  // режиме секции. Приветствие, h1 «Агент» и плейсхолдер живут в AgentSurface.
  assert.match(hub, /<AgentSurface variant="section"/)
  assert.match(surface, /Чем помочь сегодня/)
  assert.match(surface, /<h1 v-if="isSection" class="agent-head-title">Агент<\/h1>/)
  assert.doesNotMatch(hub, /Ассистент|Спросите|что угодно/)
  assert.match(surface, /Цель или вопрос…/)
  const layout = await read('layouts/default.vue')
  const glow = await read('components/ai/BoardAiGlow.vue')
  const dock = await read('components/ai/BoardDock.vue')
  assert.match(layout, /LazyBoardAiGlow|BoardAiGlow/)
  assert.match(glow, /board-ai-glow/)
  assert.match(glow, /useAnalyticsMetrics/)
  assert.match(glow, /useDeviceTilt/)
  assert.match(glow, /--glow-scale/)
  assert.match(glow, /118dvh/)
  assert.match(glow, /color-mix\(in srgb, #fff/)
  assert.match(glow, /html\.light-theme/)
  assert.doesNotMatch(glow, /--bronze|--gold|--glow-core/)
  assert.doesNotMatch(hub, /hub-enter|hub-chip-drift|--chip-x/)
  assert.match(mobileBoard, /AiHub/)
  assert.doesNotMatch(mobileBoard, /board-ai-in/)
  // BoardDock из секции убран: два композера на экране — дубль.
  assert.doesNotMatch(hub, /BoardDock/)
  assert.match(dock, /board-dock__swap/)
  assert.match(dock, /island-swipe-hint/)
  assert.match(dock, /toggleBoardDock/)
  assert.match(dock, /is-waiting/)
  assert.match(dock, /launchReady/)
  assert.match(dock, /translateY\(calc\(100%/)
  // Ожидание живёт и в треде, и (как в 06.10) неоновой кромкой композера:
  // класс is-waiting на ряду привязан к пропсу busy.
  assert.match(agentThread, /is-waiting/)
  assert.doesNotMatch(panel, /neon-wait-edge/)
  assert.match(agentComposer, /@include neon-wait-edge/)
  assert.match(agentComposer, /:class="\{ 'is-waiting': busy \}"/)
  assert.match(agentThread, /agent-typing/)
  assert.match(await read('assets/styles/mixins.scss'), /--neon-width: 1px/)
  assert.match(await read('assets/styles/mixins.scss'), /--neon-edge, #fff/)
  assert.doesNotMatch(await read('assets/styles/mixins.scss'), /#c4b5fd|#7ee7ff/)
  const index = await read('pages/index.vue')
  const tilt = await read('composables/useDeviceTilt.ts')
  const flow = await read('components/branch/BranchFlow.vue')
  assert.match(index, /BranchMobileView v-if="isMobileBoard"/)
  assert.match(index, /LazyBranchFlow v-else|BranchFlow v-else/)
  assert.doesNotMatch(flow, /BranchMobileView/)
  assert.match(index, /LazyAnalyticsPanel|AnalyticsPanel/)
  assert.match(index, /LazySettingsPanel|SettingsPanel/)
  assert.match(index, /LazyFocusPanel|FocusPanel/)
  assert.match(await read('composables/useLaunchGate.ts'), /launchReady/)
  assert.match(await read('components/base/AppLaunchScreen.vue'), /launch-complete/)
  assert.match(await read('components/base/TheNavbar.vue'), /launchReady/)
  assert.match(tilt, /globalThis/)
  assert.doesNotMatch(tilt, /=\s*DeviceOrientationEvent/)
  const agentButton = await read('components/base/header/HeaderAgentButton.vue')
  const headerActions = await read('components/base/header/HeaderQuickActions.vue')
  assert.match(header, /HeaderAgentButton/)
  // На доске шапка не дублирует кнопку агента — она у панели инструментов.
  assert.match(header, /HeaderAgentButton v-if="!isBoardAiHeader"/)
  // Гейт панели — по ширине, не по showAiAgent: на телефоне панель не
  // монтируется вообще, там секция AiHub.
  assert.match(header, /useMobileLayout/)
  assert.match(header, /LazyAiAgentPanel v-if="uiStore\.showAiAgent && !isMobile"/)
  assert.match(agentButton, /Открыть агента/)
  assert.match(agentButton, /Sparkles/)
  assert.match(agentButton, /header-agent-gradient/)
  assert.match(headerActions, /header-agent-trigger/)
  assert.match(mobileBoard, /AiHub/)
  assert.match(mobileBoard, /setBoardDock\('nav'\)/)
  assert.doesNotMatch(mobileBoard, /Доска пока на компьютере/)
  assert.match(apply, /createBranch/)
  assert.match(apply, /createTask/)
  assert.match(apply, /updateProfile/)
  assert.doesNotMatch(apply, /password/)
  
  assert.match(apply, /definedOnly/)
  assert.match(apply, /nothingToChange/)
  const rewardsStore = await read('stores/rewards.store.ts')
  assert.match(rewardsStore, /function addReward/)
  assert.match(rewardsStore, /function updateReward/)
  assert.match(rewardsStore, /function deleteReward/)
  assert.match(llm, /runPollinationsAgent/)
  assert.match(llm, /OPENROUTER_BLOCKED/)
  assert.match(llm, /OPENROUTER_TIMEOUT_MS/)
  assert.match(llm, /access denied by security policy/)
  assert.match(llm, /isPollinationsEngine/)
  assert.match(llm, /runLocalAgent/)
  assert.match(llm, /detectIntent/)
  assert.match(llm, /intent\.kind === 'help'/)
  assert.doesNotMatch(llm, /OpenRouter is not configured/)
  assert.doesNotMatch(llm, /AI provider request failed|Empty AI response/)
  assert.match(llm, /AI_SYSTEM_PROMPT/)
  assert.match(llm, /minimax\/minimax-m2\.7:free/)
  assert.match(prompt, /Нельзя: пароли/)
  assert.match(prompt, /Вопрос, приветствие или/)
  assert.match(prompt, /"что делать сегодня"/)
  assert.match(prompt, /markerColor/)
  assert.match(prompt, /disconnectNodes/)
  assert.match(prompt, /AI_BOARD_ICONS\.join/)
  assert.match(envExample, /AI_ENGINE=openai/)
  assert.match(envExample, /OPENROUTER_PROXY_URL/)
  assert.match(envExample, /OPENROUTER_PROXY_SECRET/)
  const proxyWorker = await read('deploy/openrouter-proxy-worker.js')
  const proxyToml = await read('deploy/wrangler.openrouter-proxy.toml')
  assert.match(proxyWorker, /openrouter\.ai/)
  assert.match(proxyWorker, /x-cof-proxy-secret/)
  assert.match(proxyWorker, /\/api\/v1\/chat\/completions/)
  assert.doesNotMatch(proxyWorker, /x-forwarded-for/)
  assert.match(proxyToml, /cof-openrouter-proxy/)
  assert.match(pollinations, /text\.pollinations\.ai/)
  assert.match(pollinations, /openai-fast/)
  assert.match(pollinations, /method: 'GET'/)
  assert.match(pollinations, /origin/)
  assert.match(pollinations, /referer/)
  assert.match(pollinations, /execFile/)
  assert.match(pollinations, /curlAsResponse/)
  assert.doesNotMatch(pollinations, /jsonMode/)
  assert.doesNotMatch(pollinations, /authorization|OPENAI_API_KEY/i)
})

test('agent panel anchors over the board pill and the surface keeps the composer in flow', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const agentThread = await read('components/ai/AgentThread.vue')
  const agentComposer = await read('components/ai/AgentComposer.vue')
  const agentChats = await read('components/ai/AgentChats.vue')
  const agentCard = await read('components/ai/AgentResultCard.vue')
  const controls = await read('components/branch/BoardControls.vue')
  const tabs = await read('components/branch/BoardTabs.vue')
  const tabsStack = tabs.match(/\.board-tabs \{[^}]*\}/)?.[0] || ''
  const uiStore = await read('stores/ui.store.ts')
  // Якорь и ручка живут только на desktop-брейкпоинте: правила ищем внутри блока
  // @include desktop, а не по всему файлу.
  const desktopBlock = panel.match(/^@include desktop \{[\s\S]*?\n\}/m)?.[0] || ''

  // Общая поверхность: тред, композер и чаты — дочерние компоненты в
  // components/ai/; панель держит якорь, ресайз и механику диалога.
  assert.match(panel, /<AgentSurface ref="surfaceRef" variant="panel"/)
  assert.match(surface, /<AgentThread/)
  assert.match(surface, /<AgentComposer/)
  assert.match(surface, /<AgentChats/)
  assert.match(agentThread, /<AgentResultCard/)

  // Якорь: пилюля в тулбаре доски + CSS-переменные, которые публикует скрипт.
  assert.match(controls, /board-controls-surface board-controls-agent/)
  assert.match(panel, /board-controls-agent/)
  assert.match(panel, /--agent-anchor-end/)
  assert.match(panel, /--agent-anchor-bottom/)
  assert.match(panel, /getBoundingClientRect/)
  assert.match(panel, /is-anchored/)
  assert.match(panel, /inset-block-start: auto/)
  // Панель приезжает снизу, от пилюли, а не сверху экрана.
  assert.match(panel, /transform: translateY\(var\(--space-4\)\)/)
  assert.doesNotMatch(panel, /translateY\(calc\(-1 \* var\(--space-4\)\)\)/)

  // Ресайз: фокусируемый сепаратор-полоска на верхней кромке, без отправки формы.
  assert.match(panel, /class="agent-resize"/)
  assert.match(panel, /role="separator"/)
  assert.match(panel, /aria-label="Изменить размер агента"/)
  assert.match(panel, /aria-valuemin/)
  assert.match(panel, /type="button"/)
  assert.match(panel, /setPointerCapture/)
  assert.match(panel, /releasePointerCapture/)
  assert.match(panel, /--agent-min-w/)
  assert.match(panel, /getComputedStyle/)
  // Ручка — полоска по центру кромки (жест как у шторки), а не квадрат в углу:
  // угол панели остаётся просто дугой.
  assert.match(desktopBlock, /\.agent-resize \{[\s\S]*?inset-block-start: 0/)
  assert.match(desktopBlock, /\.agent-resize \{[\s\S]*?inset-inline-start: 50%/)
  assert.match(desktopBlock, /\.agent-resize \{[\s\S]*?cursor: ns-resize/)
  // Хит-зона не тоньше минимума WCAG 2.5.8, а на пальце — до --touch-target.
  assert.match(desktopBlock, /\.agent-resize \{[\s\S]*?height: var\(--space-7\)/)
  assert.match(desktopBlock, /@media \(pointer: coarse\) \{[\s\S]*?height: var\(--space-11\)/)
  assert.match(desktopBlock, /\.agent-resize__bar \{[\s\S]*?border-radius: var\(--radius-full\)/)
  assert.match(desktopBlock, /\.agent-resize__bar \{[\s\S]*?width: var\(--space-9\)/)
  // Полоска — единственный аффорданс ресайза: в покое она на secondary,
  // muted@55% давал 1.8:1 в тёмной теме.
  assert.match(
    desktopBlock,
    /background: color-mix\(in srgb, var\(--color-text-secondary\) 70%, transparent\)/,
  )
  assert.doesNotMatch(panel, /ArrowUpLeft/)
  // Кастомный курсор глушит нативный (cursor: none !important), поэтому состояние
  // перетаскивания ручка объявляет через data-cursor.
  assert.match(panel, /data-cursor="precision"/)
  // Шаг клавиатуры — токен, а не голое число.
  assert.match(panel, /tokenPx\('--space-2'/)
  assert.match(panel, /event\.key === 'Home'/)
  assert.match(panel, /\.agent-shell\.is-resizing \{[\s\S]*?transition: none/)
  // Стрелки двигают каждую ось отдельно, а не diagonal.
  const vectors = panel.match(/const RESIZE_KEY_VECTORS[\s\S]*?\n\}/)?.[0] || ''
  assert.ok(vectors, 'нет карты векторов ресайза')
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    assert.match(vectors, new RegExp(`${key}:`))
  }
  assert.match(vectors, /ArrowLeft: \{ w: 1, h: 0 \}/)
  assert.match(vectors, /ArrowUp: \{ w: 0, h: 1 \}/)
  // Сброс размера анимируется, поэтому aria перезамеряется по transitionend,
  // а не в том же кадре (иначе aria-valuenow остаётся старым числом).
  assert.match(panel, /addEventListener\('transitionend'/)
  assert.match(panel, /function onResizeEnd[\s\S]*?scheduleExtentRecheck\(\)/)
  // Drag не долбит localStorage: размер живёт в локальном ref и коммитится
  // только на pointerup.
  assert.match(panel, /function onResizeMove[\s\S]*?dragSize\.value = /)
  assert.match(panel, /function onResizeEnd[\s\S]*?setAgentPanelSize\(dragSize\.value\)/)
  assert.match(panel, /resizeCaptured = false/)
  // Указатель, отпущенный вне грипа, не должен оставлять панель в isResizing.
  assert.match(panel, /window\.addEventListener\('pointerup', onResizeEnd\)/)
  // Якорь только на desktop-брейкпоинте — см. объявление desktopBlock в начале теста.
  assert.match(desktopBlock, /\.agent-shell\.is-anchored \{[\s\S]*?inset-block-start: auto/)

  // Размер персистится в ui.store и санитизируется после гидрации.
  assert.match(uiStore, /agentPanelSize/)
  assert.match(uiStore, /setAgentPanelSize/)
  assert.match(uiStore, /normalizeAgentPanelSize/)
  assert.doesNotMatch(uiStore, /omit:[^\]]*agentPanelSize/)
  // Коридор живёт в компоненте: статический максимум в сторе молча съедал
  // растянутую панель на экранах 1080p+.
  assert.doesNotMatch(uiStore, /maxH|minH|maxW|minW/)
  assert.match(panel, /maxH: Math\.max\(minH, window\.innerHeight - bottom/)

  // Быстрые действия: на панели ряд виден всегда, в секции — только в пустом
  // состоянии. Вердикт Кисти: один ряд с горизонтальным скроллом и скрытым
  // скроллбаром; перенос на вторую строку запрещён.
  const actionsTag = surface.match(/<div[^>]*class="agent-actions"[^>]*>/)?.[0] || ''
  assert.ok(actionsTag, 'нет строки быстрых действий')
  assert.match(actionsTag, /v-if="showChips"/)
  const actionsBlock = surface.match(/\.agent-actions \{[\s\S]*?@include hide-scrollbar;[\s\S]*?\n\}/)?.[0] || ''
  assert.ok(actionsBlock, 'нет стилей ряда быстрых действий')
  assert.match(actionsBlock, /flex-wrap: nowrap/)
  assert.match(actionsBlock, /overflow-x: auto/)
  assert.match(actionsBlock, /@include hide-scrollbar/)
  // Стартовый чип: политика токенов проекта — 36 px на точном указателе
  // (--control-height-sm), 44 px (--touch-target) на пальце.
  const chipDesktop = surface.match(/^\.agent-chip \{[\s\S]*?\r?\n\}/m)?.[0] || ''
  assert.ok(chipDesktop, 'нет базового (десктопного) блока .agent-chip')
  assert.match(chipDesktop, /min-height: var\(--control-height-sm\)/)
  assert.doesNotMatch(chipDesktop, /min-height: var\(--touch-target\)/)
  const mobileChipBlock = surface.match(/^@include mobile \{[\s\S]*?\r?\n\}/m)?.[0] || ''
  const chipMobile = mobileChipBlock.match(/\.agent-chip \{[^}]*\}/)?.[0] || ''
  assert.ok(chipMobile, 'нет мобильного блока .agent-chip')
  assert.match(chipMobile, /min-height: var\(--touch-target\)/)
  assert.doesNotMatch(surface, /agent-suggestions/)

  // Композер: placeholder в одну строку, рост высоты плавный и без мигания
  // скроллбара. Замер идёт через height:auto (у textarea это одна строка),
  // поэтому переход на время замера глушится — иначе кадр с auto схлопнул бы
  // поле под курсором.
  // Плейсхолдер теперь динамический: обычный режим и режим только чтения.
  assert.match(surface, /:placeholder="composerPlaceholder"/)
  assert.match(surface, /'Цель или вопрос…'/)
  assert.match(surface, /'Спроси о доске…'/)
  assert.doesNotMatch(surface, /'Только спросить…'/)
  assert.doesNotMatch(agentComposer, /placeholder="Цель, задача или вопрос/)
  // Проводка кнопки: вне формы submit-кнопка молчала, клик не отправлял.
  assert.match(agentComposer, /type="button"[\s\S]*?@click="emit\('submit'\)"/)
  assert.doesNotMatch(agentComposer, /type="submit"/)
  assert.match(agentComposer, /rows="1"/)
  assert.match(agentComposer, /maxlength="2000"/)
  assert.match(agentComposer, /transition: height var\(--duration-fast\) var\(--ease-standard\)/)
  assert.match(agentComposer, /el\.style\.transition = 'none'/)
  assert.match(agentComposer, /el\.style\.overflowY = full > cap \? 'auto' : 'hidden'/)
  assert.match(
    agentComposer,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.agent-input \{\s*transition: none/,
  )
  // Текстовый тест не чувствует порядок строк, поэтому гонку двух `input` в
  // одном макротаске ловит проверкой индексов: отмена кадра раньше раннего выхода.
  const composerSrc = agentComposer.match(/function resizeComposer\(\) \{[\s\S]*?\n\}/)?.[0] || ''
  assert.ok(composerSrc, 'нет тела resizeComposer')
  const cancelAt = composerSrc.indexOf('cancelAnimationFrame(composerFrame)')
  const guardAt = composerSrc.indexOf('< 1) return')
  assert.ok(
    cancelAt > -1 && guardAt > -1 && cancelAt < guardAt,
    'кадр роста должен отменяться до раннего выхода',
  )

  // Шапка в две строки: заголовок с действиями, затем строка статуса и строка
  // доски с --board-mark. Отдельного .agent-context под шапкой больше нет.
  assert.match(surface, /class="agent-head"/)
  assert.match(surface, /class="agent-head-meta"/)
  assert.match(surface, /class="agent-head-board"/)
  assert.match(surface, /role="group"\s*\n?\s*aria-label="Текущая доска"/)
  assert.match(surface, /--board-mark/)
  assert.match(surface, /только чтение/)
  assert.doesNotMatch(surface, /class="agent-context"|class="agent-mark"|class="agent-status"/)
  assert.doesNotMatch(surface, /--board-toolbar-surface|heroTaskCount|agent-hero-card/)
  // Лестница радиусов: пузырь строки — оболочка (radius-lg, space-3),
  // вложенные чипы и ссылки — вложенный радиус через nest-item.
  assert.match(agentThread, /@include nest-shell\(var\(--radius-lg\), var\(--space-3\)\)/)
  assert.match(agentThread, /@include nest-item/)
  for (const source of [panel, surface, agentThread, agentComposer, agentChats, agentCard]) {
    assert.doesNotMatch(source, /transition: all/)
    assert.doesNotMatch(source, /will-change: all/)
  }

  // Мобильной шторки в панели больше нет: панель монтируется только на
  // десктопе, а на телефоне живёт секция. Ни свайпа, ни ручки, ни бэкдропа.
  assert.doesNotMatch(panel, /isSwiping|onSheetDrag|agent-handle|sheetSwipeClosed/)
  assert.doesNotMatch(panel, /@include mobile \{[\s\S]*?inset-block-end: 0/)

  // Панель досок = тот же рост, что тулбар и пилюля агента: 36 + 6*2 + 1*2.
  assert.doesNotMatch(tabsStack, /padding:/)
  assert.match(
    tabs,
    /\.board-tabs__icon,\r?\n\.board-tabs__add \{[\s\S]*?width: var\(--control-icon-size\)/
  )
})

// ── #58: три блокера Ищейки (#56) — локи правок, а не только вердиктов ──────
// Логику фиксируем по форме правки: без этих строк измеренные числа
// (2.53–3.00:1, 1.0:1, «шторка не закрывается») возвращаются молча.

test('agent surface stays on project tokens with the new glass look', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const agentChats = await read('components/ai/AgentChats.vue')
  const agentCard = await read('components/ai/AgentResultCard.vue')
  const agentThread = await read('components/ai/AgentThread.vue')
  const agentComposer = await read('components/ai/AgentComposer.vue')
  const agentHub = await read('components/ai/AiHub.vue')
  const agentGlow = await read('components/ai/AgentGlow.vue')
  const tokens = await read('assets/styles/tokens/_colors.scss')

  // Раунд 3: палитра референса отменена решением владельца. Девять цветов
  // _agent.scss и приватный solid-ink возвращаться не должны — ни в
  // объявлениях, ни в consumption.
  const palette =
    /--agent-hero-|--agent-surface-dark|--agent-indigo-|--agent-pill-bg|--agent-accent-gold|--surface-ink\b/
  for (const source of [panel, surface, agentThread, agentComposer, agentChats, agentCard, agentHub, agentGlow]) {
    assert.doesNotMatch(source, palette)
    // __surface-оболочки не возвращаются: пузырь и карточка — сами поверхность.
    assert.doesNotMatch(source, /__surface/)
  }

  // Глубокая стеклянная оболочка: @include glass + radius-lg monochrome,
  // заливка — микс --color-bg, без собственной картинки и без чужих теней.
  assert.match(panel, /\.agent-shell \{[\s\S]*?@include glass;/)
  assert.match(panel, /\.agent-shell \{[\s\S]*?border-radius: var\(--radius-lg\)/)
  assert.match(panel, /\.agent-shell \{[\s\S]*?background: color-mix\(in srgb, var\(--color-bg\) 78%, transparent\)/)
  assert.doesNotMatch(panel, /background-image|linear-gradient/)

  // Вторичная ступень на стекле — инк-микс блокера #58 (70 % secondary +
  // 30 % primary). Голые muted/secondary как color текста не возвращаются.
  const ink = /color: color-mix\(in srgb, var\(--color-text-secondary\) 70%, var\(--color-text-primary\)\)/
  assert.match(surface, new RegExp(/\.panel-head-note \{[\s\S]*?/.source + ink.source))
  assert.match(surface, /\.panel-head-note__text \{[\s\S]*?@include text-clamp\(2\)/)
  assert.match(surface, new RegExp(/\.agent-head-board__name \{[\s\S]*?/.source + ink.source))
  assert.match(agentThread, new RegExp(/\.agent-links__hint \{[\s\S]*?/.source + ink.source))
  assert.match(agentThread, new RegExp(/\.agent-link-kind \{[\s\S]*?/.source + ink.source))
  assert.match(agentThread, new RegExp(/\.agent-note \{[\s\S]*?/.source + ink.source))
  for (const source of [panel, agentThread, agentChats, agentCard]) {
    assert.doesNotMatch(source, /color: var\(--color-text-(muted|secondary)\)/)
  }

  // Тред на тема-адаптивных плоскостях: пузырь ассистента surface-2,
  // пузырь пользователя — accent 16 %, ошибка — оттенок error в той же базе.
  assert.match(agentThread, /\.agent-bubble \{[\s\S]*?background: var\(--color-surface-2\)/)
  assert.match(
    agentThread,
    /\.agent-row\.user \.agent-bubble \{\r?\n\s+background: color-mix\(in srgb, var\(--accent\) 16%, var\(--color-surface-2\)\)/,
  )
  assert.match(
    agentThread,
    /&\.failed \{\r?\n\s+background: color-mix\(in srgb, var\(--color-error\) 10%, var\(--color-surface-2\)\)/,
  )

  // Чипы и вкладки — пилюли radius-full на surface-1 / surface-2; активная
  // вкладка — accent 14 % поверх surface-1.
  assert.match(surface, /^\.agent-chip \{[\s\S]*?border-radius: var\(--radius-full\)/m)
  assert.match(agentChats, /\.agent-chat-tab \{[\s\S]*?background: var\(--color-surface-1\)/)
  assert.match(
    agentChats,
    /&\.active \{\r?\n\s+background: color-mix\(in srgb, var\(--accent\) 14%, var\(--color-surface-1\)\)/,
  )

  // Карточка результата — плоский nest-item на surface-1: своей nest-shell
  // она радиус не плодит. Акцентная (только последняя) — плотнее и со
  // слоистыми inset-тенями; второго холста у неё нет.
  assert.match(agentCard, /@include nest-item;/)
  assert.doesNotMatch(agentCard, /@include nest-shell/)
  assert.match(agentCard, /\.agent-result-card\.is-accent \{[\s\S]*?box-shadow:/)
  assert.match(agentCard, /color-mix\(in srgb, var\(--color-accent\) 12%, var\(--color-surface-3\)\)/)
  assert.match(agentCard, /inset 0 0 0 1px color-mix\(in srgb, var\(--color-accent\) 32%, transparent\)/)
  assert.match(agentCard, /html\.light-theme/)
  assert.match(agentCard, /color-mix\(in srgb, var\(--color-accent\) 12%, var\(--color-surface-1\)\)/)
  // На акцентной поверхности вторичный инк 70/30 не держал AA (3.62:1):
  // строки идут к primary — 70 % primary + 30 % secondary.
  assert.match(
    agentCard,
    /\.agent-result-card__part-word \{[\s\S]*?color-mix\(in srgb, var\(--color-text-primary\) 70%, var\(--color-text-secondary\)\)/
  )
  // Минимум панели обязан вмещать шапку, hero, чаты, ленту и композер.
  assert.match(panel, /--agent-min-h: 540px/)
  assert.doesNotMatch(agentCard, /<canvas|AgentGlow/)
  assert.match(agentThread, /:accent="row\.id === lastResultId"/)

  // Один холст на поверхность: AgentGlow монтирует mountDayGlow, а не
  // mountHeroGlow (тот красит фон секции).
  assert.match(agentGlow, /mountDayGlow/)
  assert.doesNotMatch(agentGlow, /mountHeroGlow\(/)
  assert.match(agentGlow, /prefers-reduced-motion/)
  assert.match(agentGlow, /pointer-events: none/)
  assert.match(agentGlow, /mask-image: linear-gradient\(to top/)
  assert.equal((surface.match(/<AgentGlow/g) || []).length, 1)

  // Токены трогать нельзя: значения muted/secondary остаются как в _colors.scss.
  assert.match(tokens, /--color-text-muted: #666666/)
  assert.match(tokens, /--color-text-secondary: #888888/)
})

test('agent palette is rolled back: no _agent.scss, no hex outside tokens', async () => {
  const tokensIndex = await read('assets/styles/tokens/index.scss')

  // Раунд 3: палитра референса отменена решением владельца. Partial с девятью
  // hex не возвращается, index.scss его не подключает; вне assets/styles/
  // tokens/** hex-литералы запрещены AGENTS.md без исключений.
  await assert.rejects(readFile(join(root, 'assets/styles/tokens/_agent.scss')))
  assert.doesNotMatch(tokensIndex, /@use 'agent'/)

  // Вне токенов hex в CSS-объявлениях компонентов не появляется: проверяем
  // style-блоки после зачистки комментариев (`//` и /* */).
  const styleOf = (source) =>
    (source.match(/<style[\s\S]*?<\/style>/g) || [])
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
  for (const file of [
    'components/ai/AiAgentPanel.vue',
    'components/ai/AgentThread.vue',
    'components/ai/AgentComposer.vue',
    'components/ai/AgentChats.vue',
    'components/ai/AgentResultCard.vue',
    'components/ai/AiHub.vue',
  ]) {
    assert.doesNotMatch(styleOf(await read(file)), /#[0-9a-fA-F]{3,8}/)
  }

  // Карточка-герой панели, stat-плитка AiHub и золотой декор убраны вместе
  // с палитрой полностью — ни разметки, ни keyframes, ни fill-потребления.
  const panel = await read('components/ai/AiAgentPanel.vue')
  const hub = await read('components/ai/AiHub.vue')
  assert.doesNotMatch(panel, /--agent-accent-gold/)
  assert.doesNotMatch(hub, /--agent-accent-gold/)
  assert.doesNotMatch(panel, /agent-hero|__decor|hero-decor-breathe/)
  assert.doesNotMatch(hub, /ai-hub__stat|hub-stat-breathe/)
})

test('agent surface orders every block explicitly and keeps the section composer in flow', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const hub = await read('components/ai/AiHub.vue')
  const header = await read('components/base/TheHeader.vue')
  const layout = await read('layouts/default.vue')
  const navbar = await read('components/base/TheNavbar.vue')
  const mobileBoard = await read('components/branch/BranchMobileView.vue')
  const thread = await read('components/ai/AgentThread.vue')
  const composer = await read('components/ai/AgentComposer.vue')
  const card = await read('components/ai/AgentResultCard.vue')
  const glow = await read('components/ai/AgentGlow.vue')

  // Порядок блоков задан явно для всех: в секции чипы над лентой, в панели —
  // над композером. Без order часть блоков осталась бы с нулём и стек
  // перевернулся (баг раунда 3).
  for (const [block, order] of [
    ['agent-head', '1'],
    ['agent-hero', '2'],
    ['agent-actions', '3'],
    ['agent-thread', '4'],
    ['agent-chats', '5'],
    ['agent-composer', '6'],
  ]) {
    assert.match(surface, new RegExp(`\\.${block} \\{\\s*order: ${order};`))
  }
  assert.match(surface, /\.is-panel \{[\s\S]*?\.agent-thread \{\s*order: 3;/)
  assert.match(surface, /\.is-panel \{[\s\S]*?\.agent-chats \{\s*order: 4;/)
  assert.match(surface, /\.is-panel \{[\s\S]*?\.agent-actions \{\s*order: 5;/)
  assert.match(surface, /\.is-panel \{[\s\S]*?\.agent-composer \{\s*order: 6;/)

  // DOM: head → hero → actions → thread → chats → composer.
  let last = -1
  for (const marker of [
    'class="agent-head"',
    'class="agent-hero"',
    'class="agent-actions"',
    '<AgentThread',
    '<AgentChats',
    '<AgentComposer',
  ]) {
    const at = surface.indexOf(marker)
    assert.ok(at >= 0, `в поверхности нет ${marker}`)
    assert.ok(at > last, `${marker} идёт не после предыдущего блока`)
    last = at
  }

  // Заголовки: h1 в секции, h3 в панели; computed-цифры героя не возвращаются.
  assert.match(surface, /<h1 v-if="isSection" class="agent-head-title">Агент<\/h1>/)
  assert.match(surface, /<h3 v-else class="agent-head-title">Агент<\/h3>/)
  assert.doesNotMatch(panel, /heroTaskCount|heroTasksWord/)
  assert.doesNotMatch(hub, /chatCount|chatsWord/)

  // Пустое состояние секции: hero растянут, под текстом — «Чем помочь сегодня?»,
  // чипы только пока разговора нет. После первого сообщения hero сжимается до
  // полосы 88 px, чипы исчезают, лента занимает остаток.
  assert.match(surface, /<p v-if="isSection" class="agent-hero__title">Чем помочь сегодня\?<\/p>/)
  assert.match(surface, /const showCompactHero = computed\(\(\) => isSection\.value && hasConversation\.value\)/)
  assert.match(surface, /const showChips = computed\(\(\) => \(isSection\.value \? !hasConversation\.value : true\)\)/)
  assert.match(
    surface,
    /\.is-section \.agent-hero\.is-compact \{\s*flex: 0 0 auto;\s*block-size: calc\(var\(--space-16\) \+ var\(--space-6\)\);/
  )
  assert.doesNotMatch(surface, /\.agent-hero[^{]*\{[^}]*transition:/)
  // Первый чат/новый чат возвращает пустое состояние: hero считает пустоту по
  // памяти, а createChat её очищает.
  assert.match(surface, /function onNewChat\(\) \{[\s\S]*?createChat\(\)/)

  // Холст один, у нижней кромки, 64 px; маска сверху в прозрачность.
  assert.equal((surface.match(/<AgentGlow/g) || []).length, 1)
  assert.match(surface, /class="agent-hero__glow"/)
  assert.match(glow, /mountDayGlow/)
  assert.match(glow, /block-size: var\(--space-16\)/)
  assert.match(glow, /mask-image: linear-gradient\(to top/)

  // Секция: никакого оверлея. Панель на телефоне не монтируется вовсе.
  for (const source of [hub, surface]) {
    assert.doesNotMatch(source, /<Teleport|role="dialog"|aria-modal|sheet-backdrop/)
    assert.doesNotMatch(source, /position: fixed/)
  }
  assert.match(hub, /<AgentSurface variant="section"/)
  assert.match(hub, /visualViewport/)
  assert.match(hub, /--agent-section-height/)
  assert.match(
    hub,
    /padding-block-end: calc\(\s*var\(--board-island-height\) \+ var\(--board-dock-end\) \+ var\(--space-2\)\s*\)/
  )
  // Композер — последний flex-элемент и не fixed; скроллится только лента.
  assert.match(surface, /\.agent-surface \{[\s\S]*?overflow: hidden;/)
  assert.match(surface, /\.agent-thread \{[\s\S]*?flex: 1;/)
  assert.match(surface, /\.is-panel \.agent-composer \{[\s\S]*?margin: var\(--space-3\) var\(--space-4\)/)
  // Один зазор до навигации: нижний padding секции уже несёт высоту острова
  // и --board-dock-end, поэтому у композера нет второго нижнего margin.
  assert.match(surface, /\.is-section \.agent-composer \{[\s\S]*?margin-block-end: 0;/)
  assert.doesNotMatch(composer, /position: fixed/)
  assert.match(thread, /\.agent-thread \{[\s\S]*?overflow-y: auto/)
  // Правый фейд чипов — маска, а не обрезанный «нож».
  assert.match(surface, /mask-image: linear-gradient\(\s*to right/)
  assert.match(surface, /calc\(100% - var\(--space-6\)\)/)
  assert.match(header, /LazyAiAgentPanel v-if="uiStore\.showAiAgent && !isMobile"/)
  assert.match(header, /function toggleAiAgent\(\) \{[\s\S]*?if \(isMobile\.value\)/)
  // На мобиле свечение доски не рендерится: экран агента — сплошной --color-bg.
  assert.match(layout, /LazyBoardAiGlow v-if="isBoardLayout && launchReady && !isMobile"/)
  assert.match(layout, /useMobileLayout/)
  // Свап composer ↔ nav на экране агента выключен на уровне навигации:
  // ни класса composer-дока, ни свайпа, ни setBoardDock('composer').
  assert.match(mobileBoard, /uiStore\.setBoardDock\('nav'\)/)
  assert.match(mobileBoard, /if \(mode !== 'nav'\) uiStore\.setBoardDock\('nav'\)/)
  assert.doesNotMatch(navbar, /useBoardDockSwipe|setBoardDock\('composer'\)|is-dock-composer/)
  assert.match(navbar, /const isDockNav = computed\(\(\) => isMobile\.value && isBoard\.value\)/)

  // Точечная цифра осталась в карточках результата.
  assert.equal((card.match(/<AppDotNumber/g) || []).length, 2)
  // Тред хранит empty-состояние и возможности и остаётся списком с шагом space-3.
  assert.match(thread, /class="agent-empty__icon"/)
  assert.match(thread, /class="agent-capabilities" aria-label="Возможности агента"/)
  assert.match(thread, /\.agent-thread \{[\s\S]*?gap: var\(--space-3\)/)
  // Чипы секции — пять входов из пустого состояния; панель держит свои три/два.
  assert.match(surface, /const SECTION_CHIPS: Chip\[\] = \[/)
  assert.equal((surface.match(/label: '[^']+'/g) || []).length, 5)
  assert.doesNotMatch(surface, /Найди застрявшие этапы|Запусти фокус-сессию|Придумай награду за цель/)
})

test('unlit dot-matrix dots are opaque token mix, not 60% transparent border', async () => {
  const dot = await read('components/ui/primitives/AppDotNumber.vue')

  // Прозрачная граница на фоне карчки давала 1.0:1 во всех четырёх замеренных
  // случаях — сетка цифр была невидима. Фиксируем непрозрачный микс.
  assert.match(
    dot,
    /fill: color-mix\(in srgb, var\(--color-text-secondary\) 70%, var\(--color-text-muted\)\)/
  )
  assert.doesNotMatch(dot, /var\(--color-border\) 60%, transparent/)
  // Контракт примитива не пострадал: lit по-прежнему через --dot-lit.
  assert.match(dot, /var\(--dot-lit, var\(--color-text-primary\)\)/)
})

test('mobile agent is a section, not a sheet: no overlay, one canvas, composer in flow', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')
  const hub = await read('components/ai/AiHub.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const header = await read('components/base/TheHeader.vue')
  const glow = await read('components/ai/AgentGlow.vue')

  // На телефоне нет ни Teleport, ни бэкдропа, ни диалога: секция — обычный
  // поток доски. Оверлей остался только у десктопной панели.
  for (const source of [hub, surface]) {
    assert.doesNotMatch(source, /<Teleport/)
    assert.doesNotMatch(source, /sheet-backdrop/)
    assert.doesNotMatch(source, /role="dialog"/)
    assert.doesNotMatch(source, /aria-modal/)
  }
  assert.match(panel, /<Teleport to="body">/)
  assert.match(panel, /role="dialog"/)
  assert.match(panel, /aria-modal="true"/)

  // Композер в потоке: не fixed и не внутри скроллера.
  assert.doesNotMatch(surface, /\.agent-composer[^{]*\{[^}]*position: fixed/)
  assert.doesNotMatch(hub, /\.agent-composer/)
  assert.match(surface, /<AgentComposer[\s\S]*?\/>/)

  // Один WebGL-холст на поверхность: ровно один <canvas> в AgentGlow.
  assert.equal((glow.match(/<canvas/g) || []).length, 1)
  assert.equal((surface.match(/<AgentGlow/g) || []).length, 1)
  assert.match(glow, /mountDayGlow/)
  assert.match(glow, /pauseWhenHidden|mountDayGlow/)
  // dpr ≤ 1.5 и статичный кадр при reduced-motion живут в шейдере.
  const heroGlow = await read('composables/useHeroGlow.ts')
  assert.match(heroGlow, /Math\.min\(window\.devicePixelRatio \|\| 1, 1\.5\)/)
  assert.match(heroGlow, /reduceMotion/)
  assert.match(heroGlow, /pauseWhenHidden: true/)

  // Панель не монтируется на телефоне: гейт по ширине в шапке.
  assert.match(header, /useMobileLayout/)
  assert.match(header, /LazyAiAgentPanel v-if="uiStore\.showAiAgent && !isMobile"/)
  assert.doesNotMatch(panel, /onSheet|isSwiping|SHEET_CLOSE_DISTANCE/)

  // Body overflow не лочим: на телефоне секция не перекрывает документ.
  assert.doesNotMatch(panel, /body\.style\.overflow/)
  assert.doesNotMatch(surface, /body\.style\.overflow/)

  // Фокус в композер — только по явному входу: секция получает черновик через
  // uiStore.aiDraft и фокусирует, панель ещё и отправляет.
  assert.match(surface, /uiStore\.aiDraft = chip\.draft/)
  assert.match(surface, /if \(!isSection\.value\) void submit\(\)/)
  assert.match(surface, /composerRef\.value\?\.focus\(\)/)

  // Пустое состояние возвращается новым чатом (лента и hero считают память).
  assert.match(surface, /memory\.value\.length > 0/)
  assert.match(surface, /const showEmpty = computed\(/)
})

test('restoreOpenerFocus targets the real button, not the tabindex-less wrapper', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')

  // .board-controls-agent и .header-agent-button — дивы без tabindex: focus()
  // на них уходит в body и клавиатурный возврат теряется.
  assert.match(panel, /document\.querySelector<HTMLElement>\(`\$\{AGENT_PILL_SELECTOR\} button`\)/)
  assert.match(panel, /document\.querySelector<HTMLElement>\('\.header-agent-button button'\)/)
  // Замок именно на возврат фокуса: syncAgentAnchor читает ту же обёртку,
  // но только ради getBoundingClientRect — там div безвреден.
  const focusBody = /function restoreOpenerFocus\(\) \{[\s\S]*?\n\}/.exec(panel)?.[0] ?? ''
  assert.ok(focusBody, 'restoreOpenerFocus не найден в панели')
  assert.doesNotMatch(focusBody, /document\.querySelector<HTMLElement>\(AGENT_PILL_SELECTOR\)/)
  assert.doesNotMatch(focusBody, /document\.querySelector<HTMLElement>\('\.header-agent-button'\)/)
})
