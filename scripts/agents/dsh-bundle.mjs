#!/usr/bin/env node
// Собирает bundle для установки агентских пресетов carbon-core в профиль DeepSeek Harness.
// Источник истины — сгенерированный docs/agents/dsh/presets.patch.yml (см. dsh-presets.mjs).
// Установка: Tools -> Plugins -> Add plugin -> каталог tools/dsh-carbon-core-agents.
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const REGISTRY = path.join(ROOT, 'docs', 'agents', 'registry.json')
const SRC = path.join(ROOT, 'docs', 'agents', 'dsh', 'presets.patch.yml')
const DIR = path.join(ROOT, 'tools', 'dsh-carbon-core-agents')
const OUT = path.join(DIR, 'cordis.patch.yml')

const patch = fs.readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n').trimEnd() + '\n'
const presets = (YAML.parse(patch.replace(/!!js /g, '')) || [])
  .flatMap((entry) => entry?.insert || [])
  .filter((entry) => entry?.name === '@deepseek-ai/dsh-agent-preset')

const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))
const expected = Object.keys(registry).sort()
const actual = presets.map((preset) => preset.config.id).sort()

if (expected.join() !== actual.join()) {
  throw new Error(`пресеты не совпадают с реестром: в patch ${actual.join(', ')}, в реестре ${expected.join(', ')}`)
}

if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : ''
  if (current !== patch) {
    console.error('bundle расходится с docs/agents/dsh/presets.patch.yml')
    console.error('Почини: npm run agents:dsh:bundle')
    process.exit(1)
  }
  console.log(`bundle в порядке: пресетов ${presets.length}`)
  process.exit(0)
}

fs.mkdirSync(DIR, { recursive: true })
fs.writeFileSync(OUT, patch, 'utf8')
console.log(`собрано: ${OUT} (${presets.length} пресетов)`)
