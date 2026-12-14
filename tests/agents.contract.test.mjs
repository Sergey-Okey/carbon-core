import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildAll, renderCard, MARKER, DEFAULT_DEST } from '../scripts/agents/rebuild-cards.mjs'
import { parseTicket, globToRegExp, matches, findViolations } from '../scripts/agents/scope-check.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'registry.json'), 'utf8'))
const agentsMd = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8')

test('реестр: обязательные поля, навыки и рубрика у каждой роли', () => {
  const ids = Object.keys(registry)
  assert.equal(ids.length, 15, `ролей должно быть 15, а не ${ids.length}`)
  for (const [id, role] of Object.entries(registry)) {
    for (const field of ['title', 'description', 'permissionMode', 'zone', 'calls', 'checks']) {
      assert.ok(role[field] && String(role[field]).trim(), `${id}: пустое поле ${field}`)
    }
    // docs/skills/README.md: у агента обычно 0–3 skills — пустой список допустим.
    assert.ok(Array.isArray(role.skills), `${id}: skills не массив`)
    assert.equal(new Set(role.skills).size, role.skills.length, `${id}: повтор в навыках`)
    assert.ok(Array.isArray(role.rubric) && role.rubric.length >= 3, `${id}: рубрика короче трёх критериев`)
  }
})

test('у каждой роли есть тело карточки', () => {
  for (const id of Object.keys(registry)) {
    const body = path.join(ROOT, 'docs', 'agents', 'bodies', `${id}.md`)
    assert.ok(fs.existsSync(body), `нет docs/agents/bodies/${id}.md`)
    assert.ok(fs.readFileSync(body, 'utf8').trim().length > 200, `${id}: тело пустое`)
  }
})

test('генератор: шапка, тело и общий контракт на месте', () => {
  const cards = buildAll()
  assert.equal(cards.size, Object.keys(registry).length)
  for (const [file, content] of cards) {
    const id = file.replace(/\.md$/, '')
    assert.ok(content.startsWith('---\nname: '), `${file}: нет YAML-шапки`)
    for (const key of ['description:', 'tools:', 'skills:', 'mcpServers:']) {
      assert.ok(content.includes(key), `${file}: нет ключа ${key}`)
    }
    const tools = registry[id].tools
    assert.ok(
      Array.isArray(tools) && tools.length > 0,
      `${file}: роль без tools — субагент получит только Skill и не сможет читать файлы`
    )
    const listItems = [...content.matchAll(/^ {2}- (.+)$/gm)].length
    assert.equal(
      listItems,
      registry[id].skills.length + tools.length,
      `${file}: пунктов в списках шапки ${listItems}, а tools + skills = ${tools.length + registry[id].skills.length}`
    )
    assert.ok(content.includes(MARKER), `${file}: нет общего контракта`)
    assert.ok(content.includes('**Границы задачи.**'), `${file}: нет правила границ`)
    assert.ok(!content.includes('Тикет пишет'), `${file}: осталась удалённая роль «Тикет»`)
  }
})

test('установленные карточки совпадают с источником', (t) => {
  const workspaceCards = path.join(ROOT, '.zcode', 'agents')
  assert.equal(DEFAULT_DEST, workspaceCards, 'генератор должен ставить карточки в .zcode/agents')
  if (!fs.existsSync(workspaceCards)) {
    t.skip(`нет каталога ${workspaceCards}`)
    return
  }
  const cards = buildAll()
  for (const [file, content] of cards) {
    const installed = path.join(workspaceCards, file)
    assert.ok(fs.existsSync(installed), `${file}: не установлена`)
    const actual = fs.readFileSync(installed, 'utf8').replace(/\r\n/g, '\n')
    assert.equal(actual, content, `${file}: расходится с docs/agents/registry.json — запусти npm run agents:cards:write`)
  }
})

test('AGENTS.md знает каждую роль по id', () => {
  for (const id of Object.keys(registry)) {
    assert.ok(agentsMd.includes(`\`${id}\``), `AGENTS.md: нет id ${id}`)
  }
  assert.ok(agentsMd.includes('npm run agents:scope'), 'AGENTS.md: не упомянута проверка границ')
})

test('тикет: шаблон содержит обязательные поля', () => {
  const template = fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'templates', 'ticket.md'), 'utf8')
  for (const key of ['id:', 'title:', 'zone:', 'paths:', 'forbids:', 'acceptance:']) {
    assert.ok(template.includes(key), `шаблон тикета: нет поля ${key}`)
  }
  for (const section of ['## Цель', '## Вход', '## Ограничения', '## Наблюдения']) {
    assert.ok(template.includes(section), `шаблон тикета: нет раздела ${section}`)
  }
})

test('scope: разбор тикета и сопоставление путей', () => {
  const text = `---
id: 0007
title: секция
zone: copywriter
paths:
  - pages/**
  - components/guided
forbids:
  - server/**
acceptance:
  - npm run lint
---
`
  const ticket = parseTicket(text)
  assert.equal(ticket.id, '0007')
  assert.deepEqual(ticket.paths, ['pages/**', 'components/guided'])
  assert.deepEqual(ticket.forbids, ['server/**'])
  assert.deepEqual(ticket.acceptance, ['npm run lint'])

  assert.ok(matches('pages/index.vue', ticket.paths))
  assert.ok(matches('components/guided/Tour.vue', ticket.paths))
  assert.ok(!matches('AGENTS.md', ticket.paths))
  assert.ok(globToRegExp('server/*.ts').test('server/a.ts'))
  assert.ok(!globToRegExp('server/*.ts').test('server/api/a.ts'))
})

test('scope: выход за границы и запрещённые пути', () => {
  const ticket = { id: '0007', paths: ['pages/**'], forbids: ['server/**'] }
  const ok = findViolations(['pages/index.vue', '.tasks/0007-sekciya.md'], ticket)
  assert.deepEqual(ok.outside, [])
  assert.deepEqual(ok.forbidden, [])

  const bad = findViolations(['pages/index.vue', 'AGENTS.md', 'server/api/reviews/index.post.ts'], ticket)
  assert.deepEqual(bad.outside, ['AGENTS.md'])
  assert.deepEqual(bad.forbidden, ['server/api/reviews/index.post.ts'])
})

test('генератор: renderCard детерминирован', () => {
  const role = registry.copywriter
  const body = fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'bodies', 'copywriter.md'), 'utf8')
  const first = renderCard('copywriter', role, body)
  const second = renderCard('copywriter', role, body)
  assert.equal(first, second)
  assert.ok(first.includes('# copywriter — '), 'H1 должен собираться из реестра')
})
