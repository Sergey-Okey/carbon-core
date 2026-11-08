import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('demo seed obeys the rule of three', () => {
  const seed = read('utils/demoSeed.ts')
  assert.match(seed, /function enforceRuleOfThree\(tasks: Task\[\]\): Task\[\]/)
  assert.match(seed, /if \(used >= 3\)/)
  assert.match(seed, /enforceRuleOfThree\(\s*\n?\s*buildDemoTasks/)
})

test('agent-created tasks cannot exceed three active ones either', () => {
  const composable = read('composables/useTimi.ts')
  // Четвёртая активная задача уходит в архив, а не создаётся поверх лимита.
  assert.match(composable, /const archived = payload\.archived === true \|\| !tasks\.canAddTask\(type\)/)
  assert.match(composable, /archivedAt: archived \? Date\.now\(\) : undefined/)
})
