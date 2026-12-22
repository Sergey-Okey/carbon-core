import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })
const { readAiVisionConfig, readTimiAiConfig } = await jiti.import('../server/utils/aiConfig.ts')
const { selectTimiConfig } = await jiti.import('../server/utils/timiIntent.ts')
const { timiTranscriptionConfig } = await jiti.import('../server/utils/timiVoice.ts')
const { readTimiSpeechConfig, synthesizeTimiSpeech } = await jiti.import('../server/utils/timiSpeech.ts')
const { bodyLimitFor, BODY_LIMITS } = await jiti.import('../server/utils/requestLimits.ts')
const { MAX_TIMI_VISION_BODY } = await jiti.import('../server/utils/timiVision.ts')

test('image envelope fits base64 without loosening unrelated routes', () => {
  assert.equal(bodyLimitFor('/api/ai/vision'), Math.min(MAX_TIMI_VISION_BODY, BODY_LIMITS.large))
  assert.equal(bodyLimitFor('/api/ai/voice'), BODY_LIMITS.default)
  assert.equal(bodyLimitFor('/api/ai/vision/other'), BODY_LIMITS.default)
  assert.equal(bodyLimitFor('/api/auth/register'), BODY_LIMITS.default)
})

test('Polza defaults share only the effective key, overrides fail closed', async t => {
  const keys = ['AI_BASE_URL','AI_API_KEY','AI_MODEL','OPENAI_API_KEY','OPENAI_BASE_URL','OPENAI_MODEL','TIMI_AI_PROVIDER','TIMI_POLZA_API_KEY','POLZA_AI_API_KEY','TIMI_AI_MODEL','TIMI_OPENAI_API_KEY','TIMI_POLZA_CHAT_MODEL','AI_VISION_MODEL','AI_VISION_API_KEY','AI_VISION_BASE_URL','AI_TRANSCRIPTION_MODEL','AI_TRANSCRIPTION_API_KEY','AI_TRANSCRIPTION_BASE_URL','TIMI_TTS_PROVIDER','TIMI_MINIMAX_API_KEY','MINIMAX_API_KEY','TIMI_MINIMAX_VOICE_ID','TIMI_POLZA_TTS_API_KEY','TIMI_POLZA_VOICE']
  const prior = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  const originalFetch = globalThis.fetch
  t.after(() => {
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key]
      else process.env[key] = prior[key]
    }
    globalThis.fetch = originalFetch
  })
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { TIMI_AI_PROVIDER:'polza', AI_API_KEY:'fixture-other-provider', AI_BASE_URL:'https://api.openai.com/v1', AI_MODEL:'gpt-fixture' })
  assert.equal(readAiVisionConfig(), null)
  assert.equal(timiTranscriptionConfig(), null)
  assert.equal(readTimiSpeechConfig(), null)
  process.env.AI_BASE_URL = 'https://polza.ai/api/v1'
  process.env.AI_API_KEY = 'fixture-polza'
  const vision = readAiVisionConfig()
  assert.equal(vision.model, 'openai/gpt-6-luna')
  assert.equal(vision.apiKey, 'fixture-polza')
  assert.equal(vision.fallback, undefined)
  assert.equal(vision.transport, 'polza')
  assert.deepEqual(timiTranscriptionConfig(), { model:'openai/whisper-large-v3-turbo', key:'fixture-polza', baseUrl:'https://polza.ai/api/v1' })
  assert.equal(readTimiSpeechConfig().provider, 'polza')
  assert.equal(readTimiSpeechConfig().key, 'fixture-polza')
  assert.equal(selectTimiConfig(readTimiAiConfig(), 'executor', null, true).model, 'openai/gpt-6-luna')

  process.env.AI_VISION_MODEL = 'gpt-4o-mini'
  process.env.AI_VISION_API_KEY = 'fixture-legacy-key'
  assert.equal(readAiVisionConfig().baseUrl, 'https://api.openai.com/v1')
  assert.equal(readAiVisionConfig().apiKey, 'fixture-legacy-key')
  process.env.AI_VISION_BASE_URL = 'https://invalid.example/v1'
  assert.equal(readAiVisionConfig(), null)
  process.env.AI_TRANSCRIPTION_BASE_URL = 'https://invalid.example/v1'
  assert.equal(timiTranscriptionConfig(), null)
  process.env.TIMI_TTS_PROVIDER = 'minimax'
  assert.equal(readTimiSpeechConfig(), null)
  process.env.TIMI_TTS_PROVIDER = 'polza'
  process.env.TIMI_POLZA_VOICE = 'not-a-voice'
  assert.equal(readTimiSpeechConfig(), null)
  delete process.env.TIMI_POLZA_VOICE
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'https://polza.ai/api/v1/audio/speech')
    assert.equal(options.redirect, 'error')
    return new Response('not mp3', { status: 200 })
  }
  await assert.rejects(() => synthesizeTimiSpeech(readTimiSpeechConfig(), 'Тест'))
  globalThis.fetch = async () => new Response('not mp3', { status: 200, headers: { 'content-length': '3000000' } })
  await assert.rejects(() => synthesizeTimiSpeech(readTimiSpeechConfig(), 'Тест'))
})