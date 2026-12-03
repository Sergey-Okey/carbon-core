#!/usr/bin/env node

// Прогон контрактных тестов с записью результата в историю: панель показывает
// не «когда-то зелёное», а последние фактические прогоны этой машины.
// Запуск: npm run tests:run

import { spawn } from 'node:child_process'
import { appendFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const historyPath = join(root, 'tests', 'runs.jsonl')
const MAX_RUNS = 40

function runSuite() {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, ['--experimental-strip-types', '--test', 'tests'], {
      cwd: root,
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += String(chunk)
      process.stdout.write(chunk)
    })
    child.stderr.on('data', (chunk) => {
      output += String(chunk)
      process.stderr.write(chunk)
    })
    child.on('close', (code) => resolve({ code: code ?? 1, output, ms: Date.now() - started }))
  })
}

function pick(output, name) {
  const match = output.match(new RegExp(`^ℹ ${name} (\\d+)`, 'm'))
  return match ? Number(match[1]) : 0
}

const result = await runSuite()
const record = {
  at: new Date().toISOString(),
  ok: result.code === 0,
  code: result.code,
  tests: pick(result.output, 'tests'),
  pass: pick(result.output, 'pass'),
  fail: pick(result.output, 'fail'),
  skipped: pick(result.output, 'skipped'),
  durationMs: result.ms,
}

await appendFile(historyPath, `${JSON.stringify(record)}\n`, 'utf8').catch(async (error) => {
  console.error('не удалось записать историю:', error)
})

// Историю держим короткой: файл читает админка, ему не нужны годы прогонов.
const { readFile } = await import('node:fs/promises')
const lines = (await readFile(historyPath, 'utf8')).split('\n').filter(Boolean)
if (lines.length > MAX_RUNS) {
  await writeFile(historyPath, `${lines.slice(-MAX_RUNS).join('\n')}\n`, 'utf8')
}

console.log(
  `прогон записан: ${record.pass}/${record.tests} прошло, провалов ${record.fail}, ${(record.durationMs / 1000).toFixed(1)} с`
)
process.exit(record.ok ? 0 : 1)