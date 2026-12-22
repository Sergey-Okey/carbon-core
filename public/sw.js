const FEED_URL = '/app?notifications=1'
const NOTIFY_TAG = 'cof-notifications'
const UNREAD_MAX = 999_999
const TAG_SHAPE = /^cof-[a-z0-9-]{1,40}$/
const TITLE_MAX = 160
const BODY_MAX = 400
const TS_SKEW_MAX_MS = 86_400_000
const VIBRATE_PATTERN = [80, 50, 80]
const ACTION_KIND_PATTERN = /^[a-z0-9-]{1,32}$/
const ACTION_TITLES = {
  'accept-friend': 'Принять',
  'open-board': 'Открыть',
  'move-task-tomorrow': 'Перенести на завтра',
}
const TIMI_TITLES = {
  'cof-timi-guide-check-in': 'Тими · Поддержка',
}

function readSignal(raw) {
  const now = Date.now()
  const fallback = { type: 'notifications', unread: 1, title: '', body: '', tag: NOTIFY_TAG, ts: now, action: null }
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.type === 'notifications') {
      const unread = Math.trunc(Number(parsed.unread))
      if (Number.isFinite(unread) && unread > 0) {
        const tag = typeof parsed.tag === 'string' && TAG_SHAPE.test(parsed.tag) ? parsed.tag : NOTIFY_TAG
        const ts = Math.trunc(Number(parsed.ts))
        let action = null
        if (parsed.action && typeof parsed.action === 'object') {
          const kind = typeof parsed.action.kind === 'string' ? parsed.action.kind.trim().toLowerCase() : ''
          const id = typeof parsed.action.id === 'string' ? parsed.action.id.trim() : ''
          if (ACTION_KIND_PATTERN.test(kind) && id && id.length <= 64) {
            action = { kind, id }
          }
        }
        return {
          type: 'notifications',
          unread: Math.min(unread, UNREAD_MAX),
          title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, TITLE_MAX) : '',
          body: typeof parsed.body === 'string' ? parsed.body.trim().slice(0, BODY_MAX) : '',
          tag,
          ts: Number.isFinite(ts) && ts > 0 && Math.abs(now - ts) <= TS_SKEW_MAX_MS ? ts : now,
          action,
        }
      }
    }
  } catch {}
  return fallback
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const signal = readSignal(event.data ? event.data.text() : '')
    const timi = TIMI_TITLES[signal.tag]
    if (timi && !signal.title.startsWith('Тими · ')) signal.title = timi
    const assets = timi
      ? { icon: '/timi-192.png', badge: '/timi-badge.png' }
      : { icon: '/icon-192.png', badge: '/icon-192.png' }
    await self.registration.showNotification(signal.title || 'COF Board', {
      body: signal.body || `Новых уведомлений: ${signal.unread}`,
      tag: signal.tag,
      ...assets,
      vibrate: VIBRATE_PATTERN,
      timestamp: signal.ts,
      renotify: false,
      ...(signal.action
        ? {
            actions: [
              {
                action: signal.action.kind,
                title: ACTION_TITLES[signal.action.kind] || 'Открыть',
              },
            ],
          }
        : {}),
      data: { url: FEED_URL, pushAction: signal.action },
    })
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      client.postMessage({
        type: 'cof:notification',
        unread: signal.unread,
        title: signal.title,
        body: signal.body,
      })
    }
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const pushAction =
    event.action && data.pushAction && data.pushAction.kind === event.action ? data.pushAction : null
  event.waitUntil((async () => {
    const target = pushAction
      ? `/app?push-action=${encodeURIComponent(pushAction.kind)}&push-id=${encodeURIComponent(pushAction.id)}`
      : (data.url || FEED_URL)
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clientList) {
      const pathname = new URL(client.url).pathname
      if ('focus' in client && (pathname === '/app' || pathname === '/profile')) {
        if (pushAction) {
          client.postMessage({
            type: 'cof:push-action',
            action: pushAction.kind,
            id: pushAction.id,
          })
        } else {
          client.postMessage({ type: 'cof:open-notifications' })
        }
        await client.focus()
        return
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(target)
    }
  })())
})
