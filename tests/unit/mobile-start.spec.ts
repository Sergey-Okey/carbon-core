import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import persistedstate from 'pinia-plugin-persistedstate'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import AppLaunchScreen from '~/components/base/AppLaunchScreen.vue'
import TimiHub from '~/components/ai/TimiHub.vue'
import { useTimi } from '~/composables/useTimi'
import { useMobileLayout } from '~/composables/useMobileLayout'
import { useAuthStore } from '~/stores/auth.store'
import { persistentUIState, TRANSIENT_UI_KEYS, useUIStore } from '~/stores/ui.store'
import {
  buildBackupPayload,
  buildCloudWorkspaceSnapshot,
  buildWorkspaceSnapshot,
  hydrateStoresFromBackupData,
  hydrateStoresFromWorkspace,
  restoreBackupPayload,
  workspaceFromBackupPayload,
} from '~/utils/backup'
import type { BackupPayload } from '~/utils/backup'
import { accessAwareStorage } from '~/utils/accessStorage'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
enableAutoUnmount(afterEach)

const originalWidth = window.innerWidth
const legacyUI = {
  activeNav: 'tasks',
  mobileMenuHidden: true,
  showAiAgent: true,
  pendingNavTarget: { kind: 'task', id: 'stale-target' },
  sidebarHovered: true,
  sidebarCollapsed: false,
  analyticsRangeDays: 30,
}

function setWidth(width: number) {
  window.innerWidth = width
  window.dispatchEvent(new Event('resize'))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  const pinia = createPinia().use(persistedstate)
  createApp({}).use(pinia)
  setActivePinia(pinia)
  setWidth(390)
  document.documentElement.classList.remove('launch-ready')
  delete document.documentElement.dataset.launchComplete
  vi.mocked($fetch).mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  setWidth(originalWidth)
})

describe('cold mobile navigation', () => {
  it.each([320, 390, 767])('opens Timi with the menu at %i px after restoration', (width) => {
    setWidth(width)
    const ui = useUIStore()
    ui.$patch({ activeNav: 'tasks', mobileMenuHidden: true })
    ui.restoreState(legacyUI)
    ui.resolveInitialNavigation('/app', '/app', true)
    expect(ui.activeNav).toBe('board')
    expect(ui.mobileMenuHidden).toBe(false)
  })

  it.each([768, 1440])('preserves desktop navigation at %i px', (width) => {
    setWidth(width)
    const ui = useUIStore()
    ui.restoreState(legacyUI)
    ui.resolveInitialNavigation('/app', '/app', false)
    expect(ui.activeNav).toBe('tasks')
  })

  it.each(['/app?task=task-1', '/app?board=board-1', '/app#task-1', '/auth', '/', '/onboarding', '/support'])(
    'preserves a direct entry through %s', (path) => {
      const ui = useUIStore()
      ui.$patch({ activeNav: 'tasks' })
      ui.resolveInitialNavigation(path, path, true)
      expect(ui.activeNav).toBe('tasks')
    },
  )

  it('does not convert an auth redirect or an in-session return into a cold root entry', () => {
    const ui = useUIStore()
    ui.$patch({ activeNav: 'tasks' })
    ui.resolveInitialNavigation('/auth', '/app', true)
    ui.resolveInitialNavigation('/app', '/app', true)
    expect(ui.activeNav).toBe('tasks')
  })

  it('resolves only once and preserves later navigation and menu choices', () => {
    const ui = useUIStore()
    ui.resolveInitialNavigation('/app', '/app', true)
    ui.setActiveNav('tasks')
    ui.setMobileMenuHidden(true)
    ui.resolveInitialNavigation('/app', '/app', true)
    ui.restoreState({ ...legacyUI, activeNav: 'board', mobileMenuHidden: false })
    expect(ui.activeNav).toBe('tasks')
    expect(ui.mobileMenuHidden).toBe(true)
  })

  it('preserves navigation requested while initialization is pending', () => {
    const ui = useUIStore()
    ui.navigateToTarget({ kind: 'task', id: 'requested-task' })
    ui.restoreState(legacyUI)
    ui.resolveInitialNavigation('/app', '/app', true)
    expect(ui.activeNav).toBe('tasks')
    expect(ui.pendingNavTarget).toEqual({ kind: 'task', id: 'requested-task' })
  })
})

