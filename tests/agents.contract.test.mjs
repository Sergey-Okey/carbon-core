import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseTicket, globToRegExp, matches, findViolations } from '../scripts/agents/scope-check.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'registry.json'), 'utf8'))
const agentsMd = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8')

test('реестр: обязательные поля, навыки и рубрика у каждой роли', () => {
  const ids = Object.keys(registry)
  assert.ok(!ids.includes('copywriter'));
  assert.equal(ids.length, 14, `ролей должно быть 14, а не ${ids.length}`)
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

test('назначенные навыки доступны из рабочей копии по имени', () => {
  for (const [id, role] of Object.entries(registry)) {
    for (const name of role.skills) {
      const directory = name.replace('::', '-')
      const skill = fs.readFileSync(path.join(ROOT, 'docs/skills', directory, 'SKILL.md'), 'utf8')
      assert.equal(skill.match(/^name:\s*(.+)$/m)?.[1].trim(), name, `${id}: проверь навык ${name}`)
    }
  }
})

test('репозиторий не содержит конфигураций других агентских сред', () => {
  for (const obsolete of ['.zcode', 'docs/agents/dsh', 'tools/dsh-carbon-core-agents', 'scripts/agents/dsh-presets.mjs', 'scripts/agents/dsh-bundle.mjs', 'scripts/agents/rebuild-cards.mjs', 'scripts/agents/review-roster.mjs']) {
    assert.ok(!fs.existsSync(path.join(ROOT, obsolete)), obsolete)
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.ok(pkg.scripts['agents:check'])
  assert.ok(Object.keys(pkg.scripts).every(k => !/^agents:(?:cards|dsh|roster)(?::|$)/.test(k)))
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
zone: pixel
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
