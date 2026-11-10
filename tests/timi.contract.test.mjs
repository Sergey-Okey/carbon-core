import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { normalizeReply, TIMI_ACTION_KINDS } = await jiti.import(
  '../server/utils/aiProtocol.ts',
)
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')

const replyWith = (actions, message = 'Действую.') =>
  normalizeReply(JSON.stringify({ message, question: null, options: [], actions, memory: [] }))

test('deleteTasks, resetAnalytics and delete actions join the protocol kinds', () => {
  assert.ok(TIMI_ACTION_KINDS.includes('deleteTasks'))
  assert.ok(TIMI_ACTION_KINDS.includes('resetAnalytics'))
  assert.ok(TIMI_ACTION_KINDS.includes('deleteBoard'))
  assert.ok(TIMI_ACTION_KINDS.includes('deleteMilestone'))
  assert.ok(TIMI_ACTION_KINDS.includes('updateBoard'))
  assert.ok(TIMI_ACTION_KINDS.includes('updateMilestone'))
  assert.ok(TIMI_ACTION_KINDS.includes('moveMilestone'))
  assert.ok(TIMI_ACTION_KINDS.includes('createReminder'))
})

test('board and stage rename/move keep only their contract fields', () => {
  const board = replyWith([
    { kind: 'updateBoard', payload: { id: 'b1', name: 'Работа', title: 'игнор' } },
  ])
  assert.deepEqual(board.actions, [{ kind: 'updateBoard', payload: { id: 'b1', name: 'Работа' } }])

  const milestone = replyWith([
    { kind: 'updateMilestone', payload: { id: 'm1', name: 'Запуск', branch: 'игнор' } },
  ])
  assert.deepEqual(milestone.actions, [
    { kind: 'updateMilestone', payload: { id: 'm1', name: 'Запуск' } },
  ])

  const move = replyWith([
    { kind: 'moveMilestone', payload: { id: 'm1', branch: 'Работа', title: 'игнор' } },
  ])
  assert.deepEqual(move.actions, [
    { kind: 'moveMilestone', payload: { id: 'm1', branch: 'Работа' } },
  ])

  const headless = replyWith([
    { kind: 'updateBoard', payload: { name: 'Без id' } },
    { kind: 'updateMilestone', payload: { id: 'm1' } },
    { kind: 'moveMilestone', payload: { id: 'm1' } },
  ])
  assert.deepEqual(headless.actions, [])
})

