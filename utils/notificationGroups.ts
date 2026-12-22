import type { InboxNotification } from '../types/notification.types'

type GroupKey = 'action' | 'today' | 'yesterday' | 'older'
type NoticeGroup = { key: GroupKey; label: string; items: InboxNotification[] }

function localDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
}

export function groupInboxNotifications(items: InboxNotification[], now = new Date()): NoticeGroup[] {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const groups: NoticeGroup[] = [
    { key: 'action', label: 'Требуют ответа', items: [] },
    { key: 'today', label: 'Сегодня', items: [] },
    { key: 'yesterday', label: 'Вчера', items: [] },
    { key: 'older', label: 'Ранее', items: [] },
  ]
  const sorted = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  for (const item of sorted) {
    const day = localDay(new Date(item.createdAt))
    const pending = item.actionKind === 'accept-friend' || item.actionKind === 'open-board'
    const key = pending ? 'action' : day === localDay(now) ? 'today'
      : day === localDay(yesterday) ? 'yesterday' : 'older'
    groups.find(group => group.key === key)!.items.push(item)
  }
  return groups.filter(group => group.items.length > 0)
}