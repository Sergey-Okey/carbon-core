import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('401 action opens fixed login destination; runtime errors clear through Nuxt', async () => {
  const component = await read('components/error/ErrorDocPage.vue')
  const block = component.slice(component.indexOf('function goTo('), component.indexOf('</script>'))
  const { outputText } = ts.transpileModule(block, { compilerOptions: { target: ts.ScriptTarget.ES2022 } })
  for (const [action, hasError, expected] of [
    ['login', false, ['assign', '/auth?mode=login']],
    ['login', true, ['clear', '/auth?mode=login']],
    ['home', false, ['assign', '/']],
    ['home', true, ['clear', '/']],
    ['reload', true, ['reload']],
  ]) {
    const calls = []
    const run = new Function('props', 'window', 'useError', 'clearError', outputText + '\nreturn handlePrimaryAction')
    run({ primaryAction: action }, { location: { assign: path => calls.push(['assign', path]), reload: () => calls.push(['reload']) } },
      () => ({ value: hasError ? {} : null }), opts => calls.push(['clear', opts.redirect]))()
    assert.deepEqual(calls, [expected])
  }
})

test('both 401 presentations offer login and 503 does not promise a maintenance recovery', async () => {
  const standalone401 = await read('pages/errordocs/401.vue')
  const standalone503 = await read('pages/errordocs/503.vue')
  const error = await read('error.vue')
  assert.match(standalone401, /primary-label="Войти"\s+primary-action="login"/)
  assert.match(error, /401: \{[\s\S]*?primaryLabel: 'Войти',\s+primaryAction: 'login'/)
  assert.match(standalone503, /Временная недоступность/)
  assert.doesNotMatch(standalone503, /Технические работы|идёт восстановление/)
  assert.doesNotMatch(error, /Обычно это быстро проходит/)
})

test('guests can read all six exact static error documents without exposing application routes', async () => {
  const source = (await read('middleware/entry.global.ts')).replace('import.meta.client', 'true')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } })
  const exports = {}
  const auth = { init: async () => {}, isAuthenticated: false, currentUser: null }
  new Function('require', 'exports', 'defineNuxtRouteMiddleware', 'useAuthStore', 'navigateTo', 'sessionStorage', outputText)(
    name => name.includes('accessStorage') ? { readAccessMode: () => null } : { LEGACY_APP_QUERY_KEYS: [] },
    exports, fn => fn, () => auth, (target, opts) => ({ target, opts }), { getItem: () => null, setItem() {}, removeItem() {} })
  const enter = path => exports.default({ path, query: {} })
  for (const code of [401,403,404,429,500,503]) assert.equal(await enter('/errordocs/' + code), undefined)
  for (const path of ['/', '/auth', '/register', '/privacy', '/terms', '/support', '/subscription', '/roadmap']) {
    assert.equal(await enter(path), undefined)
  }
  for (const path of ['/app', '/profile', '/errordocs/unknown', '/errordocs/401/private']) {
    assert.deepEqual(await enter(path), { target: '/auth', opts: { replace: true } })
  }
})
