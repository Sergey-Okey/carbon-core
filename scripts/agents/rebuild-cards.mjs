#!/usr/bin/env node
// Генератор карточек агентов из единого источника: agents/registry.json + agents/bodies/<id>.md
//
//   node scripts/agents/rebuild-cards.mjs                # собрать в agents/dist
//   node scripts/agents/rebuild-cards.mjs --write        # установить в ~/.qoder/agents (с бэкапом)
//   node scripts/agents/rebuild-cards.mjs --check <dir>  # сверить установленное с источником
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const REGISTRY = path.join(ROOT, 'agents', 'registry.json')
const BODIES = path.join(ROOT, 'agents', 'bodies')
export const MARKER = '<!-- learn:max v1 -->'
export const DEFAULT_DEST = path.join(os.homedir(), '.qoder', 'agents')

const CONTRACT = (role) => `${MARKER}

## Как работать (общий контракт)

**Зона.** ${role.zone}

**Вход.** Приходит тикет: цель, зона, вход, ограничения, критерий приёмки. Нет критерия — вернуть его Шефу, а не придумывать критерий самому.

**Выход.** Результат плюс отчёт одной строкой: что сделал, чем проверил, что осталось хрупким. Правил код — перечисли файлы и изменённые свойства.

**Стоп-условия.** Соседей зовёшь сам, без согласования: ${role.calls} Шесть остановок из AGENTS.md (пуш, разрушающая git-операция, секрет в диффе, вердикт quality «НЕ ПРИНЯТО», задача шире брифа, вкусовой конфликт) — стоп и вопрос владельцу.

**Запреты.** За зону не выходишь: чужую проблему возвращаешь Шефу или зовёшь хозяина зоны. Факты, цифры, пути и версии не выдумываешь. Попутных рефакторингов не делаешь. Новые компоненты, токены и зависимости — только по явной просьбе.

**Границы задачи.** Меняешь только пути из \`paths\` своего тикета. Выход за них валит \`npm run agents:scope\`, даже если правка кажется полезной: наблюдения пишешь в отчёт, а не в код.

**Приёмка.** Критерий из тикета проверяется командами, а не на словах. Вердикт ставит quality.

**Проверка перед отчётом.** ${role.checks}
`

export function renderCard(id, role, body) {
  const cleanBody = body.replace(/^# .*\n+/, '').trimEnd()
  const yaml = [
    '---',
    `name: ${id}`,
    `description: "${role.description}"`,
    `permissionMode: ${role.permissionMode}`,
    'skills:',
    ...role.skills.map((s) => `  - ${s}`),
    'mcpServers: []',
    '---',
  ].join('\n')

  return `${yaml}\n# ${id} — ${role.title}\n\n${cleanBody}\n\n${CONTRACT(role)}`
}

export function buildAll() {
  const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))
  const cards = new Map()
  for (const [id, role] of Object.entries(registry)) {
    const bodyPath = path.join(BODIES, `${id}.md`)
    if (!fs.existsSync(bodyPath)) throw new Error(`нет тела карточки: agents/bodies/${id}.md`)
    cards.set(`${id}.md`, renderCard(id, role, fs.readFileSync(bodyPath, 'utf8')))
  }
  return cards
}

function main() {
  const args = process.argv.slice(2)
  const cards = buildAll()

  if (args[0] === '--check') {
    const dir = args[1] || DEFAULT_DEST
    const drift = []
    for (const [file, content] of cards) {
      const target = path.join(dir, file)
      if (!fs.existsSync(target)) { drift.push(`${file}: нет на месте`); continue }
      const actual = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n')
      if (actual !== content) drift.push(`${file}: расходится с agents/registry.json`)
    }
    if (drift.length) {
      console.error('Карточки разошлись с источником:')
      for (const d of drift) console.error(' -', d)
      console.error('\nПочини: npm run agents:cards:write')
      process.exit(1)
    }
    console.log(`карточки совпадают с источником: ${cards.size} файлов в ${dir}`)
    return
  }

  const dest = args[0] === '--write' ? DEFAULT_DEST : path.join(ROOT, 'agents', 'dist')
  if (args[0] === '--write') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)
    const backup = path.join(os.homedir(), '.qoder', `agents-backup-${stamp}`)
    fs.mkdirSync(backup, { recursive: true })
    if (fs.existsSync(dest)) {
      for (const f of fs.readdirSync(dest).filter((x) => x.endsWith('.md'))) {
        fs.copyFileSync(path.join(dest, f), path.join(backup, f))
      }
    }
    console.log(`бэкап: ${backup}`)
  }

  fs.mkdirSync(dest, { recursive: true })
  for (const [file, content] of cards) fs.writeFileSync(path.join(dest, file), content, 'utf8')
  console.log(`собрано карточек: ${cards.size} → ${dest}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
