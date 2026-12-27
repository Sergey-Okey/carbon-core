// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createError, type H3Event } from 'h3'
import type { SqlClient } from '../../server/utils/database'
import type { ReminderSource } from '../../types/reminder.types'
import {
  deriveReminderSchedule, getReminderOccurrence, isHabitCompletedForOccurrence, isReminderDateKey,
  normalizeReminderTimezone, parseNotificationPreferencesUpdate, parseReminderSource,
  parseReminderSubscriptionUpdate, reminderCompletionDateKey, reminderDateKeyAt, resolveReminderWallTime,
} from '../../utils/reminderSchedule'
import {
  createReminderEvent, disableReminderSubscription, getNotificationPreferences, getReminderSubscription,
  listReminderSubscriptions, putNotificationPreferences, putReminderSubscription, readReminderDeliveryState,
  readReminderSource, reminderEventId, reminderScheduleFingerprint, validateReminderSourceSnapshot,
} from '../../server/utils/reminderSubscriptionsStorage'
import listApi from '../../server/api/reminder-subscriptions/index.get'
import putApi from '../../server/api/reminder-subscriptions/index.put'
import deleteApi from '../../server/api/reminder-subscriptions/[id].delete'
import preferencesGetApi from '../../server/api/notifications/preferences.get'
import preferencesPutApi from '../../server/api/notifications/preferences.put'
import { useTasksStore } from '../../stores/tasks.store'
import { getLocalDateKey } from '../../utils/analyticsMath'

const mocks = vi.hoisted(() => ({
  sql: vi.fn<SqlClient>(),
  database: vi.fn(),
  schema: vi.fn(),
  session: vi.fn<() => { id: string } | null>(),
  rateLimit: vi.fn(),
  cloud: vi.fn(),
  body: vi.fn(),
  routerParam: vi.fn(),
  header: vi.fn(),
  taskBoardIds: vi.fn<(taskId: string) => string[]>(),
  user: { incrementCompletedTasks: vi.fn(), addLeaguePoints: vi.fn() },
}))
vi.mock('../../server/utils/database', () => ({ getDatabase: mocks.database }))
vi.mock('../../server/utils/ensureSchema', () => ({ ensureAllSchemas: mocks.schema }))
vi.mock('../../server/utils/oauth', () => ({ readOAuthSession: mocks.session }))
vi.mock('../../server/utils/rateLimit', () => ({ enforceRateLimit: mocks.rateLimit }))
vi.mock('../../server/utils/runtimeMode', () => ({ requireCloudRuntime: mocks.cloud }))
vi.mock('h3', async (importOriginal) => ({
  ...await importOriginal<typeof import('h3')>(),
  readBody: mocks.body, getRouterParam: mocks.routerParam, setResponseHeader: mocks.header,
}))
vi.mock('../../stores/branches.store', () => ({ useBranchesStore: () => ({
  boards: [{ id: 'board-a', shared: true, role: 'editor' }],
  getActiveBoardTaskIds: () => [], getTaskBoardIds: mocks.taskBoardIds,
  refreshMilestonesByTaskId: vi.fn(),
}) }))
vi.mock('../../stores/user.store', () => ({ useUserStore: () => mocks.user }))
vi.mock('../../stores/rewards.store', () => ({ useRewardsStore: () => ({ confirmPurchase: vi.fn() }) }))
vi.mock('../../stores/tags.store', () => ({ useTagsStore: () => ({ getTagsByIds: () => [] }) }))

const USER = 'user-a'
const ID = '11111111-1111-4111-8111-111111111111'
const JOINED = '2026-11-01 12:00:00.123456+00'
const DAY = '2026-11-15'
const AT = '2026-11-15T08:00:00.000Z'
const PERSONAL: ReminderSource = { scope: 'personal', taskId: 'task-a' }
const SHARED: ReminderSource = { scope: 'shared', boardId: 'board-a', taskId: 'task-a' }
const task = (patch: Record<string, unknown> = {}) => ({
  id: 'task-a', title: 'Read', type: 'TASK_DAY', done: false, targetDate: DAY,
  targetTime: '12:00', scheduleTimezone: 'UTC', ...patch,
})
const workspace = (patch: Record<string, unknown> = {}, log: unknown[] = []) => ({
  tasks: { tasks: [task(patch)], completionLog: log }, settings: { notificationsEnabled: false },
})
const board = (patch: Record<string, unknown> = {}) => ({
  tasks: [task(patch)], branches: [{ taskIds: ['task-a'], milestones: [] }],
})
const fingerprint = (patch: Record<string, unknown> = {}, scope: ReminderSource['scope'] = 'personal') =>
  reminderScheduleFingerprint(deriveReminderSchedule(task(patch), scope)!)
