import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { readAiConfig } = await jiti.import('../server/utils/aiConfig.ts')

const KEYS = ['AI_MODEL', 'AI_API_KEY', 'AI_BASE_URL', 'AI_TIMEOUT_MS', 'AI_FALLBACK_MODEL', 'AI_FALLBACK_API_KEY', 'AI_FALLBACK_BASE_URL', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'OPENAI_BASE_URL']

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

test('agent config accepts the DeepSeek setup', () => {
  withEnv(
    {
      AI_MODEL: 'deepseek-flash',
      AI_API_KEY: 'token',
      AI_BASE_URL: 'https://api.deepseek.com/v1',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.baseUrl, 'https://api.deepseek.com/v1')
    },
  )
})

test('agent config falls back to the OpenAI default base url', () => {
  withEnv(
    {
      AI_MODEL: 'gpt-test',
      AI_API_KEY: 'token',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.baseUrl, 'https://api.openai.com/v1')
    },
  )
})

test('agent config drops base urls outside the provider allowlist', () => {
  for (const baseUrl of [
    'https://evil.example.com/v1',
    'http://api.deepseek.com/v1',
    'http://127.0.0.1:11434/v1',
    'https://api.deepseek.com.evil.test/v1',
    'ftp://api.deepseek.com/v1',
    'not a url',
  ]) {
    withEnv(
      {
        AI_MODEL: 'deepseek-flash',
        AI_API_KEY: 'token',
        AI_BASE_URL: baseUrl,
      },
      () => {
        assert.equal(readAiConfig(), null, baseUrl)
      },
    )
  }
})

test('agent config drops a disallowed fallback base url', () => {
  withEnv(
    {
      AI_MODEL: 'deepseek-flash',
      AI_API_KEY: 'token',
      AI_FALLBACK_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8',
      AI_FALLBACK_API_KEY: 'token',
      AI_FALLBACK_BASE_URL: 'https://evil.example.com/v1',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.fallback, undefined)
    },
  )
})

test('agent config keeps an allowed fallback base url', () => {
  withEnv(
    {
      AI_MODEL: 'deepseek-flash',
      AI_API_KEY: 'token',
      AI_FALLBACK_MODEL: '@cf/qwen/qwen3-30b-a3b-fp8',
      AI_FALLBACK_API_KEY: 'token',
      AI_FALLBACK_BASE_URL: 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.fallback?.baseUrl, 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1')
    },
  )
})

test('agent config treats the OPENAI alias like AI_*', () => {
  withEnv(
    {
      OPENAI_MODEL: 'gpt-test',
      OPENAI_API_KEY: 'token',
      OPENAI_BASE_URL: 'https://evil.example.com/v1',
    },
    () => {
      assert.equal(readAiConfig(), null)
    },
  )
  withEnv(
    {
      OPENAI_MODEL: 'gpt-test',
      OPENAI_API_KEY: 'token',
      OPENAI_BASE_URL: 'https://api.deepseek.com/v1',
    },
    () => {
      const config = readAiConfig()
      assert.ok(config)
      assert.equal(config.baseUrl, 'https://api.deepseek.com/v1')
    },
  )
})

test('GPT-5.4 mini uses completion tokens on generic primary and fallback OpenAI routes', () => {
  withEnv({OPENAI_MODEL:'gpt-5.4-mini',OPENAI_API_KEY:'fixture',AI_FALLBACK_MODEL:'gpt-5.4-mini-2026-03-17',AI_FALLBACK_API_KEY:'fixture'},()=>{
    const cfg=readAiConfig()
    assert.equal(cfg.transport,'openai-gpt5')
    assert.equal(cfg.fallback.transport,'openai-gpt5')
  })
})
