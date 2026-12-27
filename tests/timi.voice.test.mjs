import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createApp, createError, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'

const root = fileURLToPath(new URL('../', import.meta.url))
const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })
const { parseTimiVoice, MAX_TIMI_VOICE_BODY, transcribeTimiAudio } = await jiti.import('../server/utils/timiVoice.ts')

const { issueTimiSpeech, verifyTimiSpeech, speechWordCues } = await jiti.import('../server/utils/timiSpeech.ts')
const mp3 = Buffer.from('4944330000000000000000000000000001020304','hex').toString('base64')
const m4a = Buffer.from('00000014667479704d344120000000004d344120', 'hex')
const webm = Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b8dae8b8381028686415f4f5055531f43b67586010203040506', 'hex')

test('заголовки разрешают микрофон своему источнику и воспроизведение ответов Тими через blob URL', () => {
  const headers = readFileSync(new URL('../deploy/nginx/snippets/cof-security-headers.conf', import.meta.url), 'utf8')
  const permissions = headers.match(/^add_header Permissions-Policy "([^"]+)" always;/m)?.[1]
  assert.deepEqual(permissions?.split(/,\s*/).sort(), [
    'camera=()', 'geolocation=()', 'microphone=(self)', 'payment=()', 'unload=()', 'usb=()',
  ])
  const csp = headers.match(/^add_header Content-Security-Policy "([^"]+)" always;/m)?.[1]
  assert.deepEqual(csp?.split(/;\s*/).filter(rule => rule.startsWith('media-src ')), ["media-src 'self' blob:"])
  const nuxt = readFileSync(new URL('../nuxt.config.ts', import.meta.url), 'utf8')
  assert.match(nuxt, /"media-src 'self' blob: https:\/\/upload\.wikimedia\.org"/)
})

test('принимает M4A и WebM с Opus, отклоняет произвольные файлы и URL', () => {
  assert.deepEqual(parseTimiVoice(m4a.toString('base64')), m4a)
  assert.deepEqual(parseTimiVoice(webm.toString('base64')), webm)
  assert.equal(parseTimiVoice(webm.subarray(0, -4).toString('base64')), null)
  assert.equal(parseTimiVoice('https://example.test/recording.m4a'), null)
  assert.equal(parseTimiVoice(Buffer.alloc(100).toString('base64')), null)
  assert.equal(parseTimiVoice(Buffer.alloc(650_000).toString('base64')), null)
})