const subscriptionRow = (patch: Record<string, unknown> = {}) => ({
  id: ID, user_id: USER, scope: 'personal', board_id: '', task_id: 'task-a', enabled: true, revision: '1',
  schedule_fingerprint: fingerprint(), schedule_revision: '1', membership_joined_at: null,
  created_at: AT, updated_at: AT, ...patch,
})
const sqlText = (index = 0) => mocks.sql.mock.calls[index][0].join('?').replace(/\s+/g, ' ').trim()
const event = {} as H3Event

beforeEach(() => {
  vi.resetAllMocks()
  mocks.database.mockReturnValue(mocks.sql)
  mocks.schema.mockResolvedValue({ ok: true, reason: 'ready' })
  mocks.session.mockReturnValue({ id: USER })
  mocks.sql.mockResolvedValue([])
  mocks.routerParam.mockReturnValue(ID)
  mocks.taskBoardIds.mockReturnValue([])
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(AT))
  setActivePinia(createPinia())
})
afterEach(() => vi.useRealTimers())

describe('schedule validation and calendar contracts', () => {
  it.each(['2026-02-29', '2026-04-31', '2026-1-01', '0000-01-01', '', '2026-01-01T00:00Z'])('rejects invalid date %s', (date) => {
    expect(isReminderDateKey(date)).toBe(false)
  })
  it('accepts leap years and canonical named timezones, not numeric offsets', () => {
    expect(isReminderDateKey('2028-02-29')).toBe(true)
    expect(normalizeReminderTimezone('Europe/Berlin')).toBe('Europe/Berlin')
    expect(normalizeReminderTimezone('+03:00')).toBeNull()
    expect(normalizeReminderTimezone('Mars/Olympus')).toBeNull()
  })
  it.each([
    { targetDate: undefined }, { targetDate: '2026-02-30' }, { targetTime: undefined },
    { targetTime: '24:00' }, { targetTime: '9:00' }, { scheduleTimezone: undefined },
    { scheduleTimezone: 'Invalid/Zone' },
  ])('requires a complete authoritative task schedule: %j', (patch) => {
    expect(deriveReminderSchedule(task(patch), 'personal')).toBeNull()
  })
  it('derives daily personal habits but never shared habits', () => {
    const habit = task({ type: 'HABIT', targetDate: undefined })
    expect(deriveReminderSchedule(habit, 'personal')).toEqual({ kind: 'daily', time: '12:00', timezone: 'UTC' })
    expect(deriveReminderSchedule(habit, 'shared')).toBeNull()
  })
  it('uses the closest valid wall time in spring, not the original minute shifted forward', () => {
    expect(new Date(resolveReminderWallTime('2026-03-08', '02:30', 'America/New_York')).toISOString())
      .toBe('2026-03-08T07:00:00.000Z')
  })
  it('selects only the first occurrence of an autumn fold', () => {
    expect(new Date(resolveReminderWallTime('2026-11-01', '01:30', 'America/New_York')).toISOString())
      .toBe('2026-11-01T05:30:00.000Z')
  })
  it('supports half-hour gaps and skipped calendar days', () => {
    expect(new Date(resolveReminderWallTime('2026-10-04', '02:15', 'Australia/Lord_Howe')).toISOString())
      .toBe('2026-10-03T15:30:00.000Z')
    const skipped = resolveReminderWallTime('2011-12-30', '12:00', 'Pacific/Apia')
    expect(new Date(skipped).toISOString()).toBe('2011-12-30T10:00:00.000Z')
    expect(reminderDateKeyAt(skipped, 'Pacific/Apia')).toBe('2011-12-31')
  })
  it('keeps an occurrence day when its before stage crosses midnight', () => {
    const schedule = deriveReminderSchedule(task({ targetTime: '00:05' }), 'personal')!
    const occurrence = getReminderOccurrence(schedule, DAY)!
    expect(new Date(occurrence.beforeAt).toISOString()).toBe('2026-11-14T23:50:00.000Z')
    expect(occurrence.occurrenceDate).toBe(DAY)
    expect(getReminderOccurrence(schedule, '2026-11-16')).toBeNull()
  })
  it('freezes explicit completion days and preserves legacy local interpretation', () => {
    const at = Date.parse('2026-11-15T00:30:00Z')
    const legacy = { taskId: 'task-a', at }
    expect(reminderCompletionDateKey(legacy)).toBe(getLocalDateKey(new Date(at)))
    expect(reminderCompletionDateKey(legacy, 'America/Los_Angeles')).toBe('2026-11-14')
    expect(reminderCompletionDateKey({ ...legacy, dateKey: DAY }, 'America/Los_Angeles')).toBe(DAY)
    expect(reminderCompletionDateKey({ ...legacy, at: NaN })).toBeNull()
  })
  it('does not reinterpret lastCompletedAt when its explicit event survives a timezone change', () => {
    const at = Date.parse('2026-11-15T00:30:00Z')
    const habit = { id: 'task-a', lastCompletedAt: at }
    const log = [{ taskId: habit.id, at, dateKey: DAY }]
    expect(isHabitCompletedForOccurrence(habit, log, DAY, 'America/Los_Angeles')).toBe(true)
    expect(isHabitCompletedForOccurrence(habit, log, '2026-11-14', 'America/Los_Angeles')).toBe(false)
    expect(isHabitCompletedForOccurrence(habit, [], '2026-11-14', 'America/Los_Angeles')).toBe(true)
  })
  it.each([
    { scope: 'personal', taskId: 'a', boardId: 'board-a' }, { scope: 'shared', taskId: 'a' },
    { scope: 'other', taskId: 'a' }, { scope: 'personal', taskId: 'a\u0000' },
    { scope: 'personal', taskId: 'a', userId: 'victim' },
  ])('rejects a forged or ambiguous source %j', (source) => {
    expect(() => parseReminderSource(source)).toThrow(TypeError)
  })
  it('does not coerce revision and enabled values or accept extra recipient fields', () => {
    expect(() => parseReminderSubscriptionUpdate({ source: PERSONAL, enabled: 'true', expectedRevision: 0 })).toThrow()
    expect(() => parseReminderSubscriptionUpdate({ source: PERSONAL, enabled: true, expectedRevision: -1 })).toThrow()
    expect(() => parseNotificationPreferencesUpdate({ enabled: false, expectedRevision: '1' })).toThrow()
    expect(() => parseNotificationPreferencesUpdate({ enabled: false, expectedRevision: 1, userId: 'victim' })).toThrow()
  })
})

