#!/usr/bin/env node

// Манифест тестов для админки: что покрыто и чем. Не запускает тесты —
// только читает дерево `tests/`, поэтому безопасен и быстрый.
// Обновление: `npm run tests:manifest` (в коммите лежит готовый файл).

import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const testsDir = join(root, 'tests')

const ZONES = [
  { id: 'unit', label: 'Юнит', match: (path) => path.startsWith('tests/unit/') },
  { id: 'e2e', label: 'E2E', match: (path) => path.startsWith('tests/e2e/') },
  { id: 'security', label: 'Безопасность', match: (path) => /security|session\.revocation/.test(path) },
  { id: 'contract', label: 'Контракты', match: () => true },
]

async function collect(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collect(full)))
      continue
    }
    if (!/\.(test\.mjs|spec\.ts)$/.test(entry.name)) continue
    const info = await stat(full)
    const source = await readFile(full, 'utf8').catch(() => '')
    const cases =
      (source.match(/(?:^|\n)\s*test\(/g) || []).length +
      (source.match(/(?:^|\n)\s*it\(/g) || []).length
    files.push({
      path: relative(root, full).replace(/\\/g, '/'),
      cases,
      bytes: info.size,
      updated: new Date(info.mtimeMs).toISOString().slice(0, 10),
    })
  }
  return files
}

const files = (await collect(testsDir)).sort((a, b) => a.path.localeCompare(b.path))

// Зоны не пересекаются: файл попадает в первую подходящую, остаток — контракты.
const claimed = new Set()
const zones = ZONES.map((zone) => {
  const members = files.filter((file) => !claimed.has(file.path) && zone.match(file.path))
  members.forEach((file) => claimed.add(file.path))
  return {
    id: zone.id,
    label: zone.label,
    files: members.length,
    cases: members.reduce((sum, file) => sum + file.cases, 0),
  }
}).filter((zone) => zone.files > 0)

const manifest = {
  generatedAt: new Date().toISOString(),
  totalFiles: files.length,
  totalCases: files.reduce((sum, file) => sum + file.cases, 0),
  oldest: files.reduce((min, file) => (file.updated < min ? file.updated : min), files[0]?.updated ?? ''),
  newest: files.reduce((max, file) => (file.updated > max ? file.updated : max), files[0]?.updated ?? ''),
  zones,
  files,
}

const target = join(root, 'tests', 'manifest.json')
await mkdir(dirname(target), { recursive: true })
await writeFile(target, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(`манифест: ${manifest.totalFiles} файлов, ${manifest.totalCases} случаев → tests/manifest.json`)