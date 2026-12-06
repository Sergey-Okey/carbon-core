import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'
// Манифест тестов лежит в рабочей копии рядом с приложением
// (WorkingDirectory сервиса = корень репозитория). Тесты здесь не запускаются:
// панель показывает только то, что покрыто, — и когда это обновляли.

type TestsManifest = {
  generatedAt: string
  totalFiles: number
  totalCases: number
  oldest: string
  newest: string
  zones: Array<{ id: string; label: string; files: number; cases: number }>
  files: Array<{ path: string; cases: number; bytes: number; updated: string }>
}

type TestRun = {
  at: string
  ok: boolean
  code: number
  tests: number
  pass: number
  fail: number
  skipped: number
  durationMs: number
}

async function readRuns(): Promise<TestRun[]> {
  const path = join(process.cwd(), 'tests', 'runs.jsonl')
  try {
    const raw = await readFile(path, 'utf8')
    return raw
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as TestRun)
      .slice(-10)
      .reverse()
  } catch {
    return []
  }
}

function manifestPath(): string {
  const override = String(process.env.COF_TESTS_MANIFEST || '').trim()
  if (override) return override
  return join(process.cwd(), 'tests', 'manifest.json')
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const path = manifestPath()
  try {
    const raw = await readFile(path, 'utf8')
    const parsed = JSON.parse(raw) as TestsManifest
    const files = Array.isArray(parsed.files) ? parsed.files : []
    return {
      available: true,
      path,
      generatedAt: String(parsed.generatedAt || ''),
      totalFiles: Number(parsed.totalFiles || files.length),
      totalCases: Number(parsed.totalCases || 0),
      oldest: String(parsed.oldest || ''),
      newest: String(parsed.newest || ''),
      zones: Array.isArray(parsed.zones) ? parsed.zones : [],
      newestFiles: [...files]
        .sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
        .slice(0, 8),
      runs: await readRuns(),
    }
  } catch {
    return {
      available: false,
      path,
      generatedAt: '',
      totalFiles: 0,
      totalCases: 0,
      oldest: '',
      newest: '',
      zones: [],
      newestFiles: [],
      runs: await readRuns(),
    }
  }
})