describe('task store compatibility', () => {
  it('records selected habit calendar days without changing the existing backdate behavior', () => {
    const store = useTasksStore()
    const habit = store.addTask({ title: 'Read', type: 'HABIT', tagIds: [], scheduleTimezone: 'UTC' })!
    const today = new Date(2026, 10, 15, 12)
    const yesterday = new Date(2026, 10, 14, 12)
    store.completeTask(habit.id, today)
    store.completeTask(habit.id, yesterday)
    store.completeTask(habit.id, yesterday)
    expect(store.completionLog.map((entry) => entry.dateKey)).toEqual(['2026-11-15', '2026-11-14'])
    expect(habit.lastCompletedAt).toBe(today.getTime())
    expect(mocks.user.addLeaguePoints).toHaveBeenCalledTimes(2)
  })
  it('deduplicates legacy events by the old local date and explicit events by their saved date', () => {
    const store = useTasksStore()
    const habit = store.addTask({ title: 'Read', type: 'HABIT', tagIds: [] })!
    const selected = new Date(2026, 10, 14, 12)
    store.appendCompletionLog({ taskId: habit.id, at: selected.getTime(), type: 'HABIT', title: 'Read' })
    store.completeTask(habit.id, selected)
    expect(store.completionLog).toHaveLength(1)
    store.replaceCompletionLog([{ id: 'event-a', taskId: habit.id, at: selected.getTime(), dateKey: DAY, type: 'HABIT', title: 'Read' }])
    store.completeTask(habit.id, new Date(2026, 10, 15, 12))
    expect(store.completionLog).toHaveLength(1)
  })
  it('ignores invalid completion dates without awarding points or writing malformed calendar days', () => {
    const store = useTasksStore()
    const habit = store.addTask({ title: 'Read', type: 'HABIT', tagIds: [] })!
    store.completeTask(habit.id, new Date(NaN))
    expect(store.completionLog).toEqual([])
    expect(habit.lastCompletedAt).toBeUndefined()
    expect(mocks.user.addLeaguePoints).not.toHaveBeenCalled()
  })
  it('preserves the timezone through add, update, and shared snapshot normalization', () => {
    const store = useTasksStore()
    const item = store.addTask({ title: 'Read', type: 'TASK_DAY', tagIds: [], scheduleTimezone: 'UTC' })!
    store.updateTask(item.id, { scheduleTimezone: 'Europe/Berlin' })
    expect(store.tasks[0].scheduleTimezone).toBe('Europe/Berlin')
    store.upsertSharedTasks([{ ...item, scheduleTimezone: 'Asia/Tokyo', updatedAt: Date.now() + 1 }], 'board-a')
    expect(store.tasks[0].scheduleTimezone).toBe('Asia/Tokyo')
    // An imported orphan may not be changed before its editable board is linked.
    expect(store.canEditTask(item.id)).toBe(false)
    store.completeTask(item.id)
    expect(store.completionLog).toHaveLength(0)
    mocks.taskBoardIds.mockImplementation(id => id === item.id ? ['board-a'] : [])
    expect(store.canEditTask(item.id)).toBe(true)
    store.completeTask(item.id)
    expect(store.completionLog[0].dateKey).toBeUndefined()
  })
})

