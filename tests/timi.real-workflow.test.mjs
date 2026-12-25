import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { createJiti } from 'jiti'

const url = process.env.COF_TEST_POSTGRES_URL
test('coffee shop: logged-in HTTP workflow, plan, stage, task, conflict, memory and new session', { skip: !url }, async (t) => {
  const dbUrl = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(dbUrl.hostname))
  assert.match(dbUrl.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const originals = { fetch: globalThis.fetch, cfg: globalThis.useRuntimeConfig, handler: globalThis.defineEventHandler, error: globalThis.createError, env: { ...process.env } }
  const runtime = { runtimeMode: 'production', databaseUrl: url, authSessionSecret: randomBytes(48).toString('hex'), subscriptionOwnerAccountId: '', public: { webAppUrl: 'http://127.0.0.1' } }
  Object.assign(globalThis, { useRuntimeConfig: () => runtime, defineEventHandler, createError })
  Object.assign(process.env, { TIMI_AI_PROVIDER: 'polza', TIMI_POLZA_API_KEY: 'synthetic-e2e-no-external-call', AI_NATIVE_TOOLS: '0', AI_RATE_LIMIT_USER: '50', TURNSTILE_SECRET_KEY: '', NUXT_PUBLIC_TURNSTILE_SITE_KEY: '' })
  const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const { workspaceFingerprint } = await jiti.import('../server/utils/timiSyncGuard.ts')
  const router = createRouter()
  for (const [method, path, source] of [
    ['post', '/api/auth/login', '../server/api/auth/login.post.ts'],
    ['get', '/api/auth/session', '../server/api/auth/session.get.ts'],
    ['post', '/api/sync', '../server/api/sync.post.ts'],
    ['get', '/api/sync', '../server/api/sync.get.ts'],
    ['post', '/api/ai/act', '../server/api/ai/act.post.ts'],
    ['post', '/api/ai/receipt', '../server/api/ai/receipt.post.ts'],
    ['get', '/api/ai/chats', '../server/api/ai/chats.get.ts'],
    ['get', '/api/ai/chats/:id', '../server/api/ai/chats/[id].get.ts'],
  ]) router[method](path, (await jiti.import(source)).default)
  const app = createApp()
  app.use(router)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  t.after(async () => {
    globalThis.fetch = originals.fetch
    globalThis.useRuntimeConfig = originals.cfg
    globalThis.defineEventHandler = originals.handler
    globalThis.createError = originals.error
    for (const key of Object.keys(process.env)) if (!(key in originals.env)) delete process.env[key]
    Object.assign(process.env, originals.env)
    db.resetDatabasePool()
    await new Promise(resolve => server.close(resolve))
  })

  let proposed = []
  let modelCalls = 0
  globalThis.fetch = async (target, options) => {
    const targetUrl = typeof target === 'string' ? target : target.url ?? String(target)
    assert.equal(targetUrl, 'https://polza.ai/api/v1/chat/completions', 'no other external request is permitted')
    assert.ok(proposed.length, 'unexpected model call')
    const request = JSON.parse(options.body)
    modelCalls++
    const message = 'Подготовил конкретные изменения для открытия кофейни. Проверь результат сохранения на доске.'
    if (request.tool_choice?.function?.name === 'submit_timi_result') {
      const current = proposed[0]?.payload
      return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'fixture-call', type: 'function', function: { name: 'submit_timi_result', arguments: JSON.stringify({ message, question: '', options: [], stages: current?.stages ?? [], search: '', write: 'createBoardPlan', name: current?.name ?? '', branch: '' }) } }] } }] })
    }
    const last = request.messages?.at(-1)?.content
    if (typeof last === 'string' && last.includes('constraints') && last.includes('priority')) return Response.json({ choices: [{ message: { content: JSON.stringify({ constraints: [], risks: [], priority: 'Открытие кофейни' }) } }] })
    return Response.json({ choices: [{ message: { content: JSON.stringify({ message, question: null, options: [], actions: proposed }) } }] })
  }
  async function account(name) {
    const email = 'scenario-' + randomUUID() + '@example.invalid'
    const password = 'Test-only-' + randomBytes(12).toString('hex')
    const registration = await auth.createPendingRegistration(email, password, name, 'test-terms')
    const user = await auth.verifyEmailCode(email, registration.code)
    return { email, password, id: user.id }
  }
  async function call(path, { cookie = '', body, status = 200 } = {}) {
    const response = await originals.fetch(origin + path, { method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    const data = await response.json()
    assert.equal(response.status, status, path + ': ' + JSON.stringify(data).slice(0, 600))
    return { data, cookie: response.headers.getSetCookie().map(s => s.split(';')[0]).join('; ') }
  }
  const owner = await account('Ирина')
  const visitor = await account('Мария')
  runtime.subscriptionOwnerAccountId = owner.id
  const login = async (user) => {
    const result = await call('/api/auth/login', { body: { email: user.email, password: user.password } })
    assert.equal(result.data.user.id, user.id)
    assert.ok(result.cookie)
    return result.cookie
  }
  let cookie = await login(owner)
  const stranger = await login(visitor)
  assert.equal((await call('/api/auth/session', { cookie })).data.user.id, owner.id)
  assert.deepEqual((await call('/api/sync', { cookie: stranger })).data, {})
  let current = { branches: { boards: [{ id: 'inbox-' + randomUUID(), name: 'Входящие', revision: 1, branches: [], edges: [] }] }, tasks: { tasks: [] } }
  let activeId = current.branches.boards[0].id
  const sync = async (state, tag = {}, status = 200) => call('/api/sync', { cookie, status, body: { userId: owner.id, ...state, ...tag } })
  assert.equal((await sync(current)).data.persisted, true)
  let chatId = randomUUID()
  const snapshot = () => ({
    activeBoard: { id: activeId, name: current.branches.boards.find(b => b.id === activeId).name },
    activeBoardOnly: false, boardsPartial: false, readOnly: false,
    boards: current.branches.boards.map(b => ({ id: b.id, name: b.name, role: 'owner', revision: b.revision,
      branchNodes: b.branches.map(n => ({id:n.id,name:n.displayName})),
      stages: b.branches.flatMap(n=>n.milestones.map(s => ({id:s.id,title:s.name,status:s.status,taskIds:s.taskIds}))) })),
    tasks: current.tasks.tasks.map(x=>({ ...x, boardIds: current.branches.boards.filter(b => b.branches.some(n => (n.directTaskIds||[]).includes(x.id) || n.milestones.some(s=>s.taskIds.includes(x.id)))).map(b=>b.id) })),
    habits: []
  })
  const receipt = async (requestId, otherCookie = cookie, status = 200) => (await call('/api/ai/receipt', { cookie: otherCookie, body: { requestId }, status })).data
  async function propose(text, actions) {
    proposed = actions
    const requestId = randomUUID()
    const { data } = await call('/api/ai/act', { cookie, body: { text, snapshot: snapshot(), chatId, requestId } })
    proposed = []
    assert.ok(data.actionReceipt, 'no authorized receipt: ' + JSON.stringify(data.reply).slice(0, 700))
    assert.equal(data.actionReceipt.requestId, requestId)
    assert.ok(data.reply.actions.length)
    chatId = data.chatId
    assert.equal((await receipt(requestId)).status, 'pending', 'must not claim success before sync')
    return { requestId, actions: data.reply.actions, before: workspaceFingerprint(current) }
  }
  async function apply(proposal, next) {
    const result = await sync(next, { timiRequestId: proposal.requestId, timiBaseFingerprint: proposal.before })
    assert.equal(result.data.persisted, true)
    assert.equal(result.data.timiRequestId, proposal.requestId)
    const observed = (await call('/api/sync', { cookie })).data
    assert.deepEqual(observed, next)
    const proof = await receipt(proposal.requestId)
    assert.equal(proof.status, 'verified', JSON.stringify(proof))
    assert.equal(proof.verifiedCount, proposal.actions.length)
    current = observed
  }
  const stages = [
    { title: 'Проверка помещения', description: 'Оценка аренды', tasks: ['Осмотреть помещение'], parent: -1 },
    { title: 'Запуск продаж', description: 'Подготовка открытия', tasks: ['Составить меню'], parent: 0 }
  ]
  const plan = await propose('Создай доску Кофейня с планом открытия', [{ kind: 'createBoardPlan', payload: { name: 'Кофейня', stages } }])
  assert.equal(plan.actions[0].kind, 'createBoardPlan')
  assert.equal(plan.actions[0].payload.name, 'Кофейня')
  const ready = structuredClone(current)
  const boardId = randomUUID(), rootId = randomUUID()
  const returnedStages = plan.actions[0].payload.stages
  const stageRows = returnedStages.map(s => ({ id: randomUUID(), name: s.title, description: s.description, status: 'active', taskIds: s.tasks.map(title => {
    const item = { id: randomUUID(), title, type: 'TASK_WEEK', done: false }
    ready.tasks.tasks.push(item)
    return item.id
  }) }))
  ready.branches.boards.push({ id: boardId, name: 'Кофейня', revision: 1, branches: [{ id: rootId, displayName: 'Кофейня', milestones: stageRows, directTaskIds: [] }],
    edges: stageRows.map((s, i) => ({ id: randomUUID(), source: Number.isInteger(returnedStages[i].parent) && returnedStages[i].parent >= 0 ? stageRows[returnedStages[i].parent].id : rootId, target: s.id })) })
  await apply(plan, ready)
  activeId = boardId
  assert.equal((await receipt(plan.requestId, stranger, 404)).statusCode, 404)
  assert.equal((await call('/api/sync', { cookie: stranger })).data.branches, undefined)
  const stage = stageRows[0]
  const update = await propose('Переименуй этап Проверка помещения в Проверка договора аренды', [{ kind: 'updateMilestone', payload: { id: stage.id, boardId, name:'Проверка договора аренды' } }])
  assert.equal(update.actions[0].kind, 'updateMilestone')
  const edited = structuredClone(current)
  edited.branches.boards.find(b=>b.id===boardId).branches[0].milestones[0].name='Проверка договора аренды'
  await apply(update, edited)
  const task = await propose('Добавь задачу Позвонить арендодателю на доску Кофейня', [{ kind:'createTask', payload:{title:'Позвонить арендодателю',boardId,type:'TASK_DAY'} }])
  const newer = structuredClone(current)
  newer.branches.boards.find(b=>b.id===boardId).branches[0].milestones[1].description='Ручная правка со второго сеанса'
  await sync(newer)
  const stale = structuredClone(current)
  stale.tasks.tasks.push({id:randomUUID(),title:'Позвонить арендодателю',type:'TASK_DAY',done:false})
  stale.branches.boards.find(b=>b.id===boardId).branches[0].directTaskIds.push(stale.tasks.tasks.at(-1).id)
  await sync(stale,{timiRequestId:task.requestId,timiBaseFingerprint:task.before},409)
  assert.deepEqual((await call('/api/sync',{cookie})).data,newer)
  current=newer
  const retry=await propose('Добавь задачу Позвонить арендодателю на доску Кофейня',[{kind:'createTask',payload:{title:'Позвонить арендодателю',boardId,type:'TASK_DAY'}}])
  const after=structuredClone(current)
  after.tasks.tasks.push({id:randomUUID(),title:'Позвонить арендодателю',type:retry.actions[0].payload.type||'TASK_DAY',done:false})
  after.branches.boards.find(b=>b.id===boardId).branches[0].directTaskIds.push(after.tasks.tasks.at(-1).id)
  await apply(retry,after)
  const memory=await call('/api/ai/act',{cookie,body:{text:'Запомни: имя: Ирина',chatId,requestId:randomUUID(),snapshot:snapshot()}})
  assert.match(memory.data.reply.message,/Ирина/)
  cookie=await login(owner)
  assert.deepEqual((await call('/api/sync',{cookie})).data,after)
  const recalled=await call('/api/ai/act',{cookie,body:{text:'Что ты обо мне помнишь',chatId:randomUUID(),requestId:randomUUID(),snapshot:snapshot()}})
  assert.match(recalled.data.reply.message,/Ирина/)
  const history=await call('/api/ai/chats/'+chatId,{cookie})
  assert.ok(history.data.messages.some(m=>/Проверка помещения/.test(m.text)))
  const alienHistory=await call('/api/ai/chats/'+chatId,{cookie:stranger})
  assert.deepEqual(alienHistory.data.messages,[])
  assert.ok(modelCalls >= 4)
  t.diagnostic('Verified: real login, 2 stages, 3 tasks, plan receipt, rename, 409 conflict preserving external edit, retry, new login, saved memory and owner isolation. Only model responses were deterministic fixtures; no paid calls.')
})
