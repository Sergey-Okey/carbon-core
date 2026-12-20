import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = route => readFile(new URL('../server/api/ai/' + route + '.ts', import.meta.url), 'utf8')

test('Timi media routes require the requesting actor subscription before provider work', async () => {
  for (const route of ['speech.post', 'vision.post', 'voice.post']) {
    const source = await read(route)
    assert.match(source, /const session = readOAuthSession\(event\)/)
    assert.match(source, /if \(!session\).*401/)
    const gate = source.indexOf('await requireActorSubscription(session.id)')
    assert.ok(gate > source.indexOf('enforceRateLimit(event'), route)
    assert.ok(gate < source.indexOf('const tooLarge'), route)
  }
})

test('Timi capabilities do not advertise media to non-subscribers', async () => {
  for (const route of ['vision.get', 'voice.get']) {
    const source = await read(route)
    assert.match(source, /getActorSubscription\(session\.id\)\)\.active/)
    assert.match(source, /available: false/)
  }
  assert.doesNotMatch(await read('landing.post'), /ActorSubscription/)
})