describe('authoritative sources and optimistic storage', () => {
  it('reads personal tasks only from the authenticated user workspace', async () => {
    mocks.sql.mockResolvedValueOnce([{ payload: workspace() }])
    expect((await readReminderSource(USER, PERSONAL)).available).toBe(true)
    expect(sqlText()).toContain('FROM cof_sync_state WHERE user_id = ?')
    expect(mocks.sql.mock.calls[0].slice(1)).toEqual([USER])
  })
  it('rejects shared personal copies, duplicate IDs, removed links, and shared habits', () => {
    expect(validateReminderSourceSnapshot(PERSONAL, workspace({ sharedBoardIds: ['board-a'] })))
      .toEqual({ available: false, reason: 'shared_source_required' })
    expect(validateReminderSourceSnapshot(PERSONAL, { tasks: { tasks: [task(), task()] } }))
      .toEqual({ available: false, reason: 'invalid_task' })
    expect(validateReminderSourceSnapshot(SHARED, { ...board(), branches: [] }, JOINED))
      .toEqual({ available: false, reason: 'unlinked' })
    expect(validateReminderSourceSnapshot(SHARED, {
      ...board(), branches: [{ taskIds: [], milestones: [{ taskIds: [], sourceTaskIds: ['task-a'] }] }],
    }, JOINED)).toEqual({ available: false, reason: 'unlinked' })
    expect(validateReminderSourceSnapshot(SHARED, board({ type: 'HABIT' }), JOINED))
      .toEqual({ available: false, reason: 'shared_habit' })
  })
  it.each(['viewer', 'copy'])('allows accepted %s self opt-in without mutating a shared deadline', async (role) => {
    mocks.sql.mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ payload: board(), membership_joined_at: JOINED, role }])
      .mockResolvedValueOnce([subscriptionRow({ scope: 'shared', board_id: 'board-a', membership_joined_at: JOINED })])
    expect(await putReminderSubscription(USER, { source: SHARED, enabled: true, expectedRevision: 0 }))
      .toEqual({ id: ID, source: SHARED, enabled: true, revision: 1 })
    expect(sqlText(1)).toContain("m.invite_status = 'accepted'")
    expect(sqlText(1)).not.toMatch(/role\s*=/)
    expect(sqlText(2)).toContain('FOR SHARE OF b, m')
    expect(sqlText(2)).toContain('b.payload = ?::jsonb')
    expect(sqlText(2)).toContain('m.joined_at = ?::timestamptz')
    expect(sqlText(2)).not.toMatch(/UPDATE cof_shared_boards/)
  })
  it('rejects nonmembers, pending invitations, and foreign personal IDs without creating bindings', async () => {
    mocks.sql.mockResolvedValue([])
    await expect(putReminderSubscription(USER, { source: SHARED, enabled: true, expectedRevision: 0 }))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.sql.mock.calls).toHaveLength(2)
    mocks.sql.mockClear()
    await expect(putReminderSubscription(USER, { source: PERSONAL, enabled: true, expectedRevision: 0 }))
      .rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.sql.mock.calls).toHaveLength(2)
  })
  it.each([{ targetTime: undefined }, { scheduleTimezone: undefined }, { done: true }, { archivedAt: 1 }])(
    'cannot enable incomplete or inactive schedules %j', async (patch) => {
      mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ payload: workspace(patch) }])
      await expect(putReminderSubscription(USER, { source: PERSONAL, enabled: true, expectedRevision: 0 }))
        .rejects.toMatchObject({ statusCode: 422 })
      expect(mocks.sql.mock.calls).toHaveLength(2)
    },
  )
  it('reports a stale revision before schedule validation', async () => {
    mocks.sql.mockResolvedValueOnce([{ revision: '2' }])
    await expect(putReminderSubscription(USER, { source: PERSONAL, enabled: true, expectedRevision: 1 }))
      .rejects.toMatchObject({ statusCode: 409 })
    expect(mocks.sql).toHaveBeenCalledTimes(1)
  })
  it('checks the revision again atomically when another writer wins after the read', async () => {
    mocks.sql.mockResolvedValueOnce([{ revision: '1' }])
      .mockResolvedValueOnce([{ payload: workspace() }]).mockResolvedValueOnce([])
    await expect(putReminderSubscription(USER, { source: PERSONAL, enabled: true, expectedRevision: 1 }))
      .rejects.toMatchObject({ statusCode: 409 })
    expect(sqlText(2)).toContain('WHERE cof_reminder_subscriptions.revision = ?')
    expect(sqlText(2)).toContain('ON CONFLICT (user_id, scope, board_id, task_id) DO UPDATE')
    expect(sqlText(2)).toContain('FOR SHARE')
  })
  it('disables only an owned row even after access or the schedule disappears', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ enabled: false, revision: '2' })])
    expect(await disableReminderSubscription(USER, ID)).toMatchObject({ enabled: false, revision: 2 })
    expect(sqlText()).toContain('WHERE user_id = ? AND id = ?')
    expect(mocks.sql.mock.calls[0].slice(1)).toEqual([USER, ID])
    await expect(disableReminderSubscription('other-user', ID)).rejects.toMatchObject({ statusCode: 404 })
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ enabled: false, revision: '3' })])
    expect(await putReminderSubscription(USER, { source: PERSONAL, enabled: false, expectedRevision: 2 }))
      .toMatchObject({ enabled: false, revision: 3 })
    expect(sqlText(2)).not.toContain('cof_sync_state')
  })
  it('limits subscription reads to the owner and exposes only the public fields', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow()])
    expect(await listReminderSubscriptions(USER)).toEqual([{ id: ID, source: PERSONAL, enabled: true, revision: 1 }])
    expect(sqlText()).toContain('WHERE user_id = ?')
    expect(await getReminderSubscription('other-user', ID)).toBeNull()
    expect(sqlText(1)).toContain('WHERE user_id = ? AND id = ?')
  })
  it('never restores an old opt-in when membership is recreated', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ scope: 'shared', board_id: 'board-a', membership_joined_at: JOINED })])
      .mockResolvedValueOnce([{ enabled: true, revision: '1' }])
      .mockResolvedValueOnce([{ payload: board(), membership_joined_at: '2026-11-14 12:00:00+00' }])
    expect(await readReminderDeliveryState(USER, ID, DAY)).toEqual({ eligible: false, reason: 'membership_changed' })
  })
  it('blocks a changed schedule until reconciliation updates its fingerprint', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow()]).mockResolvedValueOnce([{ enabled: true, revision: '1' }])
      .mockResolvedValueOnce([{ payload: workspace({ targetTime: '13:00' }) }])
    expect(await readReminderDeliveryState(USER, ID, DAY)).toEqual({ eligible: false, reason: 'schedule_changed' })
  })
  it('checks habit completion for the event day, including an explicit backdate', async () => {
    const patch = { type: 'HABIT', lastCompletedAt: Date.parse(AT) }
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ schedule_fingerprint: fingerprint(patch) })])
      .mockResolvedValueOnce([{ enabled: true, revision: '1' }])
      .mockResolvedValueOnce([{ payload: workspace(patch, [{ taskId: 'task-a', at: Date.parse(AT), dateKey: DAY }]) }])
    expect(await readReminderDeliveryState(USER, ID, DAY)).toEqual({ eligible: false, reason: 'completed' })
  })
})

