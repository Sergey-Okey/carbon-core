import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('new accounts strip demo workspace and never seed outside demo mode', async () => {
  const app = await read('app.vue')
  const seed = await read('utils/demoSeed.ts')

  assert.match(app, /function stripDemoWorkspaceIfPresent/)
  assert.match(app, /demo@coreoflife\.app/)
  assert.match(app, /branch\.id === "COF"/)
  assert.match(app, /skipDemoCloud/)
  assert.match(seed, /if \(!accessStore\.isDemo\) return false/)
})

test('profile avatar saves immediately and achievements open a detail card', async () => {
  const profile = await read('components/profile/ProfilePanel.vue')
  assert.match(profile, /async function persistAvatar/)
  assert.match(profile, /await persistAvatar\(\)/)
  assert.match(profile, /selectedAchievement/)
  assert.match(profile, /achievement-card__track/)
  assert.match(profile, /remainText/)
})

test('auth email is plain text and password can be revealed', async () => {
  const auth = await read('components/auth/AuthPanel.vue')
  assert.match(auth, /class="password-toggle"/)
  assert.match(auth, /showPassword/)
  assert.match(auth, /type="text"/)
  assert.match(auth, /autocomplete="username"/)
  assert.match(auth, /-webkit-text-security: none/)
  assert.doesNotMatch(auth, /v-model="form.email"[\s\S]*type="email"/)
})

test('tag filters include tags from settings, not only used tags', async () => {
  const filters = await read('composables/useTaskFilters.ts')
  assert.match(filters, /tagsStore\.tags\.forEach/)
})

test('creating a task does not show the type selector', async () => {
  const form = await read('components/task/TaskForm.vue')
  assert.match(form, /<AppFormField v-if="showTypeField" label="Тип">/)
  assert.match(form, /const showTypeField = computed\([\s\S]*editing\.value \|\| props\.allowArchive/)
  assert.match(form, /hideType\?: boolean/)
  assert.doesNotMatch(form, /label="Тип задачи"/)
})

test('deleted tasks expire after three days and stay in their own section', async () => {
  const store = await read('stores/tasks.store.ts')
  const sections = await read('components/task/TaskSections.vue')
  const app = await read('app.vue')
  assert.match(store, /DELETED_TASK_TTL_MS = 3 \* 24 \* 60 \* 60 \* 1000/)
  assert.match(store, /COMPLETED_TASK_TTL_MS = 30 \* 24 \* 60 \* 60 \* 1000/)
  assert.match(store, /function pruneDeletedTasks/)
  assert.match(store, /function pruneCompletedTasks/)
  assert.match(store, /function pruneExpiredTasks/)
  assert.match(store, /task\.type === 'HABIT' \|\| !task\.done/)
  assert.match(store, /function sanitizeLoadedTasks/)
  assert.match(store, /purgedTaskIds/)
  assert.match(store, /isArchivedTask\(task\) \|\| task\.done/)
  assert.match(app, /pruneExpiredTasks|pruneExpiredTaskRecords/)
  assert.match(app, /sanitizeLoadedTasks/)
  assert.match(sections, /title="Удалённые"/)
  assert.match(sections, /restore-mode="deleted"/)
})

test('deleting a milestone keeps the parent branch and deleting a branch keeps its stages', async () => {
  const store = await read('stores/branches.store.ts')
  assert.match(store, /function deleteMilestone/)
  assert.doesNotMatch(
    store,
    /if \(branch\.milestones\.length === 0\) \{\s*deleteBranch\(branch\.id\)/
  )
  assert.match(store, /branch\.detached = true/)
  assert.doesNotMatch(store, /milestone\.icon = branch\.icon/)
})

test('habits can be completed only once per day', async () => {
  const store = await read('stores/tasks.store.ts')
  const card = await read('components/task/TaskCard.vue')
  assert.match(store, /function hasCompletionOnDate\(taskId: string, dateKey: string\)/, 'дубликат привычки больше не ищется по дню в журнале выполнений')
  assert.match(store, /function completeTask\(id: string, completionDate\?: Date\)/, 'completeTask не принимает дату выполнения')
  assert.match(store, /if \(!task\.lastCompletedAt \|\| at >= task\.lastCompletedAt\)/, 'бэкдейт сбрасывает более свежую отметку привычки')
  assert.match(card, /Сегодня уже выполнена/)
  assert.match(card, /task\.type === 'HABIT' && isHabitDoneToday/)
  assert.match(card, /:max-date="dayKey"/, 'календарь привычки не ограничен сегодняшним днём')
})

test('pomodoro keeps custom durations and a horizon task', async () => {
  const timer = await read('utils/focusTimer.ts')
  const panel = await read('components/focus/FocusPanel.vue')
  assert.match(timer, /FOCUS_DURATION_KEY/)
  assert.match(timer, /writeFocusTaskId/)
  assert.match(panel, /selectedTaskId/)
  assert.match(panel, /onPresetMinutes/)
  assert.match(panel, /task\.type\.startsWith\('TASK_'\)/)
})

test('focus dashboard adapts columns at desktop, tablet, and mobile widths', async () => {
  const panel = await read('components/focus/FocusPanel.vue')
  assert.match(panel, /class="today-shell"/)
  assert.match(panel, /grid-template-columns: minmax\(260px, 0\.85fr\) minmax\(0, 1\.35fr\)/)
  assert.match(panel, /grid-template-columns: minmax\(220px, 0\.9fr\) minmax\(0, 1\.2fr\)/)
  assert.match(panel, /grid-template-columns: minmax\(0, 1fr\)/)
})

test('board fit view uses the last touched branch and its stages', async () => {
  const flow = await read('components/branch/BranchFlow.vue')
  const store = await read('stores/branches.store.ts')
  assert.match(store, /lastTouchedBranchId/)
  assert.match(flow, /branch\.milestones\.map\(\(milestone\) => milestone\.id\)/)
  assert.match(flow, /showFirstSteps/)
  assert.match(flow, /add-stage/)
})

test('board icons support fill and the picker opens as a popover', async () => {
  const icons = await read('utils/boardIcons.ts')
  const picker = await read('components/ui/forms/AppIconPicker.vue')
  const note = await read('components/ui/forms/AppNoteEditor.vue')
  const branchNode = await read('components/branch/BranchNode.vue')

  assert.match(icons, /function boardIconWeight/)
  assert.match(icons, /@phosphor-icons\/vue/)
  assert.doesNotMatch(icons, /fill: 'currentColor'/)
  assert.match(picker, /Teleport to="body"/)
  assert.match(picker, /icon-picker__popover/)
  assert.match(note, /note-editor__toolbar/)
  assert.doesNotMatch(note, /note-editor__toolbar[\s\S]{0,180}color-surface-2/)
  assert.match(branchNode, /background: transparent/)
  assert.match(branchNode, /width: 8px !important/)
})
