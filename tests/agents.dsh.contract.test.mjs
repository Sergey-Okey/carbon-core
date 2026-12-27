import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { buildBlock, validatePresets } from '../scripts/agents/dsh-presets.mjs'
import { buildAll } from '../scripts/agents/rebuild-cards.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/agents/registry.json'), 'utf8'))
const scripts = path.join(ROOT, 'scripts/agents')

function run(script, args, home) {
  return spawnSync(process.execPath, [path.join(scripts, script), ...args], {
    cwd: ROOT,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
  })
}

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cof-roles-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('DSH: current 15 presets have exact per-role plugins, not arbitrary minimum of capability sets', () => {
  const block = buildBlock(registry)
  assert.equal(validatePresets(block, registry).presets, 15)
  const parsed = YAML.parse(block.replace(/!!js /g, ''))
  const rows = parsed[0].insert.filter((row) => row.name === '@deepseek-ai/dsh-agent-preset')
  assert.equal(new Set(rows.map((row) => row.config.plugins.length)).size, 2)
  rows[0].config.plugins.push({ id: 'tool-web' })
  assert.throws(() => validatePresets(YAML.stringify(parsed), registry), /набор плагинов/)
  rows[0].config.plugins.pop()
  rows[1].config.id = rows[0].config.id
  assert.throws(() => validatePresets(YAML.stringify(parsed), registry), /повторный preset id/)
})

test('DSH: repository preset/bundle checks work without any installed profile', (t) => {
  const home = temp(t)
  for (const script of ['dsh-presets.mjs', 'dsh-bundle.mjs']) {
    const result = run(script, ['--check'], home)
    assert.equal(result.status, 0, result.stderr)
  }
  assert.deepEqual(fs.readdirSync(home), [])
  const result = run('dsh-presets.mjs', ['--write'], home)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Профиль не изменён/)
  assert.deepEqual(fs.readdirSync(home), [])
})

test('cards: empty skill lists serialize as arrays and ghost cards fail --check', (t) => {
  const dir = temp(t)
  for (const [file, contents] of buildAll()) {
    const yaml = YAML.parse(contents.split('---')[1])
    assert.deepEqual(yaml.skills, registry[yaml.name].skills)
    assert.doesNotMatch(contents, /Вердикт ставит quality|Шесть остановок/)
    fs.writeFileSync(path.join(dir, file), contents)
  }
  assert.equal(run('rebuild-cards.mjs', ['--check', dir], dir).status, 0)
  fs.writeFileSync(path.join(dir, 'retired-test-role.md'), '# ghost\n')
  const result = run('rebuild-cards.mjs', ['--check', dir], dir)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /retired-test-role\.md: лишняя карточка/)
})

test('roster: independent QA protected, non-core archive requires coordinated migration', (t) => {
  const home = temp(t)
  const core = run('review-roster.mjs', ['--archive', 'hound'], home)
  assert.equal(core.status, 1)
  assert.match(core.stderr, /ядро команды не архивируется/)
  const other = run('review-roster.mjs', ['--archive', 'pixel'], home)
  assert.equal(other.status, 1)
  assert.match(other.stderr, /архивирование не выполнено/)
  assert.deepEqual(fs.readdirSync(home), [])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/agents/registry.json'), 'utf8')), registry)
})
