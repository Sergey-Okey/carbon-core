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
const choicesSource = await readFile(new URL('../components/ai/TimiChoices.vue', import.meta.url), 'utf8')
const reportSource = await readFile(new URL('../components/ai/TimiReport.vue', import.meta.url), 'utf8')

test('action report rows are structured records, not bare strings', () => {
  assert.match(timiSource, /export interface TimiActionReport \{/)
  assert.match(timiSource, /kind: 'add' \| 'archive' \| 'remove' \| 'complete' \| 'update' \| 'warn'/)
  assert.match(timiSource, /const appliedActions = ref<TimiActionReport\[\]>\(\[\]\)/)
  assert.match(timiSource, /async function applyActions\([\s\S]*?actions: TimiAction\[\] \| undefined[\s\S]*?\): Promise<TimiActionReport\[\]>/)
  assert.match(timiSource, /actions\?: TimiActionReport\[\]/)
})

test('panel renders lucide icons per kind instead of the literal check mark', () => {
  assert.doesNotMatch(panelSource, /✓/)
  for (const iconFile of ['circle-alert', 'archive', 'check', 'pencil', 'trash-2', 'undo-2']) {
    assert.match(panelSource, new RegExp(`from 'lucide-vue-next/dist/esm/icons/${iconFile}\\.js'`))
  }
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
  const itemBlock = panelSource.match(/\.timi-panel__applied-item \{([\s\S]*?)\n\}/)?.[1] ?? ''
  const iconBlock = panelSource.match(/\.timi-panel__applied-icon \{([^}]*)\}/)?.[1] ?? ''
  const undoBlock = panelSource.match(/\.timi-panel__undo \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(
    panelSource,
    /\.timi-panel__applied \{\s*\n\s*display: flex;\s*\n\s*flex-direction: column;\s*\n\s*align-items: center;/,
  )
  assert.match(panelSource, /text-align: center;/)
  assert.match(panelSource, /\.timi-panel__applied-item \{[\s\S]*?@include glass;/)
  assert.match(panelSource, /\.timi-panel__applied-item \{[\s\S]*?border-radius: var\(--radius-full\);/)
  assert.match(
    itemBlock,
    /display: grid;/,
    'владелец просил структуру строки: слот иконки, текст, слот возврата — три колонки, а не центрированная flex-строка',
  )
  assert.match(
    itemBlock,
    /grid-template-columns: var\(--space-7\) minmax\(0, 1fr\) var\(--space-7\);/,
    'крайние колонки фиксированы токеном --space-7, поэтому левый край текста одинаков во всех чипах и не прыгает, когда возврата нет',
  )
  assert.match(
    itemBlock,
    /align-items: center;/,
    'текст и иконка выравниваются по вертикали планки, а не по её верхней кромке',
  )
  assert.match(
    itemBlock,
    /inline-size: 100%;/,
    'чипы отчёта равной ширины внутри панели — без рваных коротких строк',
  )
  assert.match(
    itemBlock,
    /color: var\(--input-text-ink\);/,
    'чернила поля ввода дают читаемый на градиенте тон, как у заголовка темы',
  )
  assert.doesNotMatch(
    itemBlock,
    /--color-success/,
    'зелёный текст отчёта убран прямым указанием владельца',
  )
  assert.match(
    itemBlock,
    /&\.is-warn \{\s*\n\s*color: var\(--color-warning\);/,
    'is-warn остаётся состоянием, а не декоративным цветом',
  )
  assert.match(
    iconBlock,
    /display: grid;\s*\n\s*place-items: center;/,
    'иконка центрируется внутри слота по обеим осям, слот задан сеткой',
  )
  assert.match(
    iconBlock,
    /inline-size: var\(--space-7\);\s*\n\s*block-size: var\(--space-7\);/,
    'фиксированные ширина и высота слота иконки — указание владельца, размеры только из токенов отступа',
  )
  assert.match(panelSource, /\.timi-panel__applied-text \{[\s\S]*?overflow-wrap: break-word;/)
  assert.match(
    panelSource,
    /\.timi-panel__applied-text \{[^}]*?text-align: start;/,
    'многострочный текст отчёта прижат к левому краю своей колонки',
  )
  assert.match(
    panelSource,
    /\.timi-panel__undo \{[^}]*?align-items: center;[^}]*?justify-self: end;/,
    'кнопка возврата стоит в правом слоте и центрирована по вертикали строки',
  )
  assert.match(
    undoBlock,
    /position: relative;/,
    'зона нажатия 44px без изменения видимого размера кнопки: псевдоэлемент отсчитывается от самой кнопки',
  )
  assert.match(
    undoBlock,
    /&::before \{[\s\S]*?content: '';[\s\S]*?position: absolute;[\s\S]*?inset: calc\(\(var\(--space-6\) - var\(--touch-target\)\) \/ 2\);/,
    'зона нажатия 44px без изменения видимого размера кнопки: невидимый отступ −10px с каждой стороны вокруг 24px кнопки',
  )
  assert.match(panelSource, /MoreHorizontal :size="14"/)
  assert.match(panelSource, /add: Plus,/)
})

test('panel clears the previous action report as soon as a new message is sent', () => {
  assert.match(
    timiSource,
    /async function send\(text: string[\s\S]{0,1200}appliedActions\.value = \[\]/,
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
  assert.match(timiSource, /\{ type: 'restoreTasks', ids: \[\.\.\.deletedIds\] \}/)
  assert.match(timiSource, /Удалил \$\{deletedIds\.length\} \$\{caption\} — можно вернуть/)
  assert.match(timiSource, /Удалил всё, кроме привычек/)
})

test('resetAnalytics handler clears history and levels without focus stats', () => {
  assert.match(timiSource, /case 'resetAnalytics':/)
  assert.match(timiSource, /tasks\.resetCompletionStats\(\)/)
  assert.doesNotMatch(timiSource, /resetFocusStats/)
  assert.match(timiSource, /Обнулил аналитику и уровни/)
})

test('undo restores exactly the stored id package and resets it', () => {
  assert.match(timiSource, /const undoRegistry = new Map<string, TimiUndoRecord>\(\)/)
  assert.match(timiSource, /function undoAppliedAction\(id: string\) \{/)
  assert.match(timiSource, /undoRegistry\.clear\(\)[\s\S]*?if \(!actions\?\.length\) return \[\]/)
  assert.match(timiSource, /const record = undoRegistry\.get\(id\)/)
  assert.match(timiSource, /undoRegistry\.delete\(id\)/)
  assert.match(timiSource, /for \(const taskId of record\.ids\) tasks\.restoreTask\(taskId\)/)
  const undo = timiSource.match(/function undoAppliedAction\(id: string\) \{([\s\S]*?)\n\}/)?.[1]
  assert.ok(undo, 'нет обработчика отмены строки')
  const restoreBoard = undo.match(/case 'restoreBoard': \{([\s\S]*?)\x0a {4}\}/)?.[1]
  assert.ok(restoreBoard, 'нет восстановления отдельной доски')
  assert.match(restoreBoard, /branches\.flushActiveBoard\(\)/)
  assert.match(
    restoreBoard,
    /const boards = \[\.\.\.branches\.boards\]\s+boards\.splice\(record\.index, 0, cloneJson\(record\.board\) as BoardDoc\)\s+branches\.replaceBoardsFromSync\(boards\)/,
    'удалённая доска вставляется в текущий список, не откатывая чужие изменения',
  )
  assert.match(restoreBoard, /board\.id === record\.board\.id/)
  assert.match(
    restoreBoard,
    /if \(!branches\.canAddBoard\(\)\) \{\s*undoRegistry\.set\(id, record\)\s*return/,
    'лимит досок не расходует отмену: строку можно повторить',
  )
  assert.match(
    restoreBoard,
    /if \(record\.wasActive && branches\.activeBoardId === record\.fallbackBoardId\) \{\s*branches\.setActiveBoard\(record\.board\.id\)/,
    'отмена не перехватывает выбор доски, изменённый после удаления',
  )
  const restoreMilestone = undo.match(/case 'restoreMilestone': \{([\s\S]*?)\x0a {4}\}/)?.[1]
  assert.ok(restoreMilestone, 'нет восстановления отдельного этапа')
  assert.match(
    restoreMilestone,
    /const branch = branches\.branches\.find\(\(item\) => item\.id === record\.branchId\)/,
  )
  assert.match(
    restoreMilestone,
    /if \(!branch\) \{\s*undoRegistry\.set\(id, record\)\s*return/,
    'отсутствующая ветка не расходует отмену',
  )
  assert.match(
    restoreMilestone,
    /const milestones = \[\.\.\.branch\.milestones\][\s\S]*?milestones\.splice\(restoreIndex, 0, cloneJson\(record\.milestone\) as Milestone\)\s+branches\.updateBranch\(record\.branchId, \{ milestones \}\)/,
    'возвращается только этап строки, а не старый список всех этапов',
  )
  assert.match(restoreMilestone, /record\.orderIds\.slice\(record\.index \+ 1\)/)
  assert.match(restoreMilestone, /record\.orderIds\.slice\(0, record\.index\)\.reverse\(\)/)
  assert.match(timiSource, /\.\.\.previousDeletes\.flatMap\(\(record\) => record\.edges\)/)
  assert.match(restoreMilestone, /for \(const edge of record\.edges\) branches\.addEdge\(cloneJson\(edge\) as Edge\)/)
  assert.doesNotMatch(undo, /record\.(?:boards|milestones)\b/, 'снимок всей доски или ветки откатывает чужие строки')
  assert.match(
    timiSource,
    /appliedActions\.value = appliedActions\.value\.filter\(\(row\) => row\.id !== id\)/,
    'после возврата строка уходит из отчёта, остальные остаются',
  )
  assert.match(
    panelSource,
    /v-if="item\.undoable"[\s\S]*?timi-panel__undo[\s\S]*?undoAppliedAction\(item\.id\)[\s\S]*?Undo2/,
    'возврат стоит у каждой обратимой строки, а не только у последней',
  )
  assert.match(
    reportSource,
    /v-if="item\.undoable"[\s\S]*?timi-report__undo[\s\S]*?emit\('undo', item\.id\)/,
    'внутри отчёта у каждой обратимой строки своя кнопка возврата',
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
  assert.match(timiSource, /branches\.updateMilestone\(id, updates\)/)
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

test('collapsed mobile panel sits flush with the safe area moved inside', async () => {
  assert.doesNotMatch(panelSource, /inset-block-end: env\(safe-area-inset-bottom/)
  assert.match(
    panelSource,
    /&\.is-menu-hidden:not\(\.is-header-anchored\) \{\s*\x0a\s*inset-block-end: 0;\s*\x0a\s*padding-block-end: calc\(var\(--space-3\) \+ env\(safe-area-inset-bottom, 0px\)\);\s*\x0a\s*border-end-start-radius: 0;\s*\x0a\s*border-end-end-radius: 0;\s*\x0a\s*\}/,
  )
  assert.match(panelSource, /&\.is-compact:has\(\.timi-panel__applied\) \{/)
  assert.match(panelSource, /&\.has-choices \.timi-panel__applied \{\s*\n\s*order: -1;/)
  const tokens = await readFile(new URL('../assets/styles/tokens/_z-index.scss', import.meta.url), 'utf8')
  const consent = await readFile(new URL('../components/base/AnalyticsConsent.vue', import.meta.url), 'utf8')
  const sticky = Number(tokens.match(/--z-sticky:\s*(\d+)/)?.[1])
  const modal = Number(tokens.match(/--z-modal:\s*(\d+)/)?.[1])
  const stickyLayer = source => sticky + Number(source.match(/z-index: calc\(var\(--z-sticky\) \+ (\d+)\)/)?.[1])
  const panel = stickyLayer(panelSource.slice(panelSource.indexOf('@include mobile {')))
  assert.ok(panel < stickyLayer(consent), 'панель ввода не перекрывает запрос согласия')
  assert.ok(panel < modal, 'панель ввода не перекрывает модальные окна')
})

const messageSource = await readFile(
  new URL('../components/ai/TimiMessage.vue', import.meta.url),
  'utf8',
)

test('cancelling an answer stays silent and drops the late reply', () => {
  assert.match(timiSource, /const controller = new AbortController\(\)/)
  assert.match(timiSource, /signal: controller\.signal,/)
  assert.match(timiSource, /if \(controller\.signal\.aborted\) return/)
  assert.match(timiSource, /if \(!controller\.signal\.aborted && chatId === activeChatId\.value && currentOwner\(\) === memoryOwner\) \{/)
  assert.match(
    timiSource,
    /function cancel\(\) \{\s*\n\s*abortController\?\.abort\(\)[\s\S]{0,150}buildingPlan\.value = false/,
  )
  assert.doesNotMatch(timiSource, /function cancel\(\) \{[\s\S]{0,200}?\n\s*abortController = null/)
})

test('message bubbles use a token surface for the user and transparent agent replies', () => {
  assert.match(messageSource, /&--user &__bubble \{[^}]*background: color-mix\(\s*in srgb,\s*var\(--timi-accent, var\(--color-accent\)\) \d+%,\s*var\(--glass-surface\)/)
  assert.match(messageSource, /&--agent &__bubble \{[^}]*background: transparent;/)
  assert.doesNotMatch(messageSource, /backdrop-filter: blur\(/)
})

test('milestone update covers description and task linking', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'Обновляю этап.',
    question: null,
    options: [],
    actions: [{
      kind: 'updateMilestone',
      payload: { id: 'm1', description: 'Первый запуск', taskIds: ['t1', 't2'], title: 'игнор' },
    }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [{
    kind: 'updateMilestone',
    payload: { id: 'm1', description: 'Первый запуск', taskIds: ['t1', 't2'] },
  }])
  assert.match(timiSource, /case 'updateMilestone':/)
  assert.match(timiSource, /updates\.taskIds = \[\.\.\.new Set/)
})

test('Timi can create a new board and does not grow branches without a request', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'Заведу отдельную доску.',
    question: null,
    options: [],
    actions: [{ kind: 'createBoard', payload: { name: 'Новая цель' } }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [{ kind: 'createBoard', payload: { name: 'Новая цель' } }])
  assert.match(TIMI_SYSTEM_PROMPT, /createBoard/)
  assert.match(TIMI_SYSTEM_PROMPT, /Не создавай новые ветки/)
  assert.match(TIMI_SYSTEM_PROMPT, /workspace\.friends/)
  assert.match(timiSource, /case 'createBoard':/)
  assert.match(timiSource, /branches\.addBoard\(\{ name \}\)/)
  assert.match(timiSource, /snapshot\.friends/)
})

test('choices on mobile keep a free-text input and Timi has a living personality', () => {
  assert.doesNotMatch(
    panelSource,
    /\.timi-panel__body \{\s*\n\s*display: none;/,
    'ввод не скрывается, когда есть готовые варианты',
  )
  assert.match(panelSource, /\.timi-panel__choices \{\s*\n\s*max-block-size: 34dvh;/)
  assert.match(TIMI_SYSTEM_PROMPT, /ХАРАКТЕР/)
  assert.match(TIMI_SYSTEM_PROMPT, /пошутить/)
  assert.match(TIMI_SYSTEM_PROMPT, /Эмоции выражай словами и эмодзи умеренно/)
})

test('board plan action creates a stage tree on the board', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'Рисую план.',
    question: null,
    options: [],
    actions: [{
      kind: 'createBoardPlan',
      payload: {
        name: 'Пекарня',
        stages: [
          { title: 'Исследование', description: 'Спрос и конкуренты', tasks: ['Собрать статистику'] },
          { title: 'Точка', parent: 0, tasks: ['Выбрать помещение'] },
        ],
      },
    }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [{
    kind: 'createBoardPlan',
    payload: {
      name: 'Пекарня',
      stages: [
        { title: 'Исследование', description: 'Спрос и конкуренты', tasks: ['Собрать статистику'] },
        { title: 'Точка', tasks: ['Выбрать помещение'], parent: 0 },
      ],
    },
  }])
  assert.match(TIMI_SYSTEM_PROMPT, /createBoardPlan/)
  assert.match(TIMI_SYSTEM_PROMPT, /parent/)
  assert.match(timiSource, /case 'createBoardPlan':/)
  assert.match(timiSource, /addMilestoneWithoutEdge/)
  assert.match(timiSource, /connectNodes\(parentId, milestone\.id\)/)
  assert.match(timiSource, /applyNetworkLayout\(planNodes, planEdges/)
  assert.match(timiSource, /replaceEdges\(\[\.\.\.branches\.edges\.filter\([\s\S]*?\.\.\.laidOut\.edges\]\)/)
})

test('choices repeat the question and the action report can expand', () => {
  assert.match(panelSource, /pendingQuestion/)
  assert.match(choicesSource, /timi-panel__choices-question/)
  assert.match(choicesSource, /Выберите вариант или напишите свой/)
  assert.match(panelSource, /const panelMode = ref<'ask' \| 'report'>\('ask'\)/)
  assert.match(panelSource, /panelMode\.value = 'report'/)
  assert.match(
    panelSource,
    /if \(!props\.mobileWorkspace && list\.length > 3 && list\.length > prevAppliedCount\) openReport\(\)/,
    'отчёт открывает только рост списка: отмена строки не гасит клавиатуру во время набора',
  )
  assert.match(panelSource, /<TimiReport[\s\S]*?v-if="panelMode === 'report'"/)
  assert.match(panelSource, /:actions="appliedActions"/)
  assert.match(reportSource, /v-for="item in actions"/)
  assert.match(reportSource, /\.timi-report__list \{[\s\S]*?overflow-y: auto;/)
  assert.match(panelSource, /&\.is-report \{[\s\S]*?max-block-size: min\(60dvh, 560px\);/)
  assert.doesNotMatch(panelSource, /\.timi-report-sheet/, 'отдельная модалка отчёта удалена')
  assert.match(choicesSource, /\.timi-panel__choice \{[\s\S]*?min-block-size: var\(--touch-target\);/)
  assert.doesNotMatch(choicesSource, /-webkit-line-clamp/, 'текст варианта не обрезается')
})

test('long choice labels keep intrinsic height inside the scrolling choice list', () => {
  const choiceBlock = choicesSource.match(/\.timi-panel__choice \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(
    choiceBlock,
    /flex-shrink: 0;/,
    'кнопки вариантов не сжимаются ниже высоты многострочной подписи',
  )
  assert.match(
    panelSource,
    /@include mobile \{[\s\S]*?\.timi-panel__choices \{[\s\S]*?overflow-y: auto;/,
    'ограниченный список вариантов прокручивается и на мобильной ширине',
  )
})

test('report keeps focus after undo and warn rows carry a text marker', () => {
  assert.match(panelSource, /ref="clearChatEl"/, 'один диалог: якорь возврата фокуса — очистка чата')
  assert.match(
    panelSource,
    /const anchor = moreEl\.value \?\? \(isMobile\.value \? clearChatEl\.value : null\)[\s\S]*?else if \(!isMobile\.value\) fieldEl\.value\?\.focus\(\)/,
    'закрытие отчёта фокусирует не-текстовый якорь, поле только на десктопе',
  )
  assert.match(
    panelSource,
    /if \(panelMode\.value === 'report'\) closeReport\(\)/,
    'ноль строк закрывает отчёт через closeReport, а не молча меняет режим',
  )
  assert.match(
    reportSource,
    /emit\('undo', item\.id\); keepFocus\(\$event\)/,
    'отмена строки ведёт фокус, а не роняет его в body',
  )
  assert.match(
    reportSource,
    /const target = buttons\?\.\[index\] \?\? buttons\?\.\[index - 1\] \?\? closeEl\.value/,
    'цепочка фокуса: следующая строка, иначе предыдущая, иначе закрытие',
  )
  assert.match(
    reportSource,
    /class="timi-report__warn">Не выполнено</,
    'warn отличим текстом, а не только цветом',
  )
  assert.match(
    reportSource,
    /<span class="timi-report__count" role="status" aria-live="polite">/,
    'живой регион отчёта — короткий счётчик строк',
  )
  assert.doesNotMatch(
    reportSource,
    /timi-report__list" aria-live/,
    'список не зачитывает весь остаток после каждой отмены',
  )
  assert.match(
    choicesSource,
    /\.timi-panel__choices-question \{[^}]*min-inline-size: 0;[^}]*overflow-wrap: anywhere;/,
    'длинный вопрос переносится, а не обрезается overflow панели',
  )
})

test('board plan drops duplicate stages, strips numbering and remaps parents', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'План.',
    question: null,
    options: [],
    actions: [{
      kind: 'createBoardPlan',
      payload: {
        stages: [
          { title: '01 Концепция и меню' },
          { title: 'Концепция и меню' },
          { title: '02 Экономика' },
          { title: '03 Помещение', parent: 2 },
          { title: '03 Помещение', parent: 0 },
        ],
      },
    }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [{
    kind: 'createBoardPlan',
    payload: {
      stages: [
        { title: 'Концепция и меню' },
        { title: 'Экономика' },
        { title: 'Помещение', parent: 1 },
      ],
    },
  }])
  assert.match(TIMI_SYSTEM_PROMPT, /ПЛАНИРОВАНИЕ ЦЕЛИ/)
  assert.match(TIMI_SYSTEM_PROMPT, /Максимум 3 вопроса/)
  assert.match(TIMI_SYSTEM_PROMPT, /срок/)
  assert.match(TIMI_SYSTEM_PROMPT, /деньги/)
  assert.match(TIMI_SYSTEM_PROMPT, /место/)
})

test('a clarifying question never applies actions or creates boards', () => {
  const reply = normalizeReply(JSON.stringify({
    message: 'Уточню бюджет.',
    question: 'Сколько денег готовы вложить?',
    options: ['до 300 тысяч', '300–700 тысяч', 'больше 700 тысяч'],
    actions: [{ kind: 'createBoard', payload: { name: 'Кофейня' } }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [])
  assert.equal(reply.options.length, 3)
  assert.match(TIMI_SYSTEM_PROMPT, /actions в этом ответе пустые/)
  assert.match(timiSource, /!response\.reply\.question/)
})

test('clearing chat removes the action report and a left swipe dismisses it', () => {
  assert.match(timiSource, /function clear\(\) \{[\s\S]*?appliedActions\.value = \[\]/)
  assert.match(timiSource, /function dismissAppliedActions\(\) \{[\s\S]*?appliedActions\.value = \[\]/)
  assert.doesNotMatch(timiSource, /function newChat\(/, 'один постоянный диалог')
  assert.match(panelSource, /dismissAppliedActions/)
  assert.match(panelSource, /closest\('\.timi-panel__applied'\)/)
  assert.match(panelSource, /dx <= -threshold/)
})

test('Timi plans like a strategist, choosing questions by domain instead of a fixed list', () => {
  assert.match(TIMI_SYSTEM_PROMPT, /ты стратег/)
  assert.match(TIMI_SYSTEM_PROMPT, /Сам определи 1–3 неизвестных/)
  assert.match(TIMI_SYSTEM_PROMPT, /не обязательный опросник/)
  assert.match(TIMI_SYSTEM_PROMPT, /узкое место, главный рычаг и риск/)
  assert.match(TIMI_SYSTEM_PROMPT, /критерий успеха/)
  assert.match(TIMI_SYSTEM_PROMPT, /поиском, а не спрашивай/)
})

test('plan stages get icons and colors in order without asking the user', async () => {
  const look = await readFile(new URL('../utils/planLook.ts', import.meta.url), 'utf8')
  assert.match(look, /STAGE_COLORS = \['#4caf7f', '#f59e0b', '#ff4d4d', '#d6d6d6'\]/)
  assert.match(look, /export function planStageLook/)
  assert.match(look, /ICON_RULES/)
  assert.match(timiSource, /case 'decorateBoard':/)
  assert.match(timiSource, /planStageLook\(stage\.title, index\)/)
  assert.match(timiSource, /Оформил \$\{stages\.length\} этапов/)
  assert.match(TIMI_SYSTEM_PROMPT, /decorateBoard/)
  assert.match(TIMI_SYSTEM_PROMPT, /Иконки и цвета этапов ставятся автоматически/)
})

test('Timi advances stages and breaks them into tasks without asking', () => {
  assert.ok(TIMI_ACTION_KINDS.includes('advancePlan'))
  assert.ok(TIMI_ACTION_KINDS.includes('addStageTasks'))
  assert.ok(TIMI_ACTION_KINDS.includes('linkStages'))
  const reply = normalizeReply(JSON.stringify({
    message: 'Двигаю план.',
    question: null,
    options: [],
    actions: [
      { kind: 'advancePlan', payload: {} },
      { kind: 'addStageTasks', payload: { stage: 'Экономика', tasks: ['Свести смету', 'Проверить юнит-экономику'] } },
      { kind: 'updateMilestone', payload: { id: 'm1', status: 'completed' } },
      { kind: 'linkStages', payload: { from: 'Экономика', to: 'Помещение' } },
    ],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [
    { kind: 'advancePlan', payload: { scope: 'active' } },
    { kind: 'addStageTasks', payload: { stage: 'Экономика', tasks: ['Свести смету', 'Проверить юнит-экономику'] } },
    { kind: 'updateMilestone', payload: { id: 'm1', status: 'completed' } },
    { kind: 'linkStages', payload: { from: 'Экономика', to: 'Помещение' } },
  ])
  assert.match(TIMI_SYSTEM_PROMPT, /ВЕДЕНИЕ ЦЕЛИ/)
  assert.match(TIMI_SYSTEM_PROMPT, /advancePlan/)
  assert.match(TIMI_SYSTEM_PROMPT, /addStageTasks/)
  assert.match(TIMI_SYSTEM_PROMPT, /linkStages/)
  assert.match(TIMI_SYSTEM_PROMPT, /decorateBranch/)
  assert.match(TIMI_SYSTEM_PROMPT, /Не спрашивай про цвет ветки/)
  assert.match(timiSource, /case 'advancePlan':/)
  assert.match(timiSource, /case 'addStageTasks':/)
  assert.match(timiSource, /case 'linkStages':/)
  assert.match(timiSource, /case 'decorateBranch':/)
  assert.match(timiSource, /status: milestone\.achieved \? 'completed' : milestone\.status/)
  assert.match(timiSource, /Следующий шаг/)
})

test('Timi can style a branch color and icon itself', () => {
  assert.ok(TIMI_ACTION_KINDS.includes('decorateBranch'))
  const reply = normalizeReply(JSON.stringify({
    message: 'Оформляю ветку.',
    question: null,
    options: [],
    actions: [{ kind: 'decorateBranch', payload: { branch: 'Кофейня', color: '#4caf7f', icon: 'target' } }],
    memory: [],
  }))
  assert.deepEqual(reply.actions, [
    { kind: 'decorateBranch', payload: { branch: 'Кофейня', color: '#4caf7f', icon: 'target' } },
  ])
  const invalid = normalizeReply(JSON.stringify({
    message: 'Оформляю ветку.',
    question: null,
    options: [],
    actions: [{ kind: 'decorateBranch', payload: { branch: 'Кофейня', color: 'красный' } }],
    memory: [],
  }))
  assert.deepEqual(invalid.actions, [
    { kind: 'decorateBranch', payload: { branch: 'Кофейня' } },
  ])
  assert.match(timiSource, /planBranchLook\(index\)/)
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
  assert.match(actionButton[0], /aria-label|title=/, 'у кнопки действия нет подписи и подсказки')
  assert.match(messageSource, /widget-action/)
  assert.match(hubSource, /applyWidgetAction/)
  assert.match(hubSource, /@widget-action="onWidgetAction/) 
})

const hubMotionSource = await readFile(
  new URL('../components/ai/TimiHub.vue', import.meta.url),
  'utf8',
)

test('panel rises into view on first mount instead of appearing instantly', () => {
  assert.match(
    panelSource,
    /\.timi-panel \{[\s\S]*?animation: timi-panel-in var\(--duration-slow\) var\(--ease-emphasized\);/,
    'панель не возникает мгновенно: один подъём снизу с затуханием при каждом монтировании, только токены движения',
  )
  assert.match(
    panelSource,
    /@keyframes timi-panel-in \{\s*\n\s*from \{\s*\n\s*opacity: 0;\s*\n\s*transform: translateY\(var\(--space-6\)\);/,
    'задано только стартовое состояние: конечное берётся из собственного стиля панели — анимация не конкурирует с transition-свойствами корпуса',
  )
  assert.match(
    panelSource,
    /&\.is-offscreen \{\s*\n\s*display: none;/,
    'offscreen остаётся display:none: появление анимируется как анимация, а не как переход, и скрытое состояние не светится посреди экрана',
  )
  assert.match(
    panelSource,
    /transition: inset-block-end var\(--duration-normal\) var\(--ease-emphasized\), block-size var\(--duration-normal\) var\(--ease-emphasized\);/,
    'свойства и времена geometry-перехода корпуса не тронуты появлением — запрет тикета 0042 на месте',
  )
})

test('report plaque and choices follow the shell with one duration pairing', () => {
  assert.match(
    panelSource,
    /<Transition name="timi-applied">/,
    'плашка отчёта входит через Transition на уровне контейнера',
  )
  assert.match(
    panelSource,
    /class="timi-panel__applied"/,
    'у отчёта есть класс плашки',
  )
  assert.match(
    panelSource,
    /\.timi-applied-enter-active \{\s*\n\s*transition:\s*\n\s*opacity var\(--duration-normal\) var\(--ease-emphasized\) var\(--duration-fast\),\s*\n\s*transform var\(--duration-normal\) var\(--ease-emphasized\) var\(--duration-fast\);/,
    'связка длительностей: контент идёт var(--duration-normal) с задержкой var(--duration-fast) — плашка стартует чуть позже корпуса, переход читается одним движением',
  )
  assert.match(
    panelSource,
    /\.timi-applied-enter-from \{\s*\n\s*opacity: 0;\s*\n\s*transform: translateY\(var\(--space-2\)\);/,
    'rise+fade плашки только по opacity/transform — высота плашки не дёргает ленту при появлении',
  )
  assert.match(
    panelSource,
    /\.timi-applied-leave-active \{\s*\x0a\s*position: absolute;\s*\x0a\s*inset-inline-start: var\(--space-3\);\s*\x0a\s*max-inline-size: calc\(100% - var\(--space-6\)\);\s*\x0a\s*transition:\s*\x0a\s*opacity var\(--duration-fast\) var\(--ease-standard\);/,
    'уход плашки — короткое затухание без задержки и вне потока: кнопка «Готово» не подрезана',
  )
  assert.match(
    panelSource,
    /\.timi-choice-enter-active \{\s*\n\s*transition:\s*\n\s*opacity var\(--duration-normal\) var\(--ease-standard\) var\(--duration-fast\),\s*\n\s*transform var\(--duration-normal\) var\(--ease-standard\) var\(--duration-fast\);/,
    'варианты отвечают той же паре normal-длительность + fast-задержка: весь контент панели позже корпуса, geometry has-choices не тронута',
  )
  assert.match(
    panelSource,
    /\.timi-choice-leave-active \{\s*\n\s*transition:\s*\n\s*opacity var\(--duration-fast\) var\(--ease-standard\),/,
    'уход вариантов остался быстрым — mode out-in не растягивает смену состояния панели',
  )
  assert.doesNotMatch(panelSource, /transition: all/, 'нет transition: all — анимируются только конкретные свойства')
})

test('feed bubbles rise and fade at the container level without touching TimiMessage', () => {
  assert.match(
    hubMotionSource,
    /<TransitionGroup\s*\n\s*tag="div"\s*\n\s*class="timi-hub__list"\s*\n\s*:name="feedTransition"/,
    'rise+fade сообщений живёт на контейнере ленты: TimiMessage.vue не тронут, ключ сообщения был раньше',
  )
  assert.match(
    hubMotionSource,
    /\.timi-hub__list \{\s*\n\s*display: contents;/,
    'обёртка TransitionGroup не меняет флекс-раскладку: пузыри остаются прямыми флекс-элементами ленты с её gap',
  )
  assert.match(
    hubMotionSource,
    /\.timi-feed-enter-from \{\s*\n\s*opacity: 0;\s*\n\s*transform: translateY\(var\(--space-4\)\);/,
    'вход пузыря только по opacity/transform: layout не сдвигается, прилипание к низу скролла не даёт скачка',
  )
  assert.match(
    hubMotionSource,
    /\.timi-feed-enter-active \{\s*\n\s*transition:\s*\n\s*opacity var\(--duration-normal\) var\(--ease-standard\),\s*\n\s*transform var\(--duration-normal\) var\(--ease-standard\);/,
    'лента входит в темпе корпуса панели (--duration-normal) — пузырь и панель живут одним языком движения',
  )
  assert.doesNotMatch(hubMotionSource, /transition: all|will-change: all/, 'в ленте нет all-переходов и all-подсказок композитору')
})

test('chat swap replaces history without an enter-storm on every bubble', () => {
  assert.match(
    hubMotionSource,
    /const feedTransition = computed\(\(\) => \(feedMuted\.value \? 'timi-feed-instant' : 'timi-feed'\)\)/,
    'имя перехода — единственная ручка, которой движение ленты включается и выключается',
  )
  assert.match(
    hubMotionSource,
    /watch\(activeChatId, \(\) => \{\s*\x0a\s*stickToBottom\.value = true\s*\x0a\s*feedMuted\.value = true\s*\x0a\s*nextTick\(\(\) => \{\s*\x0a\s*feedMuted\.value = false\s*\x0a\s*pinFeedBottom\(\)\s*\x0a\s*\}\)/,
    'watch срабатывает до перерисовки: весь список подменяется под instant-именем, анимация возвращается в следующем тике — переключение чатов не дёргает ленту',
  )
  assert.match(
    hubMotionSource,
    /\.timi-feed-instant-enter-active,\s*\n\.timi-feed-instant-leave-active,\s*\n\.timi-feed-instant-move \{\s*\n\s*transition: none;/,
    'instant-класс не задаёт переходных свойств — при подмене списка браузер не анимирует ничего',
  )
})

test('all new motion is silenced under prefers-reduced-motion', () => {
  assert.match(
    panelSource,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.timi-panel \{\s*\n\s*animation: none;/,
    'подъём панели при появлении глушится в том же блоке, что дыхание ореола',
  )
  assert.match(
    panelSource,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.timi-choice-enter-active,\s*\x0a\s*\.timi-choice-leave-active,\s*\x0a\s*\.timi-applied-enter-active,\s*\x0a\s*\.timi-applied-leave-active \{\s*\x0a\s*transition: none;/,
    'задержки и переходы вариантов и плашки отчёта обнулены внутри reduced-блока',
  )
  assert.match(
    choicesSource,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.timi-panel__choice \{\s*\n\s*transition: none;/,
    'переходы кнопок вариантов глушатся в своём компоненте',
  )
  assert.match(
    reportSource,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?transition: none;/,
    'переходы кнопок отчёта глушатся под reduced-motion',
  )
  assert.match(
    hubMotionSource,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.timi-feed-enter-active,\s*\n\s*\.timi-feed-leave-active \{\s*\n\s*transition: none;/,
    'вход и уход пузырей ленты выключены рядом с пульсацией точек индикатора',
  )
})
