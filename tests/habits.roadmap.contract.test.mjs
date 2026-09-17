import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('habits can be linked to milestones and show streak metrics', async () => {
  const archive = await read('utils/taskArchive.ts')
  const habits = await read('utils/habitStats.ts')
  const node = await read('components/branch/MilestoneNode.vue')
  const store = await read('stores/branches.store.ts')

  assert.match(archive, /task\.type === 'HABIT' \|\| isHorizonTask/)
  assert.doesNotMatch(archive, /task\.type !== 'HABIT'/)
  assert.match(habits, /export function summarizeHabits/)
  assert.match(habits, /computeStreak/)
  assert.match(node, /hasLinkedHabits/)
  assert.match(node, /habitSummary\.streak/)
  assert.match(node, /Привычки/)
  assert.match(store, /isHorizonTask\(task!\.type\)/)
})

test('roadmap page keeps public shell tokens and COF 3.0 spine', async () => {
  const page = await read('pages/roadmap.vue')
  const publicNav = await read('components/base/PublicInfoPage.vue')

  assert.match(page, /roadmap-page/)
  assert.match(page, /roadmap-spine/)
  assert.match(page, /spine__rail-fill/)
  assert.match(page, /COF 3\.0/)
  assert.match(page, /var\(--space-/)
  assert.match(page, /var\(--color-accent\)/)
  assert.match(page, /layout:\s*false/)
  assert.match(page, /Общий доступ/)
  assert.match(page, /Тестирование/)
  assert.match(publicNav, /to="\/roadmap"/)
})
