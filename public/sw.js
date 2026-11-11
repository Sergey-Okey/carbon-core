const FEED_URL = '/'
const NOTIFY_TAG = 'cof-notifications'
const UNREAD_MAX = 999_999
const TAG_SHAPE = /^cof-[a-z0-9-]{1,40}$/
const TITLE_MAX = 160
const BODY_MAX = 400
const TS_SKEW_MAX_MS = 86_400_000
const VIBRATE_PATTERN = [80, 50, 80]

function readSignal(raw) {
  const now = Date.now()
  const fallback = { type: 'notifications', unread: 1, title: '', body: '', tag: NOTIFY_TAG, ts: now }
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.type === 'notifications') {
      const unread = Math.trunc(Number(parsed.unread))
      if (Number.isFinite(unread) && unread > 0) {
        const tag = typeof parsed.tag === 'string' && TAG_SHAPE.test(parsed.tag) ? parsed.tag : NOTIFY_TAG
        const ts = Math.trunc(Number(parsed.ts))
        return {
          type: 'notifications',
          unread: Math.min(unread, UNREAD_MAX),
          title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, TITLE_MAX) : '',
          body: typeof parsed.body === 'string' ? parsed.body.trim().slice(0, BODY_MAX) : '',
          tag,
          ts: Number.isFinite(ts) && ts > 0 && Math.abs(now - ts) <= TS_SKEW_MAX_MS ? ts : now,
        }
      }
    }
  } catch {}
  return fallback
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const signal = readSignal(event.data ? event.data.text() : '')
    await self.registration.showNotification(signal.title || 'COF Board', {
      body: signal.body || `Новых уведомлений: ${signal.unread}`,
      tag: signal.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      vibrate: VIBRATE_PATTERN,
      timestamp: signal.ts,
      renotify: false,
      data: { url: FEED_URL },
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
  event.waitUntil((async () => {
    const target = (event.notification.data && event.notification.data.url) || FEED_URL
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clientList) {
      if ('focus' in client) {
        await client.focus()
        return
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(target)
    }
  })())
})
