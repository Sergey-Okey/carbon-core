import test from 'node:test'
import assert from 'node:assert/strict'
import { groupInboxNotifications } from '../utils/notificationGroups.ts'

const now = new Date(2026, 11, 22, 14)
const notice = (id, when, fields = {}) => ({ id, message: id, createdAt: when.toISOString(), read: false, important: true, type: 'info', category: 'system', ...fields })

test('notification groups preserve original records and prioritize pending actions', () => {
  const items = [
    notice('old', new Date(2026, 11, 19, 9), { read: true }),
    notice('pending', new Date(2026, 11, 18, 8), { actionKind: 'accept-friend' }),
    notice('today older', new Date(2026, 11, 22, 8)),
    notice('yesterday', new Date(2026, 11, 21, 21)),
    notice('today newer', new Date(2026, 11, 22, 12)),
  ]
  const groups = groupInboxNotifications(items, now)
  assert.deepEqual(groups.map(group => [group.key, group.items.map(item => item.id)]), [
    ['action', ['pending']], ['today', ['today newer', 'today older']], ['yesterday', ['yesterday']], ['older', ['old']],
  ])
  assert.equal(items.length, 5)
  assert.equal(items[0].read, true)
  assert.equal(items[1].read, false)
  assert.deepEqual(groupInboxNotifications([], now), [])
})
