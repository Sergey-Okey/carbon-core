#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const REGISTRY = path.join(ROOT, 'docs', 'agents', 'registry.json')
const BODIES = path.join(ROOT, 'docs', 'agents', 'bodies')
const ARCHIVE = path.join(ROOT, 'docs', 'agents', 'archive')
const SCOREBOARD = path.join(ROOT, 'docs', 'agents', 'scoreboard.json')
const SESSIONS = path.join(os.homedir(), '.dsh', 'sessions')

const CORE = new Set(['shef', 'quality', 'hr', 'revizor'])
const MIN_SESSIONS = 3
const MIN_RELIABILITY = 0.9
const MIN_COMPLETION = 0.8

function readSession(file) {
  const raw = execFileSync('zstd', ['-dc', file], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' })
  return raw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

function collect(cutoff = 0, all = false) {
  const byRole = new Map()
  if (!fs.existsSync(SESSIONS)) return byRole
  for (const workspace of fs.readdirSync(SESSIONS)) {
    const dir = path.join(SESSIONS, workspace)
    if (!fs.statSync(dir).isDirectory()) continue
    for (const session of fs.readdirSync(dir)) {
      const file = path.join(dir, session, 'session.v4.jsonl.zstd')
      if (!fs.existsSync(file)) continue
      const records = readSession(file)
      const head = records.find((record) => record.type === 'session')
      if (!head) continue
      if (cutoff && Number(head.createdAt) < cutoff) continue
      if (!all && head.cwd !== ROOT) continue
      const role = head.agentPreset || 'standard'
      const stats = byRole.get(role) || {
        role,
        sessions: 0,
        turns: 0,
        completed: 0,
        toolCalls: 0,
        toolErrors: 0,
        changes: 0,
        delivered: 0,
        lastAt: 0,
      }
      stats.sessions += 1
      stats.lastAt = Math.max(stats.lastAt, Number(head.createdAt) || 0)
      for (const record of records) {
        if (record.type === 'turn/end') {
          stats.turns += 1
          if (record.data?.reason?.kind === 'completed') stats.completed += 1
        } else if (record.type === 'tool/call') stats.toolCalls += 1
        else if (record.type === 'tool/result') {
          if (record.data?.message?.isError) stats.toolErrors += 1
        } else if (record.type === 'workspace/changes') stats.changes += 1
        else if (record.type === 'deliverables/presented') stats.delivered += 1
      }
      byRole.set(role, stats)
    }
  }
  return byRole
}

function score(stats) {
  const reliability = stats.toolCalls ? 1 - stats.toolErrors / stats.toolCalls : 1
  const completion = stats.turns ? stats.completed / stats.turns : 0
  return { reliability, completion, value: Math.round(100 * reliability * completion) }
}

function verdict(stats) {
  if (stats.sessions < MIN_SESSIONS) return 'нет выборки'
  const measured = score(stats)
  if (measured.reliability < MIN_RELIABILITY || measured.completion < MIN_COMPLETION) return 'слабый'
  if (measured.value < 95) return 'под наблюдением'
  return 'ровно'
}

function pad(value, width) {
  return String(value).padEnd(width)
}

function report(registry, cutoff = 0, all = false) {
  const byRole = collect(cutoff, all)
  const ids = new Set([...Object.keys(registry), ...byRole.keys()])
  const rows = [...ids]
    .map((id) => {
      const stats = byRole.get(id) || {
        role: id,
        sessions: 0,
        turns: 0,
        completed: 0,
        toolCalls: 0,
        toolErrors: 0,
        changes: 0,
        delivered: 0,
        lastAt: 0,
      }
      return { ...stats, name: registry[id]?.title?.split(' (')[0] || id, ...score(stats), verdict: verdict(stats) }
    })
    .sort((a, b) => b.value - a.value || a.role.localeCompare(b.role))

  const head = ['роль', 'сессии', 'ходы', 'сбои', 'правки', 'счёт', 'вердикт']
  const body = rows.map((row) => [
    row.role,
    row.sessions ? String(row.sessions) : '—',
    row.turns ? `${row.completed}/${row.turns}` : '—',
    row.toolCalls ? String(row.toolErrors) : '—',
    row.changes ? String(row.changes) : '—',
    row.sessions ? `${row.value}%` : '—',
    row.verdict,
  ])
  const widths = head.map((cell, index) => Math.max(cell.length, ...body.map((row) => row[index].length)))
  const line = (cells) => cells.map((cell, index) => pad(cell, widths[index] + 2)).join('').trimEnd()
  console.log(line(head))
  for (const row of body) console.log(line(row))
  return rows
}

function archiveRole(id) {
  if (!id) throw new Error('укажите id: npm run agents:roster -- --archive <id>')
  if (CORE.has(id)) throw new Error(`${id}: ядро команды не архивируется`)
  const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))
  if (!registry[id]) throw new Error(`${id}: нет в реестре`)
  fs.mkdirSync(ARCHIVE, { recursive: true })
  const from = path.join(BODIES, `${id}.md`)
  const to = path.join(ARCHIVE, `${id}.md`)
  if (fs.existsSync(from)) fs.renameSync(from, to)
  delete registry[id]
  fs.writeFileSync(REGISTRY, `${JSON.stringify(registry, null, 2)}\n`, 'utf8')

  for (const script of ['rebuild-cards.mjs', 'dsh-presets.mjs']) {
    const args = script === 'rebuild-cards.mjs' ? ['--write'] : ['--write']
    const result = spawnSync('node', [path.join(ROOT, 'scripts', 'agents', script), ...args], { cwd: ROOT, encoding: 'utf8' })
    if (result.status !== 0) console.warn(`пересборка ${script}: ${result.stderr.trim() || 'ошибка'}`)
  }
  console.log(`${id}: карточка в docs/agents/archive/${id}.md, запись в реестре удалена, пересборка запущена`)
  console.log('Откат: git checkout -- docs/agents/registry.json agents/bodies agents/dsh')
}

const args = process.argv.slice(2)
const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))

const sinceIndex = args.indexOf('--since')
const hours = sinceIndex === -1 ? 0 : Number(args[sinceIndex + 1])
if (sinceIndex !== -1 && !(hours > 0)) throw new Error('окно: --since <часов>')
const cutoff = hours ? Date.now() - hours * 60 * 60 * 1000 : 0

if (args.includes('--archive')) {
  archiveRole(args[args.indexOf('--archive') + 1])
  process.exit(0)
}

if (hours) console.log(`окно: последние ${hours} ч`)
const rows = report(registry, cutoff, args.includes('--all'))
if (args.includes('--json')) {
  fs.writeFileSync(SCOREBOARD, `${JSON.stringify({ generatedAt: new Date().toISOString(), windowHours: hours || null, rows }, null, 2)}\n`, 'utf8')
  console.log(`\nснимок: docs/agents/scoreboard.json`)
}
const weak = rows.filter((row) => row.verdict === 'слабый')
if (weak.length) {
  console.log(`\nслабые: ${weak.map((row) => row.role).join(', ')} — улики в отчёт, архив по слову владельца`)
}
