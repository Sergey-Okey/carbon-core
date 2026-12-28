import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')
const registry = JSON.parse(read('docs/agents/registry.json'))
const pkg = JSON.parse(read('package.json'))
const slug = id => id === 'паучок' ? 'pauchok' : id

test('COF retains exactly the approved 14 specialized roles in the Codex-only workspace', () => {
  const roles = ['shef','brush','pixel','hound','cerber','krot','kassir','mayak','eho','arhivarius','verifier','yurist','паучок','hr']
  assert.deepEqual(Object.keys(registry).sort(), roles.sort())
  assert.deepEqual(readdirSync(new URL('.codex/agents/', root)).filter(name => name.endsWith('.toml')).sort(), roles.map(id => slug(id) + '.toml').sort())
  for (const id of roles) {
    const card = read('.codex/agents/' + slug(id) + '.toml')
    assert.match(card, /^name = "/m)
    assert.ok(card.includes('docs/agents/bodies/' + id + '.md'))
    assert.ok(existsSync(new URL('docs/agents/bodies/' + id + '.md',root)))
  }
})

test('old runtime setup and profile-writing commands are not part of project scripts', () => {
  assert.ok(pkg.scripts['agents:check'])
  assert.ok(Object.keys(pkg.scripts).every(name => !/^agents:(?:cards|dsh|roster)(?::|$)/.test(name)))
  for (const file of ['scripts/agents/dsh-presets.mjs','scripts/agents/dsh-bundle.mjs','scripts/agents/rebuild-cards.mjs','scripts/agents/review-roster.mjs','.zcode','tools/dsh-carbon-core-agents']) {
    assert.equal(existsSync(new URL(file, root)), false, file)
  }
})

test('retired editor has no runnable card and empty skill lists remain valid arrays', () => {
  assert.equal(registry.copywriter, undefined)
  assert.equal(existsSync(new URL('.codex/agents/copywriter.toml',root)), false)
  assert.equal(existsSync(new URL('docs/agents/bodies/copywriter.md',root)), false)
  for (const role of Object.values(registry)) {
    assert.ok(Array.isArray(role.skills))
    assert.equal(new Set(role.skills).size, role.skills.length)
  }
})

test('coordination and independent QA remain mandatory and local MCP configuration stays private', () => {
  for (const id of ['shef','hr','hound']) assert.ok(registry[id], id)
  const guide = read('AGENTS.md')
  assert.match(guide, /Приёмка отдельно от автора/)
  assert.match(guide, /не автор правки/)
  assert.match(read('.gitignore'), /^\.codex\/config\.toml$/m)
})
