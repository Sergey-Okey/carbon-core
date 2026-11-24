export interface PushChannelResult {
  ok: boolean
  reason?: 'unsupported' | 'unavailable' | 'denied' | 'error'
}

export interface PushNotificationSignal {
  type: 'cof:notification'
  unread: number
  title?: string
  body?: string
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < rawData.length; index += 1) {
    bytes[index] = rawData.charCodeAt(index)
  }
  return bytes
}

export default defineNuxtPlugin(() => {
  const supported = typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window

  async function enable(): Promise<PushChannelResult> {
    if (!supported || import.meta.dev) return { ok: false, reason: 'unsupported' }
    try {
      const config = await $fetch<{ publicKey?: string }>('/api/push/vapid')
      if (!config?.publicKey) return { ok: false, reason: 'unavailable' }

      const registration = await navigator.serviceWorker.register('/sw.js')
      const subscriptionJson = (await registration.pushManager.getSubscription())?.toJSON()
        ?? (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        })).toJSON()

      if (!subscriptionJson.endpoint || !subscriptionJson.keys) {
        return { ok: false, reason: 'error' }
      }
      await $fetch('/api/push/subscribe', {
        method: 'POST',
        body: {
          endpoint: subscriptionJson.endpoint,
          keys: {
            p256dh: subscriptionJson.keys.p256dh,
            auth: subscriptionJson.keys.auth,
          },
        },
      })
      return { ok: true }
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode
      if (status === 503) return { ok: false, reason: 'unavailable' }
      return { ok: false, reason: 'denied' }
    }
  }

  async function disable(): Promise<PushChannelResult> {
    if (!supported || import.meta.dev) return { ok: true }
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = registration ? await registration.pushManager.getSubscription() : null
      if (subscription) {
        const endpoint = subscription.endpoint
        await subscription.unsubscribe()
        await $fetch('/api/push/unsubscribe', {
          method: 'POST',
          body: { endpoint },
        }).catch(() => undefined)
      }
      return { ok: true }
    } catch {
      return { ok: false, reason: 'error' }
    }
  }

  const SIGNAL_THROTTLE_MS = 1_000

  function onSignal(callback: (signal: PushNotificationSignal) => void): () => void {
    let lastDispatchAt = 0
    let trailingTimer: ReturnType<typeof setTimeout> | null = null
    let pendingSignal: PushNotificationSignal | null = null

    function dispatch(signal: PushNotificationSignal) {
      lastDispatchAt = Date.now()
      try {
        callback(signal)
      } catch {
        // A broken subscriber must not stop other push listeners from receiving signals.
      }
    }

    const listener = (event: MessageEvent) => {
      const data = event.data as { type?: unknown, unread?: unknown, title?: unknown, body?: unknown } | null
      if (!data || data.type !== 'cof:notification') return
      const unread = Math.trunc(Number(data.unread))
      if (!Number.isFinite(unread) || unread < 0) return
      const readText = (value: unknown, max: number) =>
        typeof value === 'string' ? value.trim().slice(0, max) : ''
      const signal: PushNotificationSignal = {
        type: 'cof:notification',
        unread,
        title: readText(data.title, 160),
        body: readText(data.body, 400),
      }

      const now = Date.now()
      if (now - lastDispatchAt >= SIGNAL_THROTTLE_MS) {
        if (trailingTimer) {
          clearTimeout(trailingTimer)
          trailingTimer = null
        }
        pendingSignal = null
        dispatch(signal)
        return
      }
      pendingSignal = signal
      if (!trailingTimer) {
        trailingTimer = setTimeout(() => {
          trailingTimer = null
          if (pendingSignal) {
            const held = pendingSignal
            pendingSignal = null
            dispatch(held)
          }
        }, SIGNAL_THROTTLE_MS - (now - lastDispatchAt))
      }
    }
    if (typeof window === 'undefined') return () => {}
    window.addEventListener('message', listener)
    return () => {
      if (trailingTimer) clearTimeout(trailingTimer)
      trailingTimer = null
      pendingSignal = null
      window.removeEventListener('message', listener)
    }
  }

  return {
    provide: {
      pushChannel: { supported, enable, disable, onSignal },
    },
  }
})