describe('transient UI persistence boundaries', () => {
  function expectPersistentOnly(state: unknown) {
    expect(state).toMatchObject({ sidebarCollapsed: false, analyticsRangeDays: 30 })
    for (const key of TRANSIENT_UI_KEYS) expect(state).not.toHaveProperty(key)
  }

  it('filters without mutating the supplied legacy snapshot', () => {
    expectPersistentOnly(persistentUIState(legacyUI))
    expect(legacyUI.mobileMenuHidden).toBe(true)
  })

  it('does not hydrate transient fields from legacy local storage', () => {
    accessAwareStorage.setItem('carbon-ui', JSON.stringify(legacyUI))
    const ui = useUIStore()
    expect(ui.mobileMenuHidden).toBe(false)
    expect(ui.showAiAgent).toBe(false)
    expect(ui.pendingNavTarget).toBeNull()
    expect(ui.sidebarHovered).toBe(false)
    expect(ui.analyticsRangeDays).toBe(30)
    ui.$persist()
    expectPersistentOnly(JSON.parse(accessAwareStorage.getItem('carbon-ui')!))
  })

  it('filters workspace, cloud, and raw backup exports', () => {
    const ui = useUIStore()
    ui.$patch(legacyUI as Partial<typeof ui.$state>)
    accessAwareStorage.setItem('carbon-ui', JSON.stringify(legacyUI))
    expectPersistentOnly(buildWorkspaceSnapshot().ui)
    expectPersistentOnly(buildCloudWorkspaceSnapshot().ui)
    const backup = buildBackupPayload()
    expectPersistentOnly(backup.workspace?.ui)
    expectPersistentOnly(backup.data['carbon-ui'])
  })

  it.each(['workspace', 'legacy'] as const)('filters %s restores and preserves current session state', (format) => {
    const ui = useUIStore()
    ui.setActiveNav('friends')
    ui.setMobileMenuHidden(false)
    if (format === 'workspace') hydrateStoresFromWorkspace({ ui: legacyUI })
    else hydrateStoresFromBackupData({ 'carbon-ui': legacyUI })
    expect(ui.activeNav).toBe('friends')
    expect(ui.mobileMenuHidden).toBe(false)
    expect(ui.showAiAgent).toBe(false)
    expect(ui.pendingNavTarget).toBeNull()
    expect(ui.analyticsRangeDays).toBe(30)
  })

  it.each([false, true])('sanitizes imported storage and extracted workspace (workspace=%s)', (withWorkspace) => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { 'carbon-ui': legacyUI },
      ...(withWorkspace ? { workspace: { ui: legacyUI } } : {}),
    }
    expectPersistentOnly(workspaceFromBackupPayload(payload)?.ui)
    expect(restoreBackupPayload(payload)).toBe(true)
    expectPersistentOnly(JSON.parse(accessAwareStorage.getItem('carbon-ui')!))
    expect(useUIStore().mobileMenuHidden).toBe(false)
  })
})

describe('launch readiness and recovery', () => {
  const mountLaunch = (ready = false, instant = false) => mount(AppLaunchScreen, {
    props: { ready, instant },
    attachTo: document.body,
    global: { stubs: { DotSphereLoader: true } },
  })

  beforeEach(() => { vi.useFakeTimers() })

  it('does not reveal the app after the animation or its fallback while data is pending', async () => {
    const wrapper = mountLaunch()
    wrapper.getComponent({ name: 'DotSphereLoader' }).vm.$emit('ordered')
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.find('.launch-screen').exists()).toBe(true)
    expect(document.documentElement.dataset.launchComplete).toBeUndefined()
    await wrapper.setProps({ ready: true })
    expect(wrapper.find('.launch-screen').exists()).toBe(false)
    expect(document.documentElement.dataset.launchComplete).toBe('1')
  })

  it('also handles readiness before the animation, emitting completion only once', async () => {
    const done = vi.fn()
    window.addEventListener('cof:launch-complete', done)
    const wrapper = mountLaunch(true)
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.find('.launch-screen').exists()).toBe(false)
    await wrapper.setProps({ ready: true })
    expect(done).toHaveBeenCalledTimes(1)
    window.removeEventListener('cof:launch-complete', done)
  })

  it('restarts the launch screen when navigating from an instant route into the app', async () => {
    const wrapper = mountLaunch(true, true)
    expect(wrapper.find('.launch-screen').exists()).toBe(false)

    await wrapper.setProps({ instant: false })
    expect(wrapper.find('.launch-screen').exists()).toBe(true)
    expect(document.documentElement.dataset.launchComplete).toBeUndefined()

    wrapper.getComponent({ name: 'DotSphereLoader' }).vm.$emit('ordered')
    await nextTick()
    expect(wrapper.find('.launch-screen').exists()).toBe(false)
    expect(document.documentElement.dataset.launchComplete).toBe('1')
  })

  it('focuses an actionable retry after a load failure, without revealing stale content', async () => {
    const wrapper = mountLaunch()
    await wrapper.setProps({ error: true })
    await nextTick()
    const retry = wrapper.get('button')
    expect(document.activeElement).toBe(retry.element)
    await retry.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    expect(document.documentElement.dataset.launchComplete).toBeUndefined()
  })

  it('offers recovery instead of an endless launch for a stalled restore or chunk', async () => {
    const wrapper = mountLaunch()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(wrapper.get('button').text()).toBe('Повторить загрузку')
    expect(document.documentElement.dataset.launchComplete).toBeUndefined()
  })
})

