import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { $fetch } from '#build/fetch'
import {
  createTimiBoardActivity,
  TIMI_BOARD_ACTIVITY_HOLD,
  TIMI_BOARD_ACTIVITY_LIMIT,
  useTimiBoardActivity,
} from '~/composables/useTimiBoardActivity'
import { useTimi } from '~/composables/useTimi'
import { useBranchesStore } from '~/stores/branches.store'
import { useAuthStore } from '~/stores/auth.store'
import TimiBoardFog from '~/components/branch/TimiBoardFog.vue'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

afterEach(() => {
  useTimiBoardActivity().clear()
  vi.useRealTimers()
  vi.mocked($fetch).mockReset()
})

describe('Timi board effect lifecycle', () => {
  it('does not show a pending request, then holds and clears a confirmed change', () => {
    vi.useFakeTimers()
    const activity = createTimiBoardActivity()
    const lease = activity.begin()
    expect(activity.activeBoardId.value).toBeNull()
    lease.markApplied('board')
    expect(activity.activeBoardId.value).toBe('board')
    lease.finish()
    vi.advanceTimersByTime(TIMI_BOARD_ACTIVITY_HOLD - 1)
    expect(activity.activeBoardId.value).toBe('board')
    vi.advanceTimersByTime(1)
    expect(activity.activeBoardId.value).toBeNull()
  })

  it('clears on abort, ignores stale leases and hard-limits an unfinished animation', () => {
    vi.useFakeTimers()
    const activity = createTimiBoardActivity()
    const controller = new AbortController()
    const first = activity.begin(controller.signal)
    first.markApplied('first')
    controller.abort()
    expect(activity.activeBoardId.value).toBeNull()
    first.markApplied('stale')
    expect(activity.activeBoardId.value).toBeNull()
    const second = activity.begin()
    second.markApplied('second')
    first.finish()
    expect(activity.activeBoardId.value).toBe('second')
    vi.advanceTimersByTime(TIMI_BOARD_ACTIVITY_LIMIT)
    expect(activity.activeBoardId.value).toBeNull()
    second.markApplied('late')
    expect(activity.activeBoardId.value).toBeNull()
  })

  it('does not show any effect for a completed lease without a confirmed change', () => {
    vi.useFakeTimers()
    const activity = createTimiBoardActivity()
    activity.begin().finish()
    expect(activity.activeBoardId.value).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('renders only the small bounded decorative overlay when active', async () => {
    const wrapper = mount(TimiBoardFog, { props: { active: false } })
    expect(wrapper.find('.timi-board-fog').exists()).toBe(false)
    await wrapper.setProps({ active: true })
    expect(wrapper.get('.timi-board-fog').attributes('aria-hidden')).toBe('true')
    expect(wrapper.findAll('.timi-board-fog__mist')).toHaveLength(2)
    expect(wrapper.findAll('.timi-board-fog__point')).toHaveLength(28)
    expect(wrapper.findAll('button, a, input')).toHaveLength(0)
    await wrapper.setProps({ active: false })
    expect(wrapper.find('.timi-board-fog').exists()).toBe(false)
    wrapper.unmount()
  })
})

it('only starts from successful applied board changes, not text or a rejected action', async () => {
  setActivePinia(createPinia())
  Object.assign(useAuthStore(), { currentUser: { id: 'timi-fog-unit-user' }, isAuthenticated: true, authMode: 'local' })
  const board = useBranchesStore()
  board.ensureBoardsHydrated()
  const timi = useTimi()
  timi.clear()
  const response = (actions: Array<{ kind: string; payload: Record<string, unknown> }>) => ({
    chatId: 'timi-fog-fixture',
    reply: { message: 'Ответ Тими', question: null, options: [], actions },
    persisted: false,
    memory: [],
  })
  vi.mocked($fetch).mockResolvedValue(response([]) as never)
  await timi.send('Привет')
  expect(useTimiBoardActivity().activeBoardId.value).toBeNull()

  vi.mocked($fetch).mockResolvedValue(response([{ kind: 'createBranch', payload: {} }]) as never)
  await timi.send('Неясная ветка')
  expect(useTimiBoardActivity().activeBoardId.value).toBeNull()

  vi.mocked($fetch).mockResolvedValue(response([{ kind: 'createBranch', payload: { title: 'Проверка тумана' } }]) as never)
  await timi.send('Создай ветку')
  expect(board.branches.some(branch => branch.displayName === 'Проверка тумана')).toBe(true)
  expect(useTimiBoardActivity().activeBoardId.value).toBe(board.activeBoardId)
  timi.cancel()
  expect(useTimiBoardActivity().activeBoardId.value).toBeNull()
  timi.clear()
})