test('голосовой маршрут защищён, отправляет только запись, возвращает текст и не подменяет модель', async (t) => {
  const prior = { ...process.env }
  const runtime = globalThis.useRuntimeConfig
  const fetchReal = globalThis.fetch
  const previousCreateError = globalThis.createError
  const { resetDatabasePool } = await jiti.import('../server/utils/database.ts')
  const query = pg.Pool.prototype.query
  globalThis.createError = createError
  globalThis.useRuntimeConfig = () => ({ databaseUrl: 'postgresql://test:test@127.0.0.1:1/test', authSessionSecret: 'isolated-test-fixture-secret-with-enough-bytes', runtimeMode: 'production' })
  pg.Pool.prototype.query = async function (sql, params = []) {
    const statement = sql.replace(/\s+/g, ' ')
    if (statement.includes('FROM cof_users WHERE id =') && statement.includes('public_code, created_at')) {
      const id = params[0]
      const name = id.replace(/^google:synthetic-/, '')
      if (!['voice', 'another', 'unpaid'].includes(name)) return { rows: [] }
      return { rows: [{ id, email: name + '@example.test', name, provider: 'google',
        public_code: '123456', created_at: '2026-01-01T00:00:00Z' }] }
    }
    if (statement.includes('SELECT expires_at FROM cof_subscriptions')) {
      const paid = ['voice@example.test', 'another@example.test'].includes(params[0]) && params[0] === params[1]
      return { rows: paid ? [{ expires_at: new Date(Date.now() + 86400000) }] : [] }
    }
    return { rows: [] }
  }
  for (const key of ['AI_TRANSCRIPTION_MODEL', 'AI_TRANSCRIPTION_BASE_URL', 'TIMI_AI_MODEL', 'TIMI_OPENAI_API_KEY', 'TIMI_ELEVENLABS_API_KEY', 'TIMI_ELEVENLABS_VOICE_ID', 'TIMI_TTS_PROVIDER', 'TIMI_MINIMAX_API_KEY', 'MINIMAX_API_KEY', 'TIMI_MINIMAX_VOICE_ID', 'TIMI_AI_PROVIDER', 'TIMI_POLZA_API_KEY', 'POLZA_AI_API_KEY', 'TIMI_POLZA_CHAT_MODEL', 'TIMI_POLZA_TTS_API_KEY', 'TIMI_POLZA_VOICE', 'AI_VISION_MODEL', 'AI_VISION_API_KEY', 'AI_VISION_BASE_URL']) delete process.env[key]
  process.env.AI_TRANSCRIPTION_API_KEY = 'test-fixture-voice-key'
  process.env.AI_API_KEY = 'test-fixture-chat-key'
  process.env.AI_MODEL = 'same-timi'
  process.env.AI_BASE_URL = 'https://api.openai.com/v1'
  process.env.AI_RATE_LIMIT_USER = '50'
  t.after(() => {
    resetDatabasePool()
    pg.Pool.prototype.query = query
    if (previousCreateError === undefined) delete globalThis.createError
    else globalThis.createError = previousCreateError
    globalThis.useRuntimeConfig = runtime
    globalThis.fetch = fetchReal
    for (const k of Object.keys(process.env)) if (!(k in prior)) delete process.env[k]
    Object.assign(process.env, prior)
  })
  let providersCalled = 0
  let expectedAudio = m4a
  globalThis.fetch = async (target, options) => {
    providersCalled++
    assert.equal(options.redirect, 'error')
    if (String(target).startsWith('https://polza.ai/api/v1/')) {
      assert.equal(options.headers.authorization, 'Bearer fixture-polza-key')
      if (String(target).endsWith('/audio/transcriptions')) {
        assert.equal(options.body.get('model'), 'openai/whisper-large-v3-turbo')
        assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()), webm)
        assert.deepEqual([...options.body.keys()].sort(), ['file', 'model', 'response_format'])
        return Response.json({ text: 'Привет, Тими!' })
      }
      const payload = JSON.parse(options.body)
      if (String(target).endsWith('/audio/speech')) {
        assert.equal(payload.model, 'openai/gpt-4o-mini-tts')
        assert.equal(payload.voice, 'alloy')
        assert.equal(payload.response_format, 'mp3')
        assert.equal(payload.input, 'Привет! Чем помочь?')
        assert.equal(typeof payload.instructions, 'string')
        return new Response(Buffer.from(mp3, 'base64'), { headers: { 'content-type': 'audio/mpeg' } })
      }
      assert.equal(String(target), 'https://polza.ai/api/v1/chat/completions')
      assert.equal(payload.model, 'openai/gpt-6-luna')
      assert.equal(payload.reasoning_effort, 'none')
      assert.equal(typeof payload.max_completion_tokens, 'number')
      if (Array.isArray(payload.messages[1]?.content)) {
        const content = payload.messages[1].content
        assert.equal(content[0].text, 'Что на фото?')
        assert.match(content[1].image_url.url, /^data:image\/png;base64,/)
        return Response.json({ choices: [{ message: { content: JSON.stringify({ message: 'На фото список задач.' }) } }] })
      }
      assert.match(JSON.stringify(payload.messages), /распознанная речь/)
      return Response.json({ choices: [{ message: { content: JSON.stringify({ message: 'Привет! Чем помочь?' }) } }] })
    }
    if (String(target).endsWith('/audio/transcriptions')) {
      assert.equal(String(target), 'https://api.openai.com/v1/audio/transcriptions')
      assert.equal(options.body.get('model'), 'fixture-asr')
      assert.equal(options.body.get('file').type, expectedAudio === m4a ? 'audio/mp4' : 'audio/webm')
      assert.equal(options.body.get('file').name, expectedAudio === m4a ? 'voice.m4a' : 'voice.webm')
      assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()), expectedAudio)
      assert.equal([...options.body.keys()].sort().join(','), 'file,model,response_format')
      return Response.json({ text: 'Создай задачу купить молоко' })
    }
    const request = JSON.parse(options.body)
    if (String(target) === 'https://api.minimax.io/v1/t2a_v2') {
      assert.equal(options.headers.authorization, 'Bearer fixture-minimax-key')
      assert.equal(request.voice_setting.voice_id, 'timi-minimax-fixture')
      assert.equal(request.model, 'speech-2.8-turbo')
      assert.equal(request.language_boost, 'Russian')
      return Response.json({ base_resp: { status_code: 0 }, data: { audio: Buffer.from(mp3, 'base64').toString('hex') } })
    }
    if (String(target).startsWith('https://api.elevenlabs.io/')) {
      assert.match(String(target), /voice-fixture-id\/with-timestamps/)
      assert.equal(options.headers['xi-api-key'], 'fixture-eleven-key')
      assert.deepEqual(request, { model_id: 'eleven_v4', text: 'Голосовая команда не применена. Ничего не изменил. Отправь команду текстом.', language_code: 'ru' })
      return Response.json({ audio_base64: mp3, alignment: { characters: ['Д','а',' ','Н','е','т'], character_start_times_seconds: [0,.07,.15,.25,.3,.35] } })
    }
    assert.equal(request.model, 'gpt-5.4-mini')
    assert.equal(request.reasoning_effort, 'none')
    assert.equal(typeof request.max_completion_tokens, 'number')
    assert.equal(request.max_tokens, undefined)
    assert.equal(request.temperature, undefined)
    assert.match(JSON.stringify(request.messages), /распознанная речь/)
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      message: 'Отправь команду текстом, чтобы создать задачу.',
      actions: [{ kind: 'createTask', payload: { title: 'Купить молоко' } }],
    }) } }] })
  }
  const { sessionTokenFor } = await jiti.import('../server/utils/oauth.ts')
  const { default: status } = await jiti.import('../server/api/ai/voice.get.ts')
  const { default: voice } = await jiti.import('../server/api/ai/voice.post.ts')
  const { default: speech } = await jiti.import('../server/api/ai/speech.post.ts')
  const { default: vision } = await jiti.import('../server/api/ai/vision.post.ts')
  const { default: visionStatus } = await jiti.import('../server/api/ai/vision.get.ts')
  const { default: act } = await jiti.import('../server/api/ai/act.post.ts')
  const app = createApp()
  app.use('/status', status)
  app.use('/voice', voice)
  app.use('/speech', speech)
  app.use('/vision-status', visionStatus)
  app.use('/vision', vision)
  app.use('/act', act)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = 'http://127.0.0.1:' + server.address().port
  const authorization = 'Bearer ' + sessionTokenFor({ id: 'google:synthetic-voice', email: 'voice@example.test', name: 'QA', avatar: '', provider: 'google' })
  const headers = { 'content-type': 'application/json', authorization }
  const send = (path, body, requestHeaders = headers) => fetchReal(base + path, { method: 'POST', headers: requestHeaders, body: JSON.stringify(body) })
  assert.equal((await send('/voice', {}, {})).status, 401)
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: false })
  assert.equal((await send('/voice', { audio: m4a.toString('base64') })).status, 503)
  assert.equal(providersCalled, 0)
  process.env.AI_TRANSCRIPTION_MODEL = 'fixture-asr'
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: false })
  Object.assign(process.env, { TIMI_TTS_PROVIDER: 'elevenlabs', TIMI_AI_MODEL: 'gpt-5.4-mini', TIMI_OPENAI_API_KEY: 'fixture-openai', TIMI_ELEVENLABS_API_KEY: 'fixture-eleven-key', TIMI_ELEVENLABS_VOICE_ID: 'voice-fixture-id' })
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: true })
  const unpaid = 'Bearer ' + sessionTokenFor({ id: 'google:synthetic-unpaid', email: 'unpaid@example.test', name: 'QA', avatar: '', provider: 'google' })
  const denied = await send('/act', { text: 'Создай задачу купить молоко', inputMode: 'voice' }, { ...headers, authorization: unpaid })
  assert.equal(denied.status, 403)
  assert.equal((await denied.json()).data.code, 'SUBSCRIPTION_REQUIRED')
  assert.equal(providersCalled, 0)
  assert.equal((await send('/voice', { audio: 'not audio' })).status, 400)
  const large = new TextEncoder().encode(JSON.stringify({ audio: 'A'.repeat(MAX_TIMI_VOICE_BODY) }))
  const stream = new ReadableStream({ start(c) { c.enqueue(large.subarray(0, 100)); c.enqueue(large.subarray(100)); c.close() } })
  assert.equal((await fetchReal(base + '/voice', { method: 'POST', headers, body: stream, duplex: 'half' })).status, 413)
  assert.equal(providersCalled, 0)
  const heard = await send('/voice', { audio: m4a.toString('base64') })
  assert.equal(heard.status, 200)
  assert.equal(heard.headers.get('cache-control'), 'no-store')
  const { text } = await heard.json()
  const replyResponse = await send('/act', { text, inputMode: 'voice' })
  assert.equal(replyResponse.status, 200)
  const { reply, speech: grant } = await replyResponse.json()
  assert.equal(reply.message, 'Голосовая команда не применена. Ничего не изменил. Отправь команду текстом.')
  assert.deepEqual(reply.actions, [])
  assert.equal((await send('/act', { text, inputMode: 'voice' }, { 'content-type': 'application/json' })).status, 401)
  const opted = await (await send('/act', { text: 'Поддерживай меня по будням в 09:00', inputMode: 'voice' })).json()
  assert.match(opted.reply.message, /расписание.*текстом/)
  const memory = await (await send('/act', { text: 'Запомни: город — Казань', inputMode: 'voice' })).json()
  assert.match(memory.reply.message, /настройку.*текстом/i)
  assert.equal(providersCalled, 2)
  assert.equal((await send('/speech', grant, {})).status, 401)
  assert.equal((await send('/speech', { ...grant, text: 'Чужой текст' })).status, 403)
  const another = 'Bearer ' + sessionTokenFor({ id: 'google:synthetic-another', email: 'another@example.test', name: 'QA', avatar: '', provider: 'google' })
  assert.equal((await send('/speech', grant, { ...headers, authorization: another })).status, 403)
  const issuedInPast = issueTimiSpeech('google:synthetic-voice', 'Старый ответ', null, Date.now() - 181_000)
  assert.equal(verifyTimiSpeech('google:synthetic-voice', issuedInPast.text, issuedInPast.grant), false)
  assert.equal(providersCalled, 2)
  const audio = await send('/speech', grant)
  assert.equal(audio.status, 200)
  assert.equal(audio.headers.get('cache-control'), 'no-store')
  const played = await audio.json()
  assert.equal(played.audio, mp3)
  assert.deepEqual(played.cues.map(cue => cue.at), [0, .25])
  assert.deepEqual(speechWordCues({ characters: ['А'], character_start_times_seconds: [Infinity] }), [])
  assert.equal(providersCalled, 3)
  process.env.TIMI_TTS_PROVIDER = 'minimax'
  delete process.env.TIMI_MINIMAX_VOICE_ID
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: false })
  assert.equal((await send('/speech', grant)).status, 503)
  assert.equal(providersCalled, 3, 'нет автоматической подмены провайдера')
  Object.assign(process.env, { TIMI_MINIMAX_API_KEY: 'fixture-minimax-key', TIMI_MINIMAX_VOICE_ID: 'timi-minimax-fixture' })
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: true })
  assert.equal((await send('/speech', grant)).status, 403, 'смена голосового профиля требует нового ответа')
  const minimaxGrant = issueTimiSpeech('google:synthetic-voice', grant.text)
  const minimax = await send('/speech', minimaxGrant)
  assert.equal(minimax.status, 200)
  assert.deepEqual(await minimax.json(), { audio: mp3, cues: [] })
  assert.equal(providersCalled, 4)
  expectedAudio = webm
  assert.equal((await send('/voice', { audio: webm.toString('base64') })).status, 200)
  assert.equal(providersCalled, 5)

  // Existing Polza key alone enables supported premium media. The legacy key
  // is deliberately still present: it must never be sent to Polza.
  for (const key of ['AI_TRANSCRIPTION_MODEL', 'AI_TRANSCRIPTION_API_KEY', 'TIMI_MINIMAX_API_KEY', 'TIMI_MINIMAX_VOICE_ID', 'TIMI_TTS_PROVIDER']) delete process.env[key]
  Object.assign(process.env, { TIMI_AI_PROVIDER: 'polza', TIMI_POLZA_API_KEY: 'fixture-polza-key' })
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: true })
  assert.deepEqual(await (await fetchReal(base + '/vision-status', { headers })).json(), { available: true })
  const nonPremium = { ...headers, authorization: unpaid }
  assert.deepEqual(await (await fetchReal(base + '/status', { headers: nonPremium })).json(), { available: false })
  assert.deepEqual(await (await fetchReal(base + '/vision-status', { headers: nonPremium })).json(), { available: false })
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), Buffer.alloc(24)]).toString('base64')
  assert.equal((await send('/vision', { image: png }, nonPremium)).status, 403)
  assert.equal((await send('/voice', { audio: webm.toString('base64') }, nonPremium)).status, 403)
  assert.equal(providersCalled, 5)
  const polzaHeard = await send('/voice', { audio: webm.toString('base64') })
  assert.equal(polzaHeard.status, 200)
  const polzaReply = await send('/act', { ...(await polzaHeard.json()), inputMode: 'voice' })
  assert.equal(polzaReply.status, 200)
  const updated = await polzaReply.json()
  assert.equal(updated.reply.message, 'Привет! Чем помочь?')
  assert.deepEqual(updated.reply.actions, [])
  const speechResponse = await send('/speech', updated.speech)
  assert.equal(speechResponse.status, 200)
  assert.deepEqual(await speechResponse.json(), { audio: mp3, cues: [] })
  const polzaVision = await send('/vision', { image: png, text: 'Что на фото?' })
  assert.equal(polzaVision.status, 200)
  assert.deepEqual(await polzaVision.json(), { message: 'На фото список задач.' })
  assert.equal(providersCalled, 9)
  process.env.TIMI_TTS_PROVIDER = 'minimax'
  assert.deepEqual(await (await fetchReal(base + '/status', { headers })).json(), { available: false })
  assert.equal(providersCalled, 9, 'explicit unavailable custom voice must not fall through')
})