describe('restored Timi history is not a new interaction', () => {
  let ownerSequence = 0

  beforeEach(async () => {
    useMobileLayout().updateWindowWidth()
    const user = {
      id: 'timi-owner-' + ++ownerSequence,
      email: 'timi@example.test',
      password: '',
      name: 'Timi Test',
      bio: '',
      avatar: '',
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.mocked($fetch).mockImplementation(async (request) => {
      if (String(request) === '/api/auth/session') {
        return { user, subscription: { active: true, expiresAt: '' } } as never
      }
      if (String(request) === '/api/ai/demo-quota') return { limit: 3, remaining: null, resetAt: 0 } as never
      if (String(request) === '/api/ai/chats') {
        return { persisted: true, chats: [{ id: 'saved-one' }, { id: 'saved-two' }] } as never
      }
      return { messages: [{ role: 'user', text: 'Saved message' }, { role: 'assistant', text: 'Saved reply' }] } as never
    })
    const auth = useAuthStore()
    expect(await auth.refreshSession()).toEqual({ success: true })
    expect(auth.cloudSessionStatus).toBe('verified')
  })

  const mountHub = () => mount(TimiHub, {
    global: { stubs: { TimiPanel: { template: '<div />', methods: { hasVisibleChoices: () => false } }, TimiMessage: true } },
  })

  it('keeps navigation visible and does not offer older chats', async () => {
    mountHub()
    await flushPromises()
    const timi = useTimi()
    expect(timi.messages.value).toHaveLength(2)
    expect(useUIStore().mobileMenuHidden).toBe(false)
    expect(timi.chats.value).toHaveLength(1)
    expect(timi.chats.value[0].serverId).toBe('saved-one')
    expect(timi.messages.value).toHaveLength(2)
    expect(useUIStore().mobileMenuHidden).toBe(false)
  })

  function deferReply() {
    let resolve!: (value: unknown) => void
    const response = new Promise((done) => { resolve = done })
    vi.mocked($fetch).mockImplementation(async (request) => {
      if (String(request) === '/api/ai/act') return await response as never
      return { reminders: [], friends: [] } as never
    })
    return () => resolve({
      chatId: 'saved-one', persisted: false, memory: [],
      reply: { message: 'New reply', question: null, options: [], actions: [] },
    })
  }

  it('leaves navigation available while typing and preserves a manual hide on reply', async () => {
    mountHub()
    await flushPromises()
    const complete = deferReply()
    const request = useTimi().send('New message')
    await flushPromises()
    expect(useTimi().status.value).toBe('typing')
    expect(useUIStore().mobileMenuHidden).toBe(false)
    useUIStore().setMobileMenuHidden(true)
    complete()
    await request
    await nextTick()
    expect(useUIStore().mobileMenuHidden).toBe(true)
  })

  it.each([['tasks', 390], ['board', 1440]] as const)(
    'does not hide the menu for %s at %i px', async (nav, width) => {
      mountHub()
      await flushPromises()
      setWidth(width)
      useUIStore().setActiveNav(nav)
      const complete = deferReply()
      const request = useTimi().send('New message')
      await flushPromises()
      expect(useTimi().status.value).toBe('typing')
      expect(useUIStore().mobileMenuHidden).toBe(false)
      complete()
      await request
    },
  )
})
