#!/usr/bin/env node
// Проверка границ задачи: изменённые файлы должны попадать в paths тикета.
//
//   node scripts/agents/scope-check.mjs                 # последний тикет из .tasks
//   node scripts/agents/scope-check.mjs --ticket .tasks/0007-foo.md
//   node scripts/agents/scope-check.mjs --list          # только показать изменения
//
// Код возврата 1 — есть выход за границы или запрещённый путь.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export function parseTicket(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/)
  if (!m) throw new Error('в тикете нет шапки между ---')
  const ticket = { id: '', title: '', zone: '', paths: [], forbids: [], acceptance: [] }
  let list = null
  for (const line of m[1].split('\n')) {
    const key = line.match(/^([a-z]+):\s*(.*)$/)
    if (key) {
      const [, name, value] = key
      if (name === 'paths' || name === 'forbids' || name === 'acceptance') {
        list = name
        if (value.trim()) ticket[name].push(value.trim())
      } else {
        list = null
        ticket[name] = value.trim().replace(/^["']|["']$/g, '')
      }
      continue
    }
    const item = line.match(/^\s+-\s+(.*)$/)
    if (item && list) ticket[list].push(item[1].trim())
  }
  return ticket
}

export function globToRegExp(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]
    if (ch === '*') {
      if (glob[i + 1] === '*') { re += '.*'; i++ } else { re += '[^/]*' }
    } else if (ch === '?') {
      re += '[^/]'
    } else if ('\\^$.|+()[]{}'.includes(ch)) {
      re += `\\${ch}`
    } else {
      re += ch
    }
  }
  return new RegExp(`^${re}$`)
}

export function matches(file, patterns) {
  const normalized = file.split(path.sep).join('/')
  return patterns.some((p) => {
    const clean = p.split(path.sep).join('/').replace(/\/+$/, '')
    if (clean.endsWith('/')) return normalized.startsWith(clean)
    if (!clean.includes('*')) return normalized === clean || normalized.startsWith(clean + '/')
    return globToRegExp(clean).test(normalized)
  })
}

export function findViolations(changed, ticket) {
  const allowed = [...ticket.paths, `.tasks/${ticket.id}-*.md`]
  const forbidden = changed.filter((f) => ticket.forbids.length && matches(f, ticket.forbids))
  const outside = changed.filter(
    (f) => !matches(f, allowed) && !(ticket.forbids.length && matches(f, ticket.forbids)),
  )
  return { outside, forbidden }
}

function changedFiles() {
  const out = execFileSync('git', ['status', '--porcelain', '-z'], { cwd: ROOT, encoding: 'utf8' })
  const entries = out.split('\0').filter(Boolean)
  const files = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    const status = entry.slice(0, 2)
    const file = entry.slice(3)
    if (status.includes('R') || status.includes('C')) {
      files.push(file)
      i++
      continue
    }
    files.push(file)
  }
  return [...new Set(files)]
}

function latestTicket() {
  const dir = path.join(ROOT, '.tasks')
  if (!fs.existsSync(dir)) return null
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-.*\.md$/.test(f)).sort()
  return files.length ? path.join(dir, files[files.length - 1]) : null
}

function main() {
  const args = process.argv.slice(2)
  const flag = args.indexOf('--ticket')
  const file = flag === -1 ? latestTicket() : path.resolve(ROOT, args[flag + 1])
  if (!file || !fs.existsSync(file)) {
    console.error('Тикет не найден. Создай: npm run agents:ticket -- "что просили" --zone pixel')
    process.exit(1)
  }

  const changed = changedFiles()
  if (args.includes('--list')) {
    for (const f of changed) console.log(f)
    return
  }

  const ticket = parseTicket(fs.readFileSync(file, 'utf8'))
  if (!ticket.paths.length) {
    console.error(`${path.relative(ROOT, file)}: пустой paths — задача без границ не принимается`)
    process.exit(1)
  }

  const { outside, forbidden } = findViolations(changed, ticket)
  const name = path.relative(ROOT, file)
  console.log(`тикет: ${name} · зона: ${ticket.zone} · изменено файлов: ${changed.length}`)

  if (forbidden.length) {
    console.error('\nЗапрещённые пути в изменении:')
    for (const f of forbidden) console.error(' -', f)
  }
  if (outside.length) {
    console.error('\nВыход за границы paths:')
    for (const f of outside) console.error(' -', f)
    console.error('\nЛибо верни эти файлы, либо расширь paths тикета решением Шефа.')
  }
  if (forbidden.length || outside.length) process.exit(1)

  console.log('границы соблюдены: все изменения внутри paths')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
