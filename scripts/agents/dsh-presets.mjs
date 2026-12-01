#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const REGISTRY = path.join(ROOT, 'docs', 'agents', 'registry.json')
const BASE = path.join(ROOT, 'docs', 'agents', 'dsh', 'standard-composition.yml')
const OUT = path.join(ROOT, 'docs', 'agents', 'dsh', 'presets.patch.yml')
const PROFILE = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml')
const MARKER = '# --- presets carbon-core (генерируется scripts/agents/dsh-presets.mjs) ---'
const END = '# --- конец пресетов carbon-core ---'

const NAMES = {
  shef: 'Шеф', brush: 'Кисть', pixel: 'Пиксель', hound: 'Ищейка', cerber: 'Цербер',
  паучок: 'Паучок', krot: 'Крот', eho: 'Эхо', kassir: 'Кассир', mayak: 'Маяк',
  arhivarius: 'Архивариус', vitrazh: 'Витраж', copywriter: 'Перо', hr: 'HR',
  quality: 'Качество', trainer: 'Обучающий', verifier: 'Верификатор', revizor: 'Ревизор',
}

const ALWAYS = new Set([
  'persona',
  'agent-instructions',
  'time-context',
  'tool-bash',
  'tool-pwsh',
  'tool-fs',
  'tool-fs-search',
  'tool-todo',
  'tool-ask-user',
  'skill-filesystem',
  'tool-skill',
  'delegation',
  'compaction',
])

const CAPABILITY = {
  web: ['tool-web'],
  jobs: ['tool-jobs'],
  present: ['present'],
  schedule: ['tool-schedule'],
  goal: ['command-goal', 'tool-goal'],
  plan: ['planning'],
}

const CAPS = {
  shef: ['jobs', 'present', 'schedule', 'goal', 'plan'],
  quality: ['jobs', 'present', 'goal', 'plan'],
  hr: ['present'],
  trainer: ['web'],
  verifier: ['web'],
  brush: ['present', 'plan'],
  pixel: ['jobs', 'present', 'plan'],
  hound: ['jobs', 'present'],
  cerber: ['web', 'jobs', 'present'],
  паучок: ['web', 'jobs', 'present'],
  krot: ['jobs'],
  eho: ['jobs'],
  kassir: ['web'],
  mayak: ['jobs', 'schedule'],
  arhivarius: ['present'],
  vitrazh: ['present', 'plan'],
  copywriter: ['present'],
  revizor: ['jobs', 'present', 'plan'],
}

const ASPECTS = {
  1: '01-stack',
  2: '02-structure',
  3: '03-naming',
  4: '04-code',
  5: '05-spacing',
  6: '06-visual',
  7: '07-accessibility',
  8: '08-security',
  9: '09-copy',
  10: '10-workflow',
  11: '11-checks',
}

const RULES = {
  shef: [10, 11],
  quality: [10, 11],
  hr: [10],
  trainer: [1, 4],
  verifier: [1, 8],
  brush: [5, 6, 7],
  pixel: [4, 5, 6, 7],
  hound: [7, 11],
  cerber: [8, 11],
  паучок: [6, 11],
  krot: [2, 8],
  eho: [4, 8],
  kassir: [8, 11],
  mayak: [8, 11],
  arhivarius: [9, 11],
  vitrazh: [5, 6],
  copywriter: [6, 9],
  revizor: [10, 11],
  yurist: [8, 11],
}

const PLUGIN_ID = /^ {10}- id: ([\w-]+)$/

export function allowedPlugins(id, role) {
  const capabilities = Array.isArray(role?.capabilities) ? role.capabilities : CAPS[id] || []
  const allowed = new Set(ALWAYS)
  for (const cap of capabilities) {
    const plugins = CAPABILITY[cap]
    if (!plugins) throw new Error(`${id}: неизвестная возможность ${cap}`)
    for (const plugin of plugins) allowed.add(plugin)
  }
  return allowed
}

function ruleFiles(id) {
  const aspects = RULES[id]
  if (!aspects) throw new Error(`${id}: нет набора правил`)
  return ['AGENTS.md', ...aspects.map((n) => `docs/rules/${ASPECTS[n]}.md`)]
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
    `Карточка роли: docs/agents/bodies/${id}.md в рабочем каталоге carbon-core. Если файл есть — прочитай его до первой правки.`,
    '',
    'Жёсткие правила:',
    '- Границы задачи: зона, paths, критерий приёмки. Нет paths — верни задачу с вопросом, а не догадывайся.',
    '- Меняешь только paths. Замеченное вне границ — в отчёт, не в код.',
    '- Перед сдачей: npm run agents:scope. Чужой файл валит проверку.',
    '- Факты, цифры, пути и версии не выдумывай: нет данных — пометь и спроси.',
    '- Отчёт: что сделал, чем проверил, что осталось хрупким.',
    '',
    'Приёмка по рубрике:',
    rubric,
    '',
    `Твои файлы правил: ${ruleFiles(id).join(', ')}.`,
    'Читаешь их до первой правки. Приоритет: код и контрактные тесты, затем AGENTS.md, затем файл аспекта.',
    '',
    `Связка: ${clean(role.calls)}`,
    '',
    'Модель — {{model}}.',
  ].join('\n')
}

function splitPlugins(row) {
  const lines = row.split('\n')
  const start = lines.findIndex((line) => line.trim() === 'plugins:')
  if (start === -1) throw new Error('в базовом пресете нет plugins:')
  const head = lines.slice(0, start + 1)
  const blocks = []
  for (const line of lines.slice(start + 1)) {
    if (PLUGIN_ID.test(line)) blocks.push([line])
    else if (blocks.length) blocks[blocks.length - 1].push(line)
    else head.push(line)
  }
  if (!blocks.length) throw new Error('в базовом пресете нет плагинов')
  return { head, blocks }
}

