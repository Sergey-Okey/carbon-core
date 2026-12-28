import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { normalizeTimiPlanStages, requestedTimiPlanCounts, timiPlanMeetsCounts, timiPlanCountsPossible, hasTimiPlanBranching } = await jiti.import('../shared/timiPlanLimits.ts')
const stagesOf = (length, tasks = 2) => Array.from({ length }, (_, i) => ({
  title: `Этап ${i+1}`, description: `Результат ${i+1}`, parent: i < 3 ? -1 : Math.floor((i - 3) / 2),
  tasks: Array.from({ length: tasks }, (_, j) => `Задача ${i+1} номер ${j+1}`),
}))
test('30+ is a lower bound, a complete branching tree passes but a two-stage response does not', () => {
  const thirty = normalizeTimiPlanStages(stagesOf(30))
  assert.ok(thirty && hasTimiPlanBranching(thirty))
  for (const text of ['Создай 30+ этапов', 'Построй не меньше 30 этапов', 'Создай не менее 30 этапов', 'Создай минимум 30 этапов', 'Создай 30 и более этапов']) {
    const counts = requestedTimiPlanCounts(text)
    assert.deepEqual(counts, { minStages: 30 }, text)
    assert.equal(timiPlanMeetsCounts(thirty, counts), true, text)
    assert.equal(timiPlanMeetsCounts(thirty.slice(0, 2), counts), false, text)
  }
})
test('bounded ranges are inclusive, while approximate quantities remain flexible', () => {
  const thirty = normalizeTimiPlanStages(stagesOf(30))
  for (const text of ['Создай 20–30 этапов', 'Создай от 20 до 30 этапов', 'Создай 20-30 этапов']) {
    const counts = requestedTimiPlanCounts(text)
    assert.deepEqual(counts, { minStages: 20, maxStages: 30 }, text)
    assert.equal(timiPlanMeetsCounts(thirty, counts), true, text)
    assert.equal(timiPlanMeetsCounts(thirty.slice(0, 19), counts), false, text)
    assert.equal(timiPlanMeetsCounts(normalizeTimiPlanStages(stagesOf(31)), counts), false, text)
  }
  assert.deepEqual(requestedTimiPlanCounts('Составь примерно 20–30 этапов'), {})
  assert.deepEqual(requestedTimiPlanCounts('Создай до 40 этапов'), { maxStages: 40 })
  assert.deepEqual(requestedTimiPlanCounts('Создай не более 40 этапов'), { maxStages: 40 })
  assert.deepEqual(requestedTimiPlanCounts('Создай 30 этапов и не менее 60 задач'), { stages: 30, minTasks: 60 })
  assert.deepEqual(requestedTimiPlanCounts('Создай 30 этапов по 2 задачи'), { stages: 30, tasksPerStage: 2 })
})
test('maximum 40/120 remains atomic; impossible lower bounds, exact counts, and ranges cannot pass', () => {
  const forty = normalizeTimiPlanStages(stagesOf(40,3))
  assert.equal(forty.length,40)
  assert.equal(hasTimiPlanBranching(forty),true)
  assert.equal(timiPlanCountsPossible(requestedTimiPlanCounts('Создай 40 этапов и 120 задач')), true)
  for (const text of ['Создай 60 этапов', 'Создай 100 этапов', 'Создай минимум 60 этапов', 'Создай 60+ этапов', 'Создай от 60 до 100 этапов', 'Создай 30 этапов и 100 задач', 'Создай 30 этапов и минимум 100 задач']) {
    assert.equal(timiPlanCountsPossible(requestedTimiPlanCounts(text)), false, text)
  }
  assert.equal(timiPlanCountsPossible(requestedTimiPlanCounts('Создай 30–60 этапов')), true)
  assert.equal(timiPlanCountsPossible(requestedTimiPlanCounts('Создай 40–30 этапов')), false)
  assert.equal(normalizeTimiPlanStages(stagesOf(60)), null)
  assert.equal(normalizeTimiPlanStages(stagesOf(100)), null)
})
test('direct counted-stage language is classified as planning, never numeric task titles or edits', async () => {
  const { timiResultKind } = await jiti.import('../server/utils/timiIntent.ts')
  for (const text of ['Составь 30+ этапов', 'Построй не меньше 30 этапов', 'Создай от 30 до 40 этапов', 'Составь дерево из 40 этапов', 'Составь 60 этапов', 'Составь 100 этапов']) {
    assert.equal(timiResultKind(text), 'stages', text)
  }
  for (const text of ['Создай задачу «30 этапов»', 'Создай 2 задачи про 30 этапов', 'Удали 30 этапов', 'Сколько сейчас 30 этапов?', 'Расскажи о 30 этапах']) {
    assert.equal(timiResultKind(text), null, text)
  }
})

test('separately stated task total and per-stage count are both mandatory in either order', () => {
  for (const text of [
    'Создай 30 этапов по 3 задачи на этап, всего 80 задач',
    'Создай 30 этапов, всего 80 задач, по 3 задачи на этап',
  ]) {
    const counts = requestedTimiPlanCounts(text)
    assert.deepEqual(counts, {stages:30,tasks:80,tasksPerStage:3}, text)
    assert.equal(timiPlanCountsPossible(counts), false, text)
  }
  const exact = requestedTimiPlanCounts('Создай 30 этапов по 3 задачи на этап, всего 90 задач')
  assert.deepEqual(exact, {stages:30,tasks:90,tasksPerStage:3})
  assert.equal(timiPlanCountsPossible(exact), true)
  assert.equal(timiPlanMeetsCounts(normalizeTimiPlanStages(stagesOf(30,3)), exact), true)
  const bounded = requestedTimiPlanCounts('Создай 30 этапов по 2 задачи, от 70 до 90 задач всего')
  assert.deepEqual(bounded, {stages:30,minTasks:70,maxTasks:90,tasksPerStage:2})
  assert.equal(timiPlanCountsPossible(bounded), false)
  assert.deepEqual(requestedTimiPlanCounts('Создай 30 этапов по 2 задачи, примерно 60 задач всего'), {stages:30,tasksPerStage:2})
})