test('deleteTasks keeps only contract payload fields', () => {
  const reply = replyWith([
    { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT', 'TASK_DAY'], includeArchived: true } },
  ])
  assert.ok(reply)
  assert.deepEqual(reply.actions, [
    { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT', 'TASK_DAY'], includeArchived: true } },
  ])
})

test('deleteTasks without payload is valid and carries an empty clean object', () => {
  const missing = replyWith([{ kind: 'deleteTasks' }])
  assert.ok(missing)
  assert.deepEqual(missing.actions, [{ kind: 'deleteTasks', payload: {} }])

  const empty = replyWith([{ kind: 'deleteTasks', payload: {} }])
  assert.ok(empty)
  assert.deepEqual(empty.actions, [{ kind: 'deleteTasks', payload: {} }])
})

test('exceptTypes is validated against TASK_TYPES: unknown dropped, deduped, capped at 5', () => {
  const lower = replyWith([{ kind: 'deleteTasks', payload: { exceptTypes: ['habit'] } }])
  assert.deepEqual(lower.actions[0].payload, { exceptTypes: ['HABIT'] })

  const mixed = replyWith([
    { kind: 'deleteTasks', payload: { exceptTypes: ['BOARD', 'HABIT', 'HABIT', '', 42, 'TASK_DAY'] } },
  ])
  assert.deepEqual(mixed.actions[0].payload, { exceptTypes: ['HABIT', 'TASK_DAY'] })

  const allFive = ['TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'HABIT', 'TASK_DAY', 'TASK_WEEK']
  const capped = replyWith([{ kind: 'deleteTasks', payload: { exceptTypes: allFive } }])
  assert.deepEqual(capped.actions[0].payload.exceptTypes, [
    'TASK_DAY',
    'TASK_WEEK',
    'TASK_MONTH',
    'TASK_YEAR',
    'HABIT',
  ])

  const notArray = replyWith([{ kind: 'deleteTasks', payload: { exceptTypes: 'HABIT' } }])
  assert.deepEqual(notArray.actions[0].payload, {})
})

test('includeArchived survives only as strict true', () => {
  for (const value of ['yes', 1, 'true', false, null]) {
    const reply = replyWith([{ kind: 'deleteTasks', payload: { includeArchived: value } }])
    assert.deepEqual(reply.actions[0].payload, {}, `значение ${JSON.stringify(value)} не должно проходить`)
  }
})

test('resetAnalytics falls back to the least destructive scope', () => {
  const all = replyWith([{ kind: 'resetAnalytics', payload: { scope: 'all' } }])
  assert.deepEqual(all.actions[0].payload, { scope: 'all' })

  const cases = [undefined, {}, { scope: 'everything' }, { scope: 'ALL' }, { scope: 42 }]
  for (const payload of cases) {
    const reply = replyWith([{ kind: 'resetAnalytics', ...(payload ? { payload } : {}) }])
    assert.deepEqual(
      reply.actions[0].payload,
      { scope: 'completion' },
      `payload ${JSON.stringify(payload)} должен схлопнуться в completion`,
    )
  }
})

test('payload keys do not leak across kinds', () => {
  const reply = replyWith([
    { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT'], scope: 'all' } },
  ])
  assert.deepEqual(reply.actions[0].payload, { exceptTypes: ['HABIT'] })

  const reset = replyWith([
    { kind: 'resetAnalytics', payload: { scope: 'all', exceptTypes: ['HABIT'], id: 't1' } },
  ])
  assert.deepEqual(reset.actions[0].payload, { scope: 'all' })
})

test('single deleteTask actions are no longer cut to one per reply', () => {
  const reply = replyWith([
    { kind: 'deleteTask', payload: { id: 't1' } },
    { kind: 'deleteTask', payload: { id: 't2' } },
    { kind: 'deleteTask', payload: { id: 't3' } },
  ])
  assert.equal(reply.actions.length, 3)
  assert.deepEqual(reply.actions.map((action) => action.payload.id), ['t1', 't2', 't3'])

  const headless = replyWith([
    { kind: 'deleteTask', payload: { id: 't1' } },
    { kind: 'deleteTask', payload: { title: 'без id' } },
  ])
  assert.equal(headless.actions.length, 1, 'deleteTask без id по-прежнему отбрасывается')
})

test('each bulk kind is capped at one action per reply', () => {
  const reply = replyWith([
    { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT'] } },
    { kind: 'deleteTasks', payload: {} },
    { kind: 'resetAnalytics', payload: { scope: 'all' } },
    { kind: 'resetAnalytics', payload: {} },
  ])
  assert.deepEqual(reply.actions, [
    { kind: 'deleteTasks', payload: { exceptTypes: ['HABIT'] } },
    { kind: 'resetAnalytics', payload: { scope: 'all' } },
  ])
})

test('prompt lists the bulk actions and drops the one-delete rule', () => {
  assert.match(TIMI_SYSTEM_PROMPT, /deleteTasks\s+\{ "exceptTypes"/)
  assert.match(TIMI_SYSTEM_PROMPT, /resetAnalytics\s+\{ "scope"/)
  assert.doesNotMatch(TIMI_SYSTEM_PROMPT, /Не больше одного удаления за ответ/)
  assert.match(TIMI_SYSTEM_PROMPT, /одним deleteTasks или\s*\n?resetAnalytics/)
  assert.match(TIMI_SYSTEM_PROMPT, /а не десяток одиночных deleteTask/)
  assert.match(TIMI_SYSTEM_PROMPT, /привычки под\s*\n?удаление по умолчанию не попадают/)
  assert.match(TIMI_SYSTEM_PROMPT, /deleteBoard\s+\{ "id"/)
  assert.match(TIMI_SYSTEM_PROMPT, /deleteMilestone\s+\{ "id"/)
  assert.match(TIMI_SYSTEM_PROMPT, /updateBoard\s+\{ "id"/)
  assert.match(TIMI_SYSTEM_PROMPT, /updateMilestone\s+\{ "id"/)
  assert.match(TIMI_SYSTEM_PROMPT, /moveMilestone\s+\{ "id"/)
  assert.match(TIMI_SYSTEM_PROMPT, /createReminder\s+\{ "text"/)
  assert.match(TIMI_SYSTEM_PROMPT, /nowLocal/)
  assert.match(TIMI_SYSTEM_PROMPT, /activeBoardBranches/)
  assert.match(TIMI_SYSTEM_PROMPT, /Доски и этапы удаляй только по прямой просьбе/)
  assert.match(TIMI_SYSTEM_PROMPT, /последнюю доску не удаляй/)
  assert.match(TIMI_SYSTEM_PROMPT, /Общие и чужие доски/)

  assert.match(TIMI_SYSTEM_PROMPT, /ФОРМАТ ОТВЕТА/)
  assert.match(TIMI_SYSTEM_PROMPT, /Допустимые действия \(kind\/payload\):/)
  assert.match(TIMI_SYSTEM_PROMPT, /Правило трёх/)
})

const panelSource = await readFile(new URL('../components/ai/TimiPanel.vue', import.meta.url), 'utf8')
const timiSource = await readFile(new URL('../composables/useTimi.ts', import.meta.url), 'utf8')

test('action report rows are structured records, not bare strings', () => {
  assert.match(timiSource, /export interface TimiActionReport \{/)
  assert.match(timiSource, /kind: 'add' \| 'archive' \| 'remove' \| 'complete' \| 'update' \| 'warn'/)
  assert.match(timiSource, /const appliedActions = ref<TimiActionReport\[\]>\(\[\]\)/)
  assert.match(timiSource, /async function applyActions\(actions: TimiAction\[\] \| undefined\): Promise<TimiActionReport\[\]>/)
  assert.match(timiSource, /actions\?: TimiActionReport\[\]/)
})

test('panel renders lucide icons per kind instead of the literal check mark', () => {
  assert.doesNotMatch(panelSource, /✓/)
  assert.match(panelSource, /import \{[^}]*AlertCircle[^}]*Archive[^}]*Check[^}]*Pencil[^}]*Trash2[^}]*Undo2[^}]*\} from 'lucide-vue-next'/)
  assert.match(panelSource, /add: Plus,/)
  assert.match(panelSource, /archive: Archive,/)
  assert.match(panelSource, /remove: Trash2,/)
  assert.match(panelSource, /complete: Check,/)
  assert.match(panelSource, /update: Pencil,/)
  assert.match(panelSource, /warn: AlertCircle,/)
  assert.match(panelSource, /aria-live="polite"/)
  assert.match(panelSource, /aria-hidden="true"/)
})

test('report collapses to three rows with a plus-N tail', () => {
  assert.match(panelSource, /appliedActions\.value\.slice\(0, 3\)/)
  assert.match(panelSource, /appliedActions\.value\.length - 3/)
  assert.match(panelSource, /\{\{ hiddenActionCount \}\} ещё/)
})

test('action report is a centered glass plaque with library icons', () => {
  assert.match(
    panelSource,
    /\.timi-panel__applied \{\s*\n\s*display: flex;\s*\n\s*flex-direction: column;\s*\n\s*align-items: center;/,
  )
  assert.match(panelSource, /text-align: center;/)
  assert.match(panelSource, /\.timi-panel__applied-item \{[\s\S]*?@include glass;/)
  assert.match(panelSource, /\.timi-panel__applied-item \{[\s\S]*?border-radius: var\(--radius-full\);/)
  assert.match(panelSource, /\.timi-panel__applied-icon \{[\s\S]*?flex-shrink: 0;/)
  assert.match(panelSource, /\.timi-panel__applied-text \{[\s\S]*?overflow-wrap: break-word;/)
  assert.match(panelSource, /MoreHorizontal :size="14"/)
  assert.match(panelSource, /add: Plus,/)
})

test('panel clears the previous action report as soon as a new message is sent', () => {
  assert.match(
    timiSource,
    /async function send\(text: string[\s\S]{0,400}appliedActions\.value = \[\]\s*\n\s*lastBulkDeleted\.value = \[\]/,
  )
})

test('keyboard keeps the compact card above the keyboard instead of squeezing it', () => {
  assert.match(panelSource, /'is-keyboard-open': keyboardOpen/)
  assert.match(panelSource, /@focus="onFieldFocus"[\s\S]*?@blur="onFieldBlur"/)
  assert.match(panelSource, /&\.is-keyboard-open \{[\s\S]*?block-size: auto;/)
  assert.match(panelSource, /inset-block-end: var\(--timi-keyboard-inset, 0px\)/)
  assert.match(panelSource, /visualViewport\?\.addEventListener\('resize', onViewportChange\)/)
})

test('deleteTasks handler excludes habits by default and trusts nothing', () => {
  assert.match(timiSource, /case 'deleteTasks':/)
  assert.match(timiSource, /Array\.isArray\(payload\.exceptTypes\)/)
  assert.match(timiSource, /except \?\? new Set\(\['HABIT'\]\)/)
  assert.match(timiSource, /payload\.includeArchived === true/)
  assert.match(timiSource, /if \(task\.done \|\| excepted\.has\(task\.type\)\) continue/)
  assert.match(timiSource, /tasks\.deleteTask\(task\.id\)/)
  assert.match(timiSource, /lastBulkDeleted\.value = deletedIds/)
  assert.match(timiSource, /Удалил \$\{deletedIds\.length\} \$\{caption\} — можно вернуть/)
  assert.match(timiSource, /Удалил всё, кроме привычек/)
})

test('resetAnalytics handler clears history, levels and focus stats', () => {
  assert.match(timiSource, /case 'resetAnalytics':/)
  assert.match(timiSource, /tasks\.resetCompletionStats\(\)/)
  assert.match(timiSource, /if \(scope === 'all'\) resetFocusStats\(\)/)
  assert.match(timiSource, /Обнулил аналитику, уровни/)
  assert.match(timiSource, /Обнулил аналитику и уровни/)
})

test('undo restores exactly the stored id package and resets it', () => {
  assert.match(timiSource, /const lastBulkDeleted = ref<string\[\]>\(\[\]\)/)
  assert.match(timiSource, /const lastDeletedBoard = ref</)
  assert.match(timiSource, /const lastDeletedMilestone = ref</)
  assert.match(timiSource, /lastBulkDeleted\.value = \[\][\s\S]*?if \(!actions\?\.length\) return \[\]/)
  assert.match(timiSource, /function restoreLastBulk\(\) \{/)
  assert.match(timiSource, /tasks\.restoreTask\(id\)/)
  assert.match(timiSource, /branches\.replaceBoardsFromSync\(cloneJson\(boardPack\.boards\) as BoardDoc\[\]\)/)
  assert.match(timiSource, /branches\.updateBranch\(milestonePack\.branchId, \{/)
  assert.match(
    panelSource,
    /v-if="canUndoBulk && index === visibleActions\.length - 1"[\s\S]*?Undo2[\s\S]*?timi-panel__undo/,
  )
  assert.doesNotMatch(panelSource, /<span>Вернуть<\/span>/, 'кнопка не дублируется под плашками')
  assert.match(
    panelSource,
    /\.timi-panel__undo \{[\s\S]*?inline-size: var\(--space-6\);[\s\S]*?border-radius: var\(--radius-full\);/,
    'вернуть — круглая кнопка справа в плашке',
  )
})

test('rename and move handlers stay on the active board and borrow ids', () => {
  assert.match(timiSource, /case 'updateBoard':/)
  assert.match(timiSource, /branches\.updateBoard\(id, \{ name \}\)/)
  assert.match(timiSource, /case 'updateMilestone':/)
  assert.match(timiSource, /branches\.updateMilestone\(id, \{ name \}\)/)
  assert.match(timiSource, /case 'moveMilestone':/)
  assert.match(timiSource, /branches\.moveMilestoneToBranch\(id, target\.id\)/)
  assert.match(timiSource, /Не нашёл ветку/)
})

test('reminder action rejects the past and schedules through notifications', () => {
  assert.match(timiSource, /case 'createReminder':/)
  assert.match(timiSource, /notifications\.scheduleReminder/)
  assert.match(timiSource, /isCloudMode\(\)/)
  assert.match(timiSource, /\$fetch\('\/api\/reminders'/)
  assert.match(timiSource, /due\.getTime\(\) <= Date\.now\(\)/)
  assert.match(timiSource, /Это время уже прошло — назовите будущее/)
  assert.match(timiSource, /Напомню \$\{when\}/)
  assert.match(timiSource, /nowLocal,/)
  assert.match(timiSource, /timezone,/)
})

test('deleteBoard and deleteMilestone handlers are guarded by id and ownership', () => {
  assert.match(timiSource, /case 'deleteBoard':/)
  assert.match(timiSource, /branches\.boards\.find\(\(item\) => item\.id === id\)/)
  assert.match(timiSource, /if \(board\.shared\)/)
  assert.match(timiSource, /branches\.boards\.length <= 1/)
  assert.match(timiSource, /branches\.deleteBoard\(id\)/)
  assert.match(timiSource, /case 'deleteMilestone':/)
  assert.match(timiSource, /branches\.deleteMilestone\(id\)/)
  assert.match(timiSource, /role === 'viewer' \|\| activeBoard\?\.role === 'copy'/)
  assert.match(timiSource, /открой её, чтобы удалить/)
})

test('workspace snapshot lists stages of the active board with ids', () => {
  assert.match(timiSource, /activeBoard: activeBoard \? \{ id: activeBoard\.id, name: activeBoard\.name \} : null/)
  assert.match(timiSource, /activeBoardBranches: \(branches\.branches \|\| \[\]\)\.map/)
  assert.match(timiSource, /board\.id === activeBoard\?\.id/)
  assert.match(timiSource, /milestone\.id/)
  assert.match(timiSource, /milestone\.name/)
})

test('collapsed mobile panel sits flush with the safe area moved inside', () => {
  assert.doesNotMatch(panelSource, /inset-block-end: env\(safe-area-inset-bottom/)
  assert.match(
    panelSource,
    /&\.is-menu-hidden:not\(\.is-header-anchored\) \{\s*\n\s*inset-block-end: 0;\s*\n\s*padding-block-end: calc\(var\(--space-3\) \+ env\(safe-area-inset-bottom, 0px\)\);\s*\n\s*border-end-start-radius: 0;\s*\n\s*border-end-end-radius: 0;\s*\n\s*\}/,
  )
  assert.match(panelSource, /&\.is-compact:has\(\.timi-panel__applied\) \{/)
  assert.match(panelSource, /&\.has-choices \.timi-panel__applied \{\s*\n\s*order: -1;/)
  assert.match(
    panelSource,
    /@include mobile \{[\s\S]*?z-index: calc\(var\(--z-modal\) - 1\)/,
    'панель ввода не перекрывает модальные окна',
  )
})

const messageSource = await readFile(
  new URL('../components/ai/TimiMessage.vue', import.meta.url),
  'utf8',
)

test('cancelling an answer stays silent and drops the late reply', () => {
  assert.match(timiSource, /const controller = new AbortController\(\)/)
  assert.match(timiSource, /signal: controller\.signal,/)
  assert.match(timiSource, /if \(controller\.signal\.aborted\) return/)
  assert.match(timiSource, /if \(!controller\.signal\.aborted\) \{/)
  assert.match(
    timiSource,
    /function cancel\(\) \{\s*\n\s*abortController\?\.abort\(\)\s*\n\s*buildingPlan\.value = false/,
  )
  assert.doesNotMatch(timiSource, /function cancel\(\) \{[\s\S]{0,200}?\n\s*abortController = null/)
})

test('message bubbles blur through the glass token, not a hand-set filter', () => {
  assert.match(messageSource, /@include glass;/)
  assert.doesNotMatch(messageSource, /backdrop-filter: blur\(/)
})

test('failed answer pauses the queue instead of cascading errors', () => {
  assert.match(
    timiSource,
    /if \(status\.value !== 'error'\) void flushQueued\(\)/,
  )
})

test('reminder list widget keeps contextual round actions', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'Вот напоминания.',
    question: null,
    options: [],
    actions: [],
    memory: [],
    widget: {
      kind: 'list',
      items: [{
        icon: 'clock',
        label: 'Уснуть',
        value: 'rem-12345678',
        hint: 'сегодня 22:00',
        actions: ['snooze', 'complete', 'bogus', 'snooze'],
      }],
    },
  }))
  assert.ok(reply?.widget)
  assert.deepEqual(reply.widget.items[0].actions, ['snooze', 'complete'])
  assert.match(TIMI_SYSTEM_PROMPT, /workspace\.reminders/)
  assert.match(TIMI_SYSTEM_PROMPT, /snooze — отложить на 10 минут/)
})

test('reminders in the snapshot and round actions are wired through the UI', async () => {
  const widgetSource = await readFile(
    new URL('../components/ai/TimiWidget.vue', import.meta.url),
    'utf8',
  )
  const hubSource = await readFile(
    new URL('../components/ai/TimiHub.vue', import.meta.url),
    'utf8',
  )
  assert.match(timiSource, /reminders: useNotificationsStore\(\)\.reminders/)
  assert.match(timiSource, /applyWidgetAction/)
  assert.match(timiSource, /'\/api\/reminders\/action'/)
  assert.match(timiSource, /snooze'/)
  assert.match(widgetSource, /actionMeta/)
  assert.match(widgetSource, /emit\('action'/)
  assert.match(widgetSource, /timi-widget__action/)
  assert.doesNotMatch(panelSource, /Вернуть удаление/, 'у иконки отката нет подсказки')
  const actionButton = widgetSource.match(/class="timi-widget__action"[\s\S]*?<\/button>/)
  assert.ok(actionButton, 'нет круглой кнопки действия')
  assert.doesNotMatch(actionButton[0], /aria-label|title=/, 'у кнопки действия нет подписи и подсказки')
  assert.match(messageSource, /widget-action/)
  assert.match(hubSource, /applyWidgetAction/)
  assert.match(hubSource, /@widget-action="onWidgetAction/) 
})