test('Whisper failover preserves original bytes and uses one bounded same-provider fallback', async () => {
  const config={baseUrl:'https://polza.ai/api/v1',model:'openai/whisper-large-v3-turbo',key:'fixture-voice'}
  const calls=[]
  const signal=new AbortController().signal
  const result=await transcribeTimiAudio(config,m4a,signal,async(url,options)=>{
    assert.equal(url,'https://polza.ai/api/v1/audio/transcriptions')
    assert.equal(options.signal,signal)
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.authorization,'Bearer fixture-voice')
    assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()),m4a)
    calls.push(options.body.get('model'))
    return calls.length===1 ? new Response(null,{status:503}) : Response.json({text:'fixture'})
  })
  assert.deepEqual(calls,['openai/whisper-large-v3-turbo','openai/whisper-large-v3'])
  assert.deepEqual(result,{text:'fixture'})
})

test('Whisper avoids repeat charges for success, auth, billing, rate limit, invalid audio, timeout and other origins',async()=>{
  const config={baseUrl:'https://polza.ai/api/v1',model:'openai/whisper-large-v3-turbo',key:'fixture-voice'}
  for(const status of [200,400,401,402,403,413,422,429,503]){
    let calls=0
    const go=transcribeTimiAudio(config,m4a,new AbortController().signal,async()=>{calls++;return status===200?Response.json({text:'fixture'}):new Response(null,{status})})
    if(status===200)await go;else await assert.rejects(go)
    assert.equal(calls,status===503?2:1)
  }
  let calls=0
  await assert.rejects(transcribeTimiAudio({...config,baseUrl:'https://api.openai.com/v1'},m4a,new AbortController().signal,async()=>{calls++;return new Response(null,{status:503})}))
  assert.equal(calls,1)
  calls=0;await assert.rejects(transcribeTimiAudio(config,m4a,new AbortController().signal,async()=>{calls++;throw new Error('timeout')}));assert.equal(calls,1)
  const abort=new AbortController();abort.abort();calls=0
  await assert.rejects(transcribeTimiAudio(config,m4a,abort.signal,async()=>{calls++;return Response.json({text:'fixture'})}));assert.equal(calls,0)
})
