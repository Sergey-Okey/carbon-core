import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')
const { TIMI_INPUT_CLARIFICATION } = await jiti.import('../server/utils/timiInputClarification.ts')

test('Timi receives context-aware clarification rules without a minimum input length', () => {
  assert.ok(TIMI_SYSTEM_PROMPT.includes(TIMI_INPUT_CLARIFICATION))
  assert.match(TIMI_INPUT_CLARIFICATION, /пользователю|спокойно спроси/u)
  assert.match(TIMI_INPUT_CLARIFICATION, /Не оценивай его\s+сообщение/u)
  assert.match(TIMI_INPUT_CLARIFICATION, /actions и\s+memory пустыми/u)
  assert.match(TIMI_INPUT_CLARIFICATION, /по смыслу, не по длине/u)
})