import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { beginLoginHint, finishLoginHint, lastLoginMethod, rememberLoginMethod } from '../utils/lastLoginMethod.ts'

function installStore(t, name) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, name)
  const items = new Map()
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: {
      getItem: key => items.get(key) ?? null,
      setItem: (key, value) => items.set(key, value),
      removeItem: key => items.delete(key),
    },
  })
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, name, saved)
    else Reflect.deleteProperty(globalThis, name)
  })
  return items
}

test('OAuth only replaces the previous email hint after a confirmed session in the originating tab', t => {
  installStore(t, 'localStorage')
  installStore(t, 'sessionStorage')
  assert.equal(lastLoginMethod(), null)
  rememberLoginMethod('email')
  beginLoginHint('google')
  assert.equal(lastLoginMethod(), 'email')
  finishLoginHint(false)
  finishLoginHint(true)
  assert.equal(lastLoginMethod(), 'email')
  beginLoginHint('yandex')
  finishLoginHint(true)
  assert.equal(lastLoginMethod(), 'yandex')
  rememberLoginMethod('email')
  finishLoginHint(true)
  assert.equal(lastLoginMethod(), 'email')
})

test('invalid, expired and blocked storage never creates a login hint', t => {
  const persistent = installStore(t, 'localStorage')
  const tab = installStore(t, 'sessionStorage')
  persistent.set('cof-last-login-method', 'invalid')
  tab.set('cof-pending-login-method', JSON.stringify({ method: 'google', at: Date.now() - 3_600_000 }))
  finishLoginHint(true)
  assert.equal(lastLoginMethod(), null)
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { configurable: true, get() { throw new Error('blocked') } })
  }
  beginLoginHint('google')
  finishLoginHint(true)
  rememberLoginMethod('email')
  assert.equal(lastLoginMethod(), null)
})


test('email form checks server availability before requesting CAPTCHA', async () => {
  const panel = await readFile(new URL('../components/auth/AuthPanel.vue', import.meta.url), 'utf8')
  const providers = await readFile(new URL('../server/api/auth/providers.get.ts', import.meta.url), 'utf8')
  const login = await readFile(new URL('../server/api/auth/login.post.ts', import.meta.url), 'utf8')
  assert.match(providers, /emailAvailable: isAuthDatabaseConfigured\(\)/)
  assert.match(panel, /if \(await emailServiceUnavailable\(\) \|\| authStore.isLoading\) return\s+if \(missingCaptcha\(submit\)\) return/)
  assert.match(panel, /if \(\(emailAvailable.value \?\? await checkEmailAvailability\(\)\) !== false\) return false/)
  assert.match(login, /await assertHuman\(event, body\?\.turnstileToken\)/)
})
