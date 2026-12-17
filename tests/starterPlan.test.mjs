import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { localStarterPlan, previewFromReply, starterLimits } from '../utils/starterPlan.ts'

const stages = [
  { title: '  Первый   этап ', tasks: ['Начать\n работу', 'Лишняя задача'], id: 'foreign' },
  { title: 'Второй', tasks: ['Проверить'] },
  { title: 'Третий', tasks: ['Завершить'] },
]

function response(items) {
  return { reply: { actions: [
    { kind: 'createTask', payload: { title: 'Постороннее действие' } },
    { kind: 'createBoardPlan', payload: { name: 'Чужая цель', stages: items, boardId: 'other' } },
  ] } }
}

test('starter preview keeps the user goal and only three visible steps with one task each', () => {
  const reply = response([...stages, { title: 'Дополнительный', tasks: ['Другое'] }])
  assert.deepEqual(previewFromReply('  Моя   цель ', reply), {
    goal: 'Моя цель',
    stages: [
      { title: 'Первый этап', task: 'Начать работу' },
      { title: 'Второй', task: 'Проверить' },
      { title: 'Третий', task: 'Завершить' },
    ],
  })
})

test('starter preview declines incomplete, malformed or sensitive content as a whole', () => {
  for (const reply of [
    null, {}, { reply: { actions: [{ kind: 'createTask', payload: { stages } }] } },
    response(stages.slice(0, 2)), response(null),
  ]) assert.equal(previewFromReply('Цель', reply), null)

  for (const item of [
    null, { title: 'Этап', tasks: [] }, { title: 'Этап', tasks: [42] },
    { title: '  ', tasks: ['Дело'] }, { title: 'Этап', tasks: ['user@example.org'] },
    { title: 'а'.repeat(starterLimits.title + 1), tasks: ['Дело'] },
    { title: 'Этап', tasks: ['б'.repeat(starterLimits.task + 1)] },
  ]) assert.equal(previewFromReply('Цель', response([stages[0], item, stages[2]])), null)

  for (const goal of ['', ' ', 'Пароль', 'я'.repeat(starterLimits.goal + 1)]) {
    assert.equal(previewFromReply(goal, response(stages)), null)
  }
})

test('offline plans cover all example goals and a maximum-length custom goal within editor limits', () => {
  const goals = ['Запустить свой проект', 'Заговорить на английском', 'Вернуться в форму', 'я'.repeat(starterLimits.goal)]
  const plans = goals.map(localStarterPlan)
  assert.equal(new Set(plans.map(plan => plan.stages[0].task)).size, goals.length)
  plans.forEach(({ goal, stages }, i) => {
    assert.equal(goal, goals[i])
    assert.equal(stages.length, 3)
    for (const { title, task } of stages) {
      assert.ok(title.trim() && title.length <= starterLimits.title)
      assert.ok(task.trim() && task.length <= starterLimits.task)
    }
  })
})

test('the first plan is offered only inside the signed-in, non-demo app and saved on acceptance', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  assert.doesNotMatch(read('pages/index.vue'), /GoalPlanner|starterPlan|\/api\/ai\/act/i)
  const app = read('pages/app.vue')
  assert.match(app, /<GoalPlanner\b[^>]*@accept="acceptPlan"/)
  assert.match(app, /const firstKey = computed\(\(\) => auth\.isAuthenticated && auth\.currentUser\?\.id && !access\.isDemo/)
  assert.match(app, /if \([^)]*!firstKey\.value \|\| access\.isDemo\) return/)
  const planner = read('components/guided/GoalPlanner.vue')
  assert.match(planner, /async function generate\(\) \{\s*if \([^)]*!auth\.isAuthenticated \|\| access\.isDemo\) return/)
  assert.match(planner, /preview \|\| localStarterPlan\(/)
})
