const FEED_URL = '/'
const NOTIFY_TAG = 'cof-notifications'
const UNREAD_MAX = 999_999

function readSignal(raw) {
  const fallback = { type: 'notifications', unread: 1, title: '', body: '' }
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.type === 'notifications') {
      const unread = Math.trunc(Number(parsed.unread))
      if (Number.isFinite(unread) && unread > 0) {
        return {
          type: 'notifications',
          unread: Math.min(unread, UNREAD_MAX),
          title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 160) : '',
          body: typeof parsed.body === 'string' ? parsed.body.trim().slice(0, 400) : '',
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
      tag: NOTIFY_TAG,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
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
