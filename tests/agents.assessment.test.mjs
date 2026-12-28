import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

import '../docs/agents/assessment/move.test.mjs'

const agents = new URL('../docs/agents/', import.meta.url)
const documents = ['lessons.md', 'patterns.md', 'assessment.md', 'assessment/results.md']

test('У учебной модели есть журнал для независимой проверки', () => {
  const file = 'assessment/observations.md'
  assert.ok(readFileSync(new URL(file, agents), 'utf8').trim(), file)
})

for (const file of documents) {
  test(`В docs/agents/${file} доступны цели относительных ссылок`, () => {
    const source = new URL(file, agents)
    const markdown = readFileSync(source, 'utf8')
    assert.ok(markdown.trim(), file)
    const links = markdown.matchAll(/\[[^\]\n]*\]\(\s*([^\s)]+)/g)
    for (const [, href] of links) {
      if (/^(?:[a-z][a-z\d+.-]*:|[/\\#?])/i.test(href)) continue
      const target = new URL(href, source)
      assert.ok(existsSync(target), `${file} → ${href}`)
    }
  })
}
