#!/usr/bin/env node


import { spawn } from 'node:child_process'
import { appendFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const historyPath = join(root, 'tests', 'runs.jsonl')
const MAX_RUNS = 40

async function runSuite() {
  // Match npm test's top-level Node suite on all supported platforms.
  // Passing a directory to node --test can be interpreted as a module path.
  const files = (await readdir(join(root, 'tests'), { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => join('tests', entry.name))
  if (!files.length) throw new Error('В tests нет файлов *.test.mjs')

  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, ['--experimental-strip-types', '--test', '--test-reporter=spec', ...files], {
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

const { readFile } = await import('node:fs/promises')
const lines = (await readFile(historyPath, 'utf8')).split('\n').filter(Boolean)
if (lines.length > MAX_RUNS) {
  await writeFile(historyPath, `${lines.slice(-MAX_RUNS).join('\n')}\n`, 'utf8')
}

console.log(
  `прогон записан: ${record.pass}/${record.tests} прошло, провалов ${record.fail}, ${(record.durationMs / 1000).toFixed(1)} с`
)
process.exit(record.ok ? 0 : 1)