describe('versioned master preferences', () => {
  it('initializes once from a strict saved boolean, otherwise defaulting to true', async () => {
    mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ enabled: false, revision: '1' }])
    expect(await getNotificationPreferences(USER)).toEqual({ enabled: false, revision: 1 })
    expect(sqlText(1)).toContain("jsonb_typeof(payload #> '{settings,notificationsEnabled}') = 'boolean'")
    expect(sqlText(1)).toContain('ELSE TRUE END')
    expect(sqlText(1)).toContain('ON CONFLICT (user_id) DO NOTHING')
  })
  it('does not let stale sync settings override an established opt-out', async () => {
    mocks.sql.mockResolvedValueOnce([{ enabled: false, revision: '5' }])
    expect(await getNotificationPreferences(USER)).toEqual({ enabled: false, revision: 5 })
    expect(mocks.sql).toHaveBeenCalledTimes(1)
    expect(sqlText()).not.toContain('cof_sync_state')
  })
  it('returns a concurrent initialization winner without overwriting it', async () => {
    mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ enabled: false, revision: '2' }])
    expect(await getNotificationPreferences(USER)).toEqual({ enabled: false, revision: 2 })
  })
  it('performs an atomic owner-scoped revision update and rejects stale writes', async () => {
    mocks.sql.mockResolvedValueOnce([{ enabled: false, revision: '3' }])
    expect(await putNotificationPreferences(USER, { enabled: false, expectedRevision: 2 }))
      .toEqual({ enabled: false, revision: 3 })
    expect(sqlText()).toContain('WHERE user_id = ? AND revision = ?')
    await expect(putNotificationPreferences(USER, { enabled: true, expectedRevision: 2 }))
      .rejects.toMatchObject({ statusCode: 409 })
  })
  it('allows revision zero creation only when no preference exists', async () => {
    await expect(putNotificationPreferences(USER, { enabled: true, expectedRevision: 0 }))
      .rejects.toMatchObject({ statusCode: 409 })
    expect(sqlText()).toContain('ON CONFLICT (user_id) DO NOTHING')
  })
  it('blocks scheduling independently of browser push permission', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow()]).mockResolvedValueOnce([{ enabled: false, revision: '4' }])
    expect(await readReminderDeliveryState(USER, ID, DAY)).toEqual({ eligible: false, reason: 'preferences_disabled' })
    expect(mocks.sql).toHaveBeenCalledTimes(2)
  })
})