export function buildBlock(registry) {
  const base = fs.readFileSync(BASE, 'utf8').replace(/\r\n/g, '\n')
  const start = base.indexOf('- insert:')
  if (start === -1) throw new Error('в docs/agents/dsh/standard-composition.yml нет блока insert')
  const rowStart = base.slice(start).split('\n').findIndex((l) => l.trimStart().startsWith('- id: preset-standard'))
  const row = base.slice(start).split('\n').slice(rowStart).join('\n').replace(/\n+$/, '')

  const { head, blocks } = splitPlugins(row)
  const known = new Set(blocks.map((block) => block[0].match(PLUGIN_ID)[1]))

  const rowFor = (id) => {
    const allowed = allowedPlugins(id, registry[id])
    for (const plugin of allowed) {
      if (!known.has(plugin)) throw new Error(`${id}: плагина ${plugin} нет в базовой композиции`)
    }
    const kept = blocks.filter((block) => allowed.has(block[0].match(PLUGIN_ID)[1]))
    if (!kept.length) throw new Error(`${id}: не осталось плагинов`)
    return [head.join('\n'), ...kept.map((block) => block.join('\n'))].join('\n').replace(/\n+$/, '')
  }

  const rows = Object.keys(registry).map((id, index) => {
    const role = registry[id]
    const out = rowFor(id)
      .replace('    - id: preset-standard', `    - id: preset-${id}`)
      .replace('        id: standard\n        order: 1\n', [
        `        id: ${id}`,
        `        name: '${role.displayName || NAMES[id] || id}'`,
        `        description: '${shortDescription(role.description).replace(/'/g, "''")}'`,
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

  return [MARKER, '- insert:', ...rows, END].join('\n') + '\n'
}

export function splitGenerated(patchText) {
  const index = patchText.indexOf(MARKER)
  if (index === -1) return { head: patchText.replace(/\s+$/, ''), tail: '' }
  const end = patchText.indexOf(END, index)
  if (end === -1) return { head: patchText.slice(0, index).replace(/\s+$/, ''), tail: '' }
  return {
    head: patchText.slice(0, index).replace(/\s+$/, ''),
    tail: patchText.slice(end + END.length).replace(/^\s*\n/, '').replace(/\s+$/, ''),
  }
}

export function assemblePatch(head, block, tail) {
  return `${[head, block.trimEnd(), tail].filter(Boolean).join('\n\n')}\n`
}

function presetsOf(patchText) {
  const probe = patchText.replace(/!!js /g, '')
  const parsed = YAML.parse(probe) || []
  return parsed
    .filter((e) => e && e.insert)
    .flatMap((e) => e.insert)
    .filter((e) => e.name === '@deepseek-ai/dsh-agent-preset')
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
  }
  return value
}

function blockRegion(patchText) {
  const start = patchText.indexOf(MARKER)
  if (start === -1) return ''
  const end = patchText.indexOf(END, start)
  return end === -1 ? patchText.slice(start) : patchText.slice(start, end + END.length)
}

function validate(patchText, expected) {
  const presets = presetsOf(patchText)
  if (presets.length !== expected) throw new Error(`пресетов ${presets.length}, ожидалось ${expected}`)
  const plugins = (presets[0].config.plugins || []).length
  const counts = new Set()
  for (const p of presets) {
    const ids = (p.config.plugins || []).map((x) => x.id)
    for (const need of ['persona', 'tool-fs', 'tool-fs-search', 'tool-bash', 'delegation', 'compaction']) {
      if (!ids.includes(need)) throw new Error(`${p.config.id}: нет плагина ${need}`)
    }
    if (new Set(ids).size !== ids.length) throw new Error(`${p.config.id}: повтор плагина`)
    const prefix = p.config.plugins.find((x) => x.id === 'persona')?.config?.prefix || ''
    if (prefix.length < 200) throw new Error(`${p.config.id}: короткая персона`)
    if (!/docs\/rules\/\d\d-/.test(prefix)) throw new Error(`${p.config.id}: персона не ссылается на файлы правил`)
    counts.add(ids.length)
  }
  if (counts.size < 3) throw new Error(`наборы плагинов не различаются: ${[...counts].join(', ')}`)
  return { presets: presets.length, plugins, counts: `${Math.min(...counts)}–${Math.max(...counts)}` }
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
  const same = JSON.stringify(stable(presetsOf(blockRegion(current)))) === JSON.stringify(stable(presetsOf(block)))
  if (!same) {
    console.error('профиль DSH расходится с docs/agents/registry.json')
    console.error('Почини: npm run agents:dsh:presets')
    process.exit(1)
  }
  const stats = validate(block, count)
  console.log(`профиль в порядке: пресетов ${stats.presets}, плагинов на роль ${stats.counts}`)
  process.exit(0)
}

fs.writeFileSync(OUT, block, 'utf8')
console.log(`собрано: ${OUT} (${count} ролей)`)

if (args.includes('--write')) {
  const current = fs.readFileSync(PROFILE, 'utf8').replace(/\r\n/g, '\n')
  const { head, tail } = splitGenerated(current)
  const next = assemblePatch(head, block, tail)
  const stats = validate(block, count)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const backup = `${PROFILE}.bak-${stamp}`
  fs.copyFileSync(PROFILE, backup)
  fs.writeFileSync(PROFILE, next, 'utf8')
  console.log(`установлено в профиль: пресетов ${stats.presets}, плагинов на роль ${stats.counts}`)
  console.log(`бэкап: ${backup}`)
  console.log('Дальше: перезапустить DeepSeek Harness — пресеты читаются при старте.')
}
