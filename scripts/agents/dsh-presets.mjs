#!/usr/bin/env node
// Пресеты агентов для DeepSeek Harness: роли из agents/registry.json
// разворачиваются в профиль DSH как @deepseek-ai/dsh-agent-preset.
//
//   node scripts/agents/dsh-presets.mjs           # собрать в agents/dsh/presets.patch.yml
//   node scripts/agents/dsh-presets.mjs --write   # вписать в профиль DSH (с бэкапом)
//   node scripts/agents/dsh-presets.mjs --check   # проверить, что профиль содержит все роли
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const REGISTRY = path.join(ROOT, 'agents', 'registry.json')
const BASE = path.join(ROOT, 'agents', 'dsh', 'standard-composition.yml')
const OUT = path.join(ROOT, 'agents', 'dsh', 'presets.patch.yml')
const PROFILE = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml')
const MARKER = '# --- presets carbon-core (генерируется scripts/agents/dsh-presets.mjs) ---'

const NAMES = {
  shef: 'Шеф', brush: 'Кисть', pixel: 'Пиксель', hound: 'Ищейка', cerber: 'Цербер',
  паучок: 'Паучок', krot: 'Крот', eho: 'Эхо', kassir: 'Кассир', mayak: 'Маяк',
  arhivarius: 'Архивариус', vitrazh: 'Витраж', copywriter: 'Перо', hr: 'HR',
  quality: 'Качество', trainer: 'Обучающий', verifier: 'Верификатор',
}

const clean = (text) => String(text).replace(/\{\{/g, '{ {').replace(/\s+/g, ' ').trim()

const shortDescription = (text, limit = 130) => {
  const value = clean(text)
  if (value.length <= limit) return value
  const cut = value.slice(0, limit)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40))}…`
}

export function persona(id, role) {
  const name = NAMES[id] || role.title
  const title = role.title.startsWith(name) ? role.title : `${name} — ${role.title}`
  const rubric = role.rubric.map((r) => `- ${clean(r)}`).join('\n')
  return [
    `Ты — ${title} в команде carbon-core.`,
    '',
    clean(role.zone),
    '',
    `Карточка роли: agents/bodies/${id}.md в рабочем каталоге carbon-core. Если файл есть — прочитай его до первой правки.`,
    '',
    'Жёсткие правила:',
    '- Задача приходит тикетом: зона, paths, критерий приёмки. Нет paths — верни тикет, а не догадывайся.',
    '- Меняешь только paths. Замеченное вне границ — в отчёт, не в код.',
    '- Перед сдачей: npm run agents:scope. Чужой файл валит проверку.',
    '- Факты, цифры, пути и версии не выдумывай: нет данных — пометь и спроси.',
    '- Отчёт: что сделал, чем проверил, что осталось хрупким.',
    '',
    'Приёмка по рубрике:',
    rubric,
    '',
    'Модель — {{model}}.',
  ].join('\n')
}

export function buildBlock(registry) {
  const base = fs.readFileSync(BASE, 'utf8').replace(/\r\n/g, '\n')
  const start = base.indexOf('- insert:')
  if (start === -1) throw new Error('в agents/dsh/standard-composition.yml нет блока insert')
  const rowStart = base.slice(start).split('\n').findIndex((l) => l.trimStart().startsWith('- id: preset-standard'))
  const row = base.slice(start).split('\n').slice(rowStart).join('\n').replace(/\n+$/, '')

  const rows = Object.keys(registry).map((id, index) => {
    const role = registry[id]
    const out = row
      .replace('    - id: preset-standard', `    - id: preset-${id}`)
      .replace('        id: standard\n        order: 1\n', [
        `        id: ${id}`,
        `        name: '${NAMES[id] || id}'`,
        `        description: '${shortDescription(role.zone).replace(/'/g, "''")}'`,
        `        order: ${10 + index}`,
        '',
      ].join('\n'))
      .replace(
        '              prefix: You are a coding agent powered by the {{model}} model.',
        ['              prefix: |', ...persona(id, role).split('\n').map((l) => (l ? `                ${l}` : ''))].join('\n'),
      )
    if (!out.includes(`        id: ${id}\n`)) throw new Error(`${id}: не подставился config.id`)
    if (!out.includes('prefix: |')) throw new Error(`${id}: не подставился prefix`)
    if (out.includes('preset-standard')) throw new Error(`${id}: остался стандартный id`)
    return out
  })

  return [MARKER, '- insert:', ...rows].join('\n') + '\n'
}

export function stripGenerated(patchText) {
  const index = patchText.indexOf(MARKER)
  return index === -1 ? patchText.replace(/\s+$/, '') : patchText.slice(0, index).replace(/\s+$/, '')
}

function validate(patchText, expected) {
  const probe = patchText.replace(/!!js /g, '')
  const parsed = YAML.parse(probe)
  const presets = parsed
    .filter((e) => e && e.insert)
    .flatMap((e) => e.insert)
    .filter((e) => e.name === '@deepseek-ai/dsh-agent-preset')
  if (presets.length !== expected) throw new Error(`пресетов ${presets.length}, ожидалось ${expected}`)
  const plugins = (presets[0].config.plugins || []).length
  for (const p of presets) {
    const actual = (p.config.plugins || []).length
    if (actual !== plugins) throw new Error(`${p.config.id}: плагинов ${actual} вместо ${plugins}`)
    const prefix = p.config.plugins.find((x) => x.id === 'persona')?.config?.prefix || ''
    if (prefix.length < 200) throw new Error(`${p.config.id}: короткая персона`)
  }
  return { presets: presets.length, plugins }
}

const args = process.argv.slice(2)
const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))
const block = buildBlock(registry)
const count = Object.keys(registry).length

if (args.includes('--check')) {
  if (!fs.existsSync(PROFILE)) {
    console.log(`профиль не найден: ${PROFILE}`)
    process.exit(1)
  }
  const current = fs.readFileSync(PROFILE, 'utf8').replace(/\r\n/g, '\n')
  const expected = `${stripGenerated(current).trimEnd()}\n\n${block}`
  if (current.trimEnd() !== expected.trimEnd()) {
    console.error('профиль DSH расходится с agents/registry.json')
    console.error('Почини: npm run agents:dsh:presets')
    process.exit(1)
  }
  const stats = validate(current, count)
  console.log(`профиль в порядке: пресетов ${stats.presets}, плагинов в каждом ${stats.plugins}`)
  process.exit(0)
}

fs.writeFileSync(OUT, block, 'utf8')
console.log(`собрано: ${OUT} (${count} ролей)`)

if (args.includes('--write')) {
  const current = fs.readFileSync(PROFILE, 'utf8').replace(/\r\n/g, '\n')
  const next = `${stripGenerated(current).trimEnd()}\n\n${block}`
  const stats = validate(next, count)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)
  const backup = `${PROFILE}.bak-${stamp}`
  fs.copyFileSync(PROFILE, backup)
  fs.writeFileSync(PROFILE, next, 'utf8')
  console.log(`установлено в профиль: пресетов ${stats.presets}, плагинов ${stats.plugins}`)
  console.log(`бэкап: ${backup}`)
  console.log('Дальше: перезапустить DeepSeek Harness — пресеты читаются при старте.')
}