describe('durable event identity and schema contracts', () => {
  it('uses board plus task, user, occurrence date, and stage rather than text or revisions', () => {
    const id = reminderEventId(USER, SHARED, DAY, 'due')
    expect(reminderEventId(USER, { ...SHARED }, DAY, 'due')).toBe(id)
    expect(reminderEventId(USER, { scope: 'shared', boardId: 'board-b', taskId: 'task-a' }, DAY, 'due')).not.toBe(id)
    expect(reminderEventId(USER, PERSONAL, DAY, 'due')).not.toBe(id)
    expect(reminderEventId('other-user', SHARED, DAY, 'due')).not.toBe(id)
    expect(reminderEventId(USER, SHARED, DAY, 'before')).not.toBe(id)
    expect(reminderEventId(USER, SHARED, '2026-11-16', 'due')).not.toBe(id)
  })
  it('never recreates a delivered stage after its time changes', async () => {
    const changed = { targetTime: '14:00' }
    const id = reminderEventId(USER, PERSONAL, DAY, 'due')
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ schedule_fingerprint: fingerprint(changed), schedule_revision: '2' })])
      .mockResolvedValueOnce([{ enabled: true, revision: '1' }])
      .mockResolvedValueOnce([{ payload: workspace(changed) }]).mockResolvedValueOnce([])
      .mockResolvedValueOnce([{
        ...subscriptionRow(), id, subscription_id: ID, occurrence_date: DAY, stage: 'due', fire_at: AT,
        subscription_revision: '1', preference_revision: '1', status: 'delivered', attempts: 1,
        next_retry_at: null, lease_until: null, lease_token: null, delivered_at: AT,
      }])
    const stored = await createReminderEvent(USER, ID, DAY, 'due')
    expect(stored).toMatchObject({ id, status: 'delivered', scheduleRevision: 1, attempts: 1 })
    expect(sqlText(3)).toContain('ON CONFLICT (user_id, scope, board_id, task_id, occurrence_date, stage) DO NOTHING')
    expect(sqlText(3)).not.toContain('DO UPDATE')
    expect(sqlText(3)).toContain('s.enabled AND p.enabled')
    expect(sqlText(3)).toContain('p.revision = ?')
    expect(sqlText(3)).toContain('?::timestamptz > NOW()')
  })
  it('creates storage in the existing notification schema without altering free-text rules', () => {
    const schema = readFileSync(new URL('../../server/utils/ensureSchema.ts', import.meta.url), 'utf8')
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS cof_notification_preferences')
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS cof_reminder_subscriptions')
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS cof_reminder_events')
    expect(schema).toContain('UNIQUE (user_id, scope, board_id, task_id, occurrence_date, stage)')
    expect(schema).toContain('UNIQUE (user_id, scope, board_id, task_id)')
    expect(schema).toContain('membership_joined_at TIMESTAMPTZ')
    expect(schema).toContain("CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))")
    expect(schema).toContain('lease_token TEXT')
    expect(schema).toContain('next_retry_at TIMESTAMPTZ')
    expect(schema).not.toMatch(/UNIQUE \([^\n]*(occurrence_date[^\n]*revision|revision[^\n]*occurrence_date)/)
    const storage = readFileSync(new URL('../../server/utils/reminderSubscriptionsStorage.ts', import.meta.url), 'utf8')
    expect(storage).not.toMatch(/(?:INSERT INTO|UPDATE|DELETE FROM) cof_(?:notification_rules|reminders)\b/)
    expect(storage).not.toMatch(/console\.|\.query\(|sql\s*\(/)
  })
})

describe('API boundaries', () => {
  const routes = [listApi, putApi, deleteApi, preferencesGetApi, preferencesPutApi]
  it.each(routes.map((route, i) => [i, route] as const))('requires a session for route %s', async (_, route) => {
    mocks.session.mockReturnValue(null)
    await expect(route(event)).rejects.toMatchObject({ statusCode: 401 })
    expect(mocks.sql).not.toHaveBeenCalled()
  })
  it.each(routes.map((route, i) => [i, route] as const))('rate-limits route %s before storage work', async (_, route) => {
    mocks.rateLimit.mockImplementation(() => { throw createError({ statusCode: 429 }) })
    await expect(route(event)).rejects.toMatchObject({ statusCode: 429 })
    expect(mocks.sql).not.toHaveBeenCalled()
  })
  it('returns the specified GET envelope and disables only the session owner subscription', async () => {
    mocks.sql.mockResolvedValueOnce([subscriptionRow()])
    expect(await listApi(event)).toEqual({ subscriptions: [{ id: ID, source: PERSONAL, enabled: true, revision: 1 }] })
    mocks.sql.mockResolvedValueOnce([subscriptionRow({ enabled: false, revision: '2' })])
    expect(await deleteApi(event)).toEqual({ id: ID, source: PERSONAL, enabled: false, revision: 2 })
    expect(mocks.sql.mock.calls[1].slice(1)).toEqual([USER, ID])
    expect(mocks.header).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
  })
  it.each(['userId', 'recipient', 'due_at', 'priority', 'recipients'])('rejects forged client field %s', async (field) => {
    mocks.body.mockResolvedValue({ source: PERSONAL, enabled: true, expectedRevision: 0, [field]: 'forged' })
    await expect(putApi(event)).rejects.toMatchObject({ statusCode: 400 })
    expect(mocks.sql).not.toHaveBeenCalled()
  })
  it('rejects a forged personal board ID and an invalid DELETE ID', async () => {
    mocks.body.mockResolvedValue({ source: { ...PERSONAL, boardId: 'board-a' }, enabled: true, expectedRevision: 0 })
    await expect(putApi(event)).rejects.toMatchObject({ statusCode: 400 })
    mocks.routerParam.mockReturnValue('../victim')
    await expect(deleteApi(event)).rejects.toMatchObject({ statusCode: 400 })
    expect(mocks.sql).not.toHaveBeenCalled()
  })
  it('does not trust syntactically valid foreign task IDs', async () => {
    mocks.body.mockResolvedValue({ source: PERSONAL, enabled: true, expectedRevision: 0 })
    await expect(putApi(event)).rejects.toMatchObject({ statusCode: 404 })
    expect(mocks.sql.mock.calls[1].slice(1)).toEqual([USER])
  })
  it('returns the exact PUT contract using the schedule stored for the session owner', async () => {
    mocks.body.mockResolvedValue({ source: PERSONAL, enabled: true, expectedRevision: 0 })
    mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ payload: workspace() }])
      .mockResolvedValueOnce([subscriptionRow()])
    expect(await putApi(event)).toEqual({ id: ID, source: PERSONAL, enabled: true, revision: 1 })
    expect(mocks.sql.mock.calls[1].slice(1)).toEqual([USER])
    mocks.body.mockResolvedValue({ enabled: false, expectedRevision: 1 })
    mocks.sql.mockResolvedValueOnce([{ enabled: false, revision: '2' }])
    expect(await preferencesPutApi(event)).toEqual({ enabled: false, revision: 2 })
  })
  it('propagates missing schedules and revision conflicts without changing response contracts', async () => {
    mocks.body.mockResolvedValue({ source: PERSONAL, enabled: true, expectedRevision: 0 })
    mocks.sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ payload: workspace({ scheduleTimezone: undefined }) }])
    await expect(putApi(event)).rejects.toMatchObject({ statusCode: 422 })
    mocks.body.mockResolvedValue({ source: PERSONAL, enabled: false, expectedRevision: 5 })
    await expect(putApi(event)).rejects.toMatchObject({ statusCode: 409 })
  })
  it('returns versioned preferences and rejects stale or malformed preference writes', async () => {
    mocks.sql.mockResolvedValueOnce([{ enabled: false, revision: '3' }])
    expect(await preferencesGetApi(event)).toEqual({ enabled: false, revision: 3 })
    mocks.body.mockResolvedValue({ enabled: true, expectedRevision: 2 })
    await expect(preferencesPutApi(event)).rejects.toMatchObject({ statusCode: 409 })
    mocks.body.mockResolvedValue({ enabled: true, expectedRevision: 3, userId: 'victim' })
    await expect(preferencesPutApi(event)).rejects.toMatchObject({ statusCode: 400 })
  })
  it('fails closed when storage is unavailable', async () => {
    mocks.database.mockReturnValue(null)
    await expect(listApi(event)).rejects.toMatchObject({ statusCode: 503 })
  })
})
