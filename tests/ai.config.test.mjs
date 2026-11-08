import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { readAiConfig } = await jiti.import('../server/utils/aiConfig.ts')

const KEYS = ['AI_MODEL', 'AI_API_KEY', 'AI_BASE_URL', 'AI_TIMEOUT_MS']

function withEnv(values, fn) {
  const saved = {}
  for (const key of KEYS) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
  Object.assign(process.env, values)
  try {
    return fn()
  } finally {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
}

test('agent config is empty without key or model', () => {
  withEnv({ AI_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8' }, () => {
    assert.equal(readAiConfig(), null)
  })
  withEnv({ AI_API_KEY: 'token' }, () => {
    assert.equal(readAiConfig(), null)
  })
})

test('agent config rejects unfilled base url placeholder', () => {
  withEnv(
    {
      AI_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8',
      AI_API_KEY: 'token',
      AI_BASE_URL: 'https://api.cloudflare.com/client/v4/accounts/<account_id>/ai/v1',
    },
    () => {
      assert.equal(readAiConfig(), null)
    },
  )
})

test('agent config accepts the Cloudflare Workers AI setup', () => {
  withEnv(
    {
      AI_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8',
      AI_API_KEY: 'token',
      AI_BASE_URL: 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1/',
      AI_TIMEOUT_MS: '45000',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.model, '@cf/qwen/qwen3-30b-a3b-fp8')
      assert.equal(config.baseUrl, 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1')
      assert.equal(config.timeoutMs, 45000)
    },
  )
})
