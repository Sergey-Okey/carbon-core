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
  const nuxtApp = useNuxtApp()
  const supported = typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window

  // Действие из пуша (кнопка в шторке или deep link): выполняется в контексте
  // приложения, без данных задачи в пейлоаде — только kind/id действия.
  async function runPushAction(action: string, id: string) {
    await nuxtApp.runWithContext(async () => {
      const uiStore = useUIStore()
      if (action === 'open-board') {
        const sharedSync = useSharedBoardSync()
        const ok = await sharedSync.openSharedBoard(id)
        if (!ok) return
        uiStore.setActiveNav('board')
        await navigateTo('/app')
        return
      }
      if (action === 'accept-friend') {
        const friendsApi = useFriends()
        await friendsApi.accept(id)
        await navigateTo('/app')
      }
    })
  }

  function consumePushAction() {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const action = params.get('push-action')
    const id = params.get('push-id')
    if (!action || !id) return
    params.delete('push-action')
    params.delete('push-id')
    const rest = params.toString()
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`,
    )
    void runPushAction(action, id)
  }

  if (typeof window !== 'undefined') {
    // Query разбираем после монтирования: сторы и роутер уже активны.
    nuxtApp.hook('app:mounted', () => {
      consumePushAction()
    })
    navigator.serviceWorker?.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown; action?: unknown; id?: unknown } | null
      if (!data || data.type !== 'cof:push-action') return
      const action = typeof data.action === 'string' ? data.action : ''
      const id = typeof data.id === 'string' ? data.id : ''
      if (!action || !id) return
      void runPushAction(action, id)
    })
  }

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
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return () => {}
    navigator.serviceWorker.addEventListener('message', listener)
    return () => {
      if (trailingTimer) clearTimeout(trailingTimer)
      trailingTimer = null
      pendingSignal = null
      navigator.serviceWorker.removeEventListener('message', listener)
    }
  }

  return {
    provide: {
      pushChannel: { supported, enable, disable, onSignal },
      pushActionRunner: runPushAction,
    },
  }
})
