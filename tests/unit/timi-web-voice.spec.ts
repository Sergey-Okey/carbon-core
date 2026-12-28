import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { useTimiVoice } from '~/composables/useTimiVoice'
import { $fetch } from '#build/fetch'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
enableAutoUnmount(afterEach)

const request = vi.mocked($fetch)
const getUserMedia = vi.fn()
const trackStop = vi.fn()
const stream = { getTracks: () => [{ stop: trackStop }] }
const onTranscript = vi.fn()
let now = 0

class MockRecorder {
  static isTypeSupported(type: string) { return type === 'audio/webm;codecs=opus' }
  state = 'inactive'
  ondataavailable?: (event: { data: Blob }) => void
  onstop?: () => void
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['recording']) })
    this.onstop?.()
  }
}

function setup() {
  const enabled = ref(true)
  const account = ref<string | undefined>('alice')
  let voice!: ReturnType<typeof useTimiVoice>
  const wrapper = mount(defineComponent({
    setup() {
      voice = useTimiVoice({ enabled: computed(() => enabled.value), account: computed(() => account.value), onTranscript })
      return () => h('div')
    },
  }))
  return { voice, enabled, account, wrapper }
}

beforeEach(() => {
  now = 0
  vi.clearAllMocks()
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.stubGlobal('MediaRecorder', MockRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('$fetch', request)
  getUserMedia.mockResolvedValue(stream)
  request.mockReset().mockResolvedValueOnce({ available: true }).mockResolvedValue({ text: 'Привет' })
})

afterEach(() => { vi.unstubAllGlobals() })

describe('Мобильная запись Тими', () => {
  it('не включает микрофон до нажатия и при отсутствии доступа', async () => {
    const { voice, enabled } = setup()
    expect(request).not.toHaveBeenCalled()
    enabled.value = false
    await voice.begin()
    expect(request).not.toHaveBeenCalled()
    enabled.value = true
    request.mockReset().mockResolvedValue({ available: false })
    await voice.begin()
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(voice.mode.value).toBe('idle')
  })

  it.each(['тап', 'удержание'])('отправляет единственную запись после жеста %s', async gesture => {
    const { voice } = setup()
    await voice.begin()
    if (gesture === 'тап') {
      now = 100
      voice.release()
      expect(voice.mode.value).toBe('listening')
      now = 1000
      await voice.begin()
    } else now = 1000
    voice.release()
    await vi.waitFor(() => expect(onTranscript).toHaveBeenCalledWith('Привет'))
    expect(onTranscript).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenLastCalledWith('/api/ai/voice', expect.objectContaining({
      method: 'POST', body: { audio: btoa('recording') }, headers: { 'x-cof-expected-account': 'alice' },
    }))
    expect(voice.mode.value).toBe('idle')
    expect(trackStop).toHaveBeenCalled()
  })

  it('закрывает поток при получении разрешения после отмены и не отправляет запись', async () => {
    const { voice } = setup()
    let resolve!: (value: typeof stream) => void
    getUserMedia.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const pending = voice.begin()
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    voice.cancel()
    resolve(stream)
    await pending
    expect(trackStop).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledTimes(1)
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('привязывает запрос к аккаунту и отменяет запись при смене аккаунта', async () => {
    const { voice, account } = setup()
    await voice.begin()
    expect(request).toHaveBeenLastCalledWith('/api/ai/voice', expect.objectContaining({ headers: { 'x-cof-expected-account': 'alice' } }))
    account.value = 'bob'
    now = 1000
    voice.release()
    expect(request).toHaveBeenCalledTimes(1)
    expect(voice.mode.value).toBe('idle')
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('при скрытии страницы отменяет запись и отложенную озвучку', async () => {
    const { voice } = setup()
    await voice.begin()
    const reply = voice.replyHandler()
    window.dispatchEvent(new Event('pagehide'))
    reply({ text: 'Привет', grant: 'test-grant' })
    expect(trackStop).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledTimes(1)
    expect(voice.mode.value).toBe('idle')
  })
})
