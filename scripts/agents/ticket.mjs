#!/usr/bin/env node
// Тикет как файл: зона, разрешённые пути, запреты, критерий приёмки.
//
//   node scripts/agents/ticket.mjs "секция демо-тура на лендинге" --zone copywriter
//
// Печатает путь созданного файла .tasks/NNNN-slug.md
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TASKS = path.join(ROOT, '.tasks')
const TEMPLATE_PATH = path.join(ROOT, 'agents', 'templates', 'ticket.md')

const TEMPLATE = ({ id, title, zone }) =>
  fs.readFileSync(TEMPLATE_PATH, 'utf8')
    .replace('{{id}}', id)
    .replace('{{title}}', title)
    .replace('{{zone}}', zone)

function nextId() {
  fs.mkdirSync(TASKS, { recursive: true })
  const ids = fs.readdirSync(TASKS)
    .filter((f) => /^\d{4}-.*\.md$/.test(f))
    .map((f) => Number(f.slice(0, 4)))
  return String((ids.length ? Math.max(...ids) : 0) + 1).padStart(4, '0')
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-zа-я0-9\s-]/gi, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60)
}

const args = process.argv.slice(2)
const zoneFlag = args.indexOf('--zone')
const zone = zoneFlag === -1 ? 'shef' : args[zoneFlag + 1]
const title = args.filter((a, i) => a !== '--zone' && i !== zoneFlag + 1).join(' ').trim()

if (!title) {
  console.error('Нужна формулировка: node scripts/agents/ticket.mjs "что просили" --zone pixel')
  process.exit(1)
}

const id = nextId()
const file = path.join(TASKS, `${id}-${slugify(title)}.md`)
if (fs.existsSync(file)) {
  console.error('Такой тикет уже есть:', file)
  process.exit(1)
}

fs.writeFileSync(file, TEMPLATE({ id, title, zone }), 'utf8')
console.log(path.relative(ROOT, file))
