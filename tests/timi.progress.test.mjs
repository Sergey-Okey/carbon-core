import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp, toNodeListener, getHeader } from 'h3'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { withTimiProgress, markTimiProgress, readTimiProgress } = await jiti.import('../server/utils/timiProgress.ts')

test('real phases are isolated per actor and request, and disappear on completion', async t => {
  const id = randomUUID()
  const nextId = randomUUID()
  const release = Promise.withResolvers()
  const ready = Promise.withResolvers()
  const app = createApp()
  const actor = event => getHeader(event, 'x-test-account')
  app.use('/start', event => withTimiProgress(event, actor(event), id, async () => {
    markTimiProgress('model')
    ready.resolve()
    await release.promise
    markTimiProgress('search')
    return { ok: true }
  }))
  app.use('/status', event => ({ phase: readTimiProgress(event, actor(event), id), other: readTimiProgress(event, actor(event), nextId) }))
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { release.resolve(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) })
  const base = 'http://127.0.0.1:' + server.address().port
  const options = id => ({ headers: { 'x-test-account': id } })
  const start = fetch(base + '/start', options('alice'))
  await ready.promise
  assert.deepEqual(await (await fetch(base + '/status', options('alice'))).json(), { phase: 'model', other: null })
  assert.deepEqual(await (await fetch(base + '/status', options('bob'))).json(), { phase: null, other: null })
  assert.deepEqual(await (await fetch(base + '/status')).json(), { phase: null, other: null })
  release.resolve()
  assert.equal((await start).status, 200)
  assert.deepEqual(await (await fetch(base + '/status', options('alice'))).json(), { phase: null, other: null })
})
