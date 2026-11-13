import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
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

test('статус привычки за день читает реактивный ключ дня, а не new Date()', async () => {
  const card = await read('components/task/TaskCard.vue')
  const node = await read('components/branch/MilestoneNode.vue')
  const metrics = await read('composables/useAnalyticsMetrics.ts')
  const dayKey = await read('composables/useDayKey.ts')

  assert.match(card, /const dayKey = useDayKey\(\)/, 'TaskCard не подключил реактивный ключ дня')
  assert.match(node, /const dayKey = useDayKey\(\)/, 'MilestoneNode не подключил реактивный ключ дня')
  assert.match(metrics, /const todayKey = useDayKey\(\)/, 'useAnalyticsMetrics не подключил реактивный ключ дня')

  assert.doesNotMatch(card, /getLocalDateKey\(new Date\(\)\)/, 'TaskCard снова сравнивает день привычки с new Date() — после полуночи статус не обнулится')
  assert.doesNotMatch(node, /getLocalDateKey\(new Date\(\)\)/, 'MilestoneNode снова сравнивает день привычки с new Date()')
  assert.doesNotMatch(metrics, /computed\(\(\) => getLocalDateKey\(new Date\(\)\)\)/, 'todayKey снова нереактивный computed от new Date()')

  assert.match(card, /computeHabitStat\(tasksStore\.completionLog, props\.task\.id, dayKey\.value\)/, 'серия TaskCard считается без реактивного ключа дня')
  assert.match(node, /dayKey\.value/, 'MilestoneNode не передаёт ключ дня в статистики привычек')

  assert.match(dayKey, /import\.meta\.client/, 'ключ дня должен инициализироваться на клиенте, SSR-safe')
  assert.match(dayKey, /setTimeout/, 'нет таймера до полуночи')
  assert.match(dayKey, /visibilitychange/, 'нет перепроверки ключа при возвращении вкладки')
  assert.match(dayKey, /focus/, 'нет перепроверки ключа после сна ноутбука')
})

test('roadmap page keeps public shell tokens and COF 3.0 spine', async () => {
  const page = await read('pages/roadmap.vue')
  const roadmap = await read('composables/useRoadmap.ts')
  const publicNav = await read('components/base/PublicInfoPage.vue')

  assert.match(page, /roadmap-page/)
  assert.match(page, /class="roadmap-map"/)
  assert.match(page, /class="roadmap-rail-item"/)
  assert.match(page, /class="roadmap-rail__fill"/)
  assert.match(roadmap, /title: 'COF 3\.0'/)
  assert.match(roadmap, /title: 'Облако'/)
  assert.match(roadmap, /title: 'Стабильность'/)
  assert.match(page, /var\(--space-/)
  assert.match(page, /var\(--success\)/)
  assert.match(page, /var\(--text\)/)
  assert.match(page, /layout:\s*false/)
  assert.match(roadmap, /title: 'Совместно'/)
  assert.match(roadmap, /title: 'Стабильность'/)
  assert.match(publicNav, /to="\/roadmap"/)
})
