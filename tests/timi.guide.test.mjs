import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import test from 'node:test'
import { createApp, createError, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { parseGuideCommand, discoverGuideFacts, guideNextStep, allowedGuideActions, maySearchGuideWeb } =
  await jiti.import('../server/utils/timiGuide.ts')
const { parseGuideCheckIn, guideTimeZone } = await jiti.import('../server/utils/timiGuideCheckIn.ts')
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')

const board = {
  nowLocal: '2026-12-19T17:00',
  activeBoard: { id: 'a', name: 'Праздник' },
  boards: [{ id: 'a', name: 'Праздник', stages: [
    { id: 'done', title: 'Список гостей', status: 'completed' },
    { id: 'open', title: 'Проверить площадку', status: 'active' },
    { id: 'blocked', title: 'Составить меню', status: 'pending' },
  ] }],
  planning: { activeStages: ['open'], dependencies: [['open', 'blocked']], conflicts: ['2026-12-19T18:00'], partial: false },
  tasks: [
    { id: 'outside', title: 'Чужая задача', onBoard: false, due: '2026-12-11' },
    { id: 'blocked', title: 'Заказать меню', stageIds: ['blocked'], due: '2026-12-12' },
    { id: 'conflict', title: 'Поехать на площадку', stageIds: ['open'], due: '2026-12-19', time: '18:00' },
    { id: 'right', title: 'Написать двум площадкам', stageIds: ['open'] },
  ],
}

test('remembers explicit fields, rejects private identifiers and skips one-time plans', () => {
  assert.deepEqual(parseGuideCommand('Тими, запомни: город — Казань'), { kind: 'save', field: 'city', value: 'Казань' })
  assert.deepEqual(parseGuideCommand('Забудь мой город'), { kind: 'forget', field: 'city' })
  assert.deepEqual(parseGuideCommand('Что ты помнишь обо мне?'), { kind: 'show' })
  assert.equal(parseGuideCommand('Запомни: предпочтения — +7 999 123 12 12').kind, 'private')
  assert.deepEqual(discoverGuideFacts('Я живу в Казани. Обычно у меня есть 30 минут вечером.'), { city: 'Казани', time: '30 минут вечером' })
  assert.deepEqual(discoverGuideFacts('Поездка в Казань в июле. Бюджет 50 тысяч.'), {})
  assert.equal(maySearchGuideWeb('Мой точный адрес для поиска аренды'), false)
  assert.equal(maySearchGuideWeb('ставки аренды коммерческих помещений Казань'), true)
})

test('next step uses the board, deadlines, dependencies and calendar conflicts without mutating', () => {
  const reply = guideNextStep('Что дальше?', board)
  assert.equal(reply.completedStages, 1)
  assert.equal(reply.visibleStages, 3)
  assert.equal(reply.candidate.title, 'Написать двум площадкам')
  assert.doesNotMatch(JSON.stringify(reply), /Чужая задача|Заказать меню|Поехать/)
  assert.equal(reply.message, undefined)
  assert.equal(reply.actions, undefined)
  assert.equal(guideNextStep('Хочу спланировать поездку', board), null)
  assert.match(TIMI_SYSTEM_PROMPT, /покупатель и спрос/)
  assert.match(TIMI_SYSTEM_PROMPT, /Поездка/)
})

test('advice does not write; a reminder cannot carry arbitrary board mutations', () => {
  const reminder = { kind: 'createReminder', payload: {} }
  const task = { kind: 'createTask', payload: {} }
  const deletion = { kind: 'deleteBoard', payload: {} }
  assert.deepEqual(allowedGuideActions('Как открыть бизнес?', [task, deletion]), [])
  assert.deepEqual(allowedGuideActions('Напомни проверить прогресс завтра в 19:00', [reminder, task]), [reminder])
  assert.deepEqual(allowedGuideActions('Да, создай задачу', [task, deletion]), [task])
  assert.deepEqual(allowedGuideActions('Составь план для пустой доски сразу, без уточнений.', [{ kind: 'createBoardPlan', payload: {} }]).map(x => x.kind), ['createBoardPlan'])
})

test('actual Timi route: memory and learned style isolation, model-generated advice and no unwanted writes', async (t) => {
  const originalFetch = globalThis.fetch
  const runtime = globalThis.useRuntimeConfig
  const previousCreateError = globalThis.createError
  globalThis.createError = createError
  const oldEnv = { ...process.env }
  const rows = new Map()
  const facts = new Map()
  const rules = new Map()
  const styles = new Map()
  const providerBodies = []
  const query = pg.Pool.prototype.query
  const config = { databaseUrl: 'postgresql://test:test@127.0.0.1:1/test',
    authSessionSecret: 'test-fixture-not-a-production-credential-for-signing', runtimeMode: 'production' }
  globalThis.useRuntimeConfig = () => config
  pg.Pool.prototype.query = async function (sql, params = []) {
    const statement = sql.replace(/\s+/g, ' ')
    if (statement.includes('FROM cof_users WHERE id =') && statement.includes('public_code, created_at')) {
      const id = params[0]
      const name = id.replace(/^google:synthetic-/, '')
      if (!['a', 'b', 'unpaid'].includes(name)) return { rows: [] }
      return { rows: [{ id, email: name + '@example.test', name, provider: 'google',
        public_code: '123456', created_at: '2026-01-01T00:00:00Z' }] }
    }
    if (statement.includes('SELECT expires_at FROM cof_subscriptions')) {
      const paid = ['a@example.test', 'b@example.test'].includes(params[0]) && params[0] === params[1]
      return { rows: paid ? [{ expires_at: new Date(Date.now() + 86400000) }] : [] }
    }
    if (statement.includes('SELECT approach FROM cof_ai_support_feedback')) return { rows: styles.has(params[0]) ? [{ approach: styles.get(params[0]) }] : [] }
    if (statement.includes('INSERT INTO cof_ai_support_feedback')) { styles.set(params[0], params[1]); return { rows: [{ user_id: params[0] }] } }
    if (statement.includes('DELETE FROM cof_ai_support_feedback')) styles.delete(params[0])
    if (statement.includes('WITH facts AS (')) {
      const row = facts.get(params[0]) ?? {}
      return { rows: Object.entries(row).filter(([, value]) => value.value).map(([field, value]) => ({ field, ...value })) }
    }
    if (statement.includes('MAX(forgotten_at)')) {
      const row = facts.get(params[0]) ?? {}
      return { rows: [{ cutoff: Object.values(row).map(value => value.forgotten_at).filter(Boolean).sort().at(-1) ?? null }] }
    }
    if (statement.includes('INSERT INTO cof_ai_user_facts')) {
      const explicit = statement.includes('former AS (')
      const id = params[0], field = params[1]
      const row = { ...facts.get(id) }
      if (!explicit && row[field]) return { rows: [] }
      const forget = statement.includes("SELECT id, $3, '', 'explicit'")
      row[field] = {
        source: explicit ? 'explicit' : 'automatic', confidence: explicit ? 1 : .9,
        observed_at: new Date().toISOString(), value: forget ? '' : params[explicit ? 3 : 2],
        ...(forget ? { forgotten_at: new Date().toISOString() } : {}),
      }
      facts.set(id, row)
      return { rows: [{ field }] }
    }
    if (statement.includes('WITH owned AS')) return { rows: [{ persisted_count: 2 }] }
    if (statement.includes('SELECT field, value FROM cof_ai_guide_profile')) {
      const row = rows.get(params[0]) ?? {}
      return { rows: Object.entries(row).map(([field, value]) => ({ field, value })) }
    }
    if (statement.includes('INSERT INTO cof_ai_guide_profile')) {
      const row = { ...rows.get(params[0]) }
      if (!row[params[1]] || statement.includes('DO UPDATE')) row[params[1]] = params[2]
      rows.set(params[0], row)
      return { rows: [{ field: params[1] }] }
    }
    if (statement.includes('DELETE FROM cof_ai_guide_profile WHERE user_id')) {
      const row = { ...rows.get(params[0]) }
      delete row[params[1]]
      rows.set(params[0], row)
      return { rows: [{ field: params[1] }] }
    }
    if (statement.includes("INSERT INTO cof_notification_rules") && statement.includes("'timi-guide-check-in'")) {
      rules.set(params[6], { at_time: params[1], weekday_mask: params[2], timezone: params[3], enabled: true })
      return { rows: [{ id: params[0] }] }
    }
    if (statement.includes("UPDATE cof_notification_rules SET enabled = FALSE") && params[0]) {
      const current = rules.get(params[0])
      if (current) rules.set(params[0], { ...current, enabled: false })
    }
    if (statement.includes("SELECT at_time, weekday_mask, timezone FROM cof_notification_rules")) {
      const row = rules.get(params[0])
      return { rows: row?.enabled ? [row] : [] }
    }
    return { rows: [] }
  }
  Object.assign(process.env, {
    AI_API_KEY: 'test-fixture-not-a-real-key', AI_MODEL: 'mock-model', AI_BASE_URL: 'https://api.openai.com/v1',
    AI_RATE_LIMIT_GUEST: '40', AI_RATE_LIMIT_USER: '50',
  })
  t.after(() => {
    globalThis.fetch = originalFetch
    globalThis.useRuntimeConfig = runtime
    if (previousCreateError === undefined) delete globalThis.createError
    else globalThis.createError = previousCreateError
    pg.Pool.prototype.query = query
    for (const k of Object.keys(process.env)) if (!(k in oldEnv)) delete process.env[k]
    Object.assign(process.env, oldEnv)
  })
  let forgetDuringReply = false
  globalThis.fetch = async (url, opts = {}) => {
    assert.equal(new URL(String(url)).hostname, 'api.openai.com')
    const request = JSON.parse(opts.body)
    providerBodies.push(request)
    if (forgetDuringReply) {
      forgetDuringReply = false
      assert.match(JSON.stringify(request.messages), /Ирина/)
      const forgotten = await send('Забудь имя', 'b')
      assert.match(forgotten.reply.message, /Удалил поле/)
      return Response.json({ choices: [{message:{content:JSON.stringify({message:'Ирина, вот ответ из старой памяти.',actions:[]})}}] })
    }
    if (request.tool_choice?.function?.name === 'submit_timi_result') {
      const result = {
        message: 'Можно начать с проверки спроса.', question: '', options: [], search: '',
        write: 'createBoardPlan', name: 'Пробный проект', branch: '',
        stages: [{ title: 'Проверить спрос', description: '', tasks: ['Опросить покупателей'], parent: -1 }],
      }
      const call = { id: 'test', type: 'function', function: { name: 'submit_timi_result', arguments: JSON.stringify(result) } }
      return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [call] } }] })
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      message: 'Можно начать с проверки спроса.',
      actions: [{ kind: 'createTask', payload: { title: 'Тестовое действие' } }],
      memory: ['Придуманное место жительства'],
    }) } }] })
  }
  const { default: handler } = await jiti.import('../server/api/ai/act.post.ts')
  const { sessionTokenFor } = await jiti.import('../server/utils/oauth.ts')
  const { resetDatabasePool } = await jiti.import('../server/utils/database.ts')
  t.after(() => resetDatabasePool())
  const token = id => sessionTokenFor({ id: 'google:synthetic-' + id, email: id + '@example.test', name: 'QA', avatar: '', provider: 'google' })
  const app = createApp()
  app.use('/act', handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const send = async (text, id, fields = {}, expectedStatus = 200) => {
    const headers = { 'content-type': 'application/json' }
    if (id) headers.authorization = 'Bearer ' + token(id)
    const response = await originalFetch('http://127.0.0.1:' + server.address().port + '/act', {
      method: 'POST', headers, body: JSON.stringify({ text, ...fields }),
    })
    const body = await response.json()
    assert.equal(response.status, expectedStatus, JSON.stringify(body))
    return body
  }
  // Free signed-in usage is metered independently of paid accounts.
  app.use('/demo-quota', (await jiti.import('../server/api/ai/demo-quota.get.ts')).default)
  const quota = async id => (await originalFetch('http://127.0.0.1:' + server.address().port + '/demo-quota', { headers: { authorization: 'Bearer ' + token(id) } })).json()
  assert.equal((await quota('unpaid')).remaining, 3)
  assert.equal((await quota('a')).remaining, null)
  for (const remaining of [2, 1, 0]) {
    const unpaid = await send('Что ты помнишь?', 'unpaid')
    assert.equal(unpaid.demoQuota.remaining, remaining)
  }
  const blocked = await send('Посоветуй первый шаг для поездки.', 'unpaid', {}, 429)
  assert.equal(blocked.data.code, 'TIMI_DEMO_LIMIT')
  assert.equal((await quota('unpaid')).remaining, 0)
  assert.equal((await quota('a')).remaining, null)
  assert.equal(providerBodies.length, 0)
  assert.match((await send('Запомни: город — Казань', 'a')).reply.message, /Казань/)
  assert.match((await send('Что ты помнишь?', 'b')).reply.message, /ничего/)
  assert.match((await send('Что ты помнишь?')).reply.message, /войти|войди/i)
  assert.match((await send('Обнови город: Пермь', 'a')).reply.message, /Пермь/)
  assert.match((await send('Мне помогает один шаг', 'a')).reply.message, /Один короткий/)
  assert.match((await send('Покажи мой стиль поддержки', 'b')).reply.message, /не задано/)
  assert.equal(providerBodies.length, 0)
  const next = await send('Что дальше?', 'a', { snapshot: board })
  assert.equal(next.reply.message, 'Можно начать с проверки спроса.')
  assert.deepEqual(next.reply.actions, [])
  assert.deepEqual(next.reply.memory, [])
  assert.ok(providerBodies[0].messages.some(x => /кандидат|предварительная подсказка/iu.test(x.content) && x.content.includes('Написать двум площадкам')))
  assert.ok(providerBodies[0].messages.some(x => x.content.includes('Один короткий, выполнимый шаг')))
  assert.match((await send('Мне помогают вопросы', 'a')).reply.message, /точный вопрос/)
  await send('Поддержи меня', 'a', { snapshot: board })
  assert.ok(providerBodies[1].messages.some(x => x.content.includes('один точный вопрос')))
  assert.match((await send('Забудь мой стиль поддержки', 'a')).reply.message, /Сбросил/)
  assert.equal(styles.size, 0)
  const answered = await send('Я живу в Томске. Хочу открыть своё дело.', 'a')
  assert.equal(providerBodies[2].tool_choice.function.name, 'submit_timi_result')
  assert.match(answered.reply.message, /Проверить спрос/)
  assert.deepEqual(answered.reply.actions, [])
  assert.ok(answered.memory.some(value => /город(?: проживания)?: Пермь/.test(value)))
  assert.match(providerBodies[2].messages[2].content, /Пермь/)
  await send('Забудь мой город', 'a')
  const later = await send('Посоветуй первый шаг для поездки.', 'a', {
    localMemory: ['город: Пермь'],
    history: [{ role: 'user', text: 'Обнови город: Пермь' }, { role: 'assistant', text: 'Запомнил: город — Пермь.' }],
  })
  assert.deepEqual(later.memory, [])
  assert.doesNotMatch(JSON.stringify(providerBodies[3].messages), /Пермь|Пользователь явно выбрал стиль поддержки/)
  assert.equal(facts.get('google:synthetic-a')?.city?.value, '')
  assert.match((await send('Проверяй прогресс по понедельникам в 19:00', 'a', { snapshot: { timezone: 'Europe/Moscow' } })).reply.message, /понедельникам в 19:00/)
  assert.match((await send('Покажи ритм проверки', 'b')).reply.message, /выключены/)
  assert.match((await send('Проверяй прогресс по будням в 20:00', 'a', { snapshot: { timezone: 'Europe/Moscow' } })).reply.message, /будням в 20:00/)
  assert.equal(rules.size, 1)
  await send('Отключи проверки прогресса', 'a')
  assert.match((await send('Покажи ритм проверки', 'a')).reply.message, /выключены/)
  assert.equal(providerBodies.length, 4)
  // Two independent authenticated turns: a forget committed while the model
  // is responding prevents old private context and widgets from being delivered.
  await send('Запомни: имя — Ирина', 'b')
  forgetDuringReply = true
  const outdated = await send('Посоветуй первый шаг для проекта.', 'b')
  assert.match(outdated.reply.message, /Постоянная память изменилась/)
  assert.doesNotMatch(JSON.stringify(outdated), /Ирина/)
  assert.equal(outdated.persisted,false)
  assert.deepEqual(outdated.reply.actions,[])
  assert.equal(providerBodies.length,5)
  const exampleBefore = {...facts.get('google:synthetic-a')}
  await send('Например. Меня зовут Ирина. Мне 28 лет.', 'a')
  assert.deepEqual(facts.get('google:synthetic-a'),exampleBefore)
  const rejected = await send('Запомни: меня зовут Алексей и мне 28 лет','a')
  assert.match(rejected.reply.message,/Ничего не сохранил.*один факт/u)
  assert.deepEqual(facts.get('google:synthetic-a'),exampleBefore)
  assert.equal(providerBodies.length,6)
  await send('Меня зовут Алексей и мне 28 лет','a')
  assert.equal(facts.get('google:synthetic-a')?.name?.value,'Алексей')
  assert.equal(facts.get('google:synthetic-a')?.age?.value,'28')
  assert.equal(facts.get('google:synthetic-b')?.age,undefined)
  assert.equal(providerBodies.length,7)
})
test('cadence requires opt-in and a named time, with valid timezone', () => {
  assert.equal(parseGuideCheckIn('Расскажи о способах отслеживать прогресс'), null)
  assert.deepEqual(parseGuideCheckIn('Проверяй прогресс'), { kind: 'help' })
  assert.equal(parseGuideCheckIn('Тими, проверяй прогресс по воскресеньям в 08:15').weekdayMask, 1)
  assert.equal(guideTimeZone('Europe/Moscow'), 'Europe/Moscow')
  assert.equal(guideTimeZone('Moon/NewTown'), null)
})
