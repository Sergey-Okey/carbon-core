import { onBeforeUnmount, onMounted, ref, watch, type ComputedRef } from 'vue'
import type { TimiVoiceGrant } from './useTimi'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'

type VoiceOptions = {
  enabled: ComputedRef<boolean>
  account?: ComputedRef<string | undefined>
  onTranscript: (text: string) => void
  onSpeechBeat?: (strength: number) => void
}
type AudioReply = { audio: string; cues?: { at: number; strength: number }[] }
type Recording = {
  controller: AbortController
  owner?: string
  pressedAt: number
  startedAt?: number
  timer?: ReturnType<typeof setTimeout>
  media?: MediaRecorder
  stream?: MediaStream
}

const MAX_BYTES = 640_000 // server/utils/timiVoice.ts
const HOLD_MS = 320
const RECORD_ERROR = 'Не удалось обработать запись. Попробуй ещё раз.'
// A short silent PCM sample, played only on a user-initiated voice action to unlock
// the same audio element for Safari's later asynchronous speech response.
const SILENT_AUDIO = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA'

function audioBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach(track => track.stop())
}

export function useTimiVoice({ enabled, account, onTranscript, onSpeechBeat }: VoiceOptions) {
  const headers = (owner?: string) => owner ? { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } : undefined
  const available = ref(false)
  const mode = ref<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
  const error = ref('')
  const preparing = ref(false)
  let mimeType = ''
  let active: Recording | null = null
  let playback: AbortController | null = null
  let player: HTMLAudioElement | null = null
  let primedPlayer: HTMLAudioElement | null = null
  let frame = 0
  let epoch = 0

  function cancel() {
    const session = active
    if (!session) return
    active = null
    session.controller.abort()
    clearTimeout(session.timer)
    if (session.media?.state === 'recording') session.media.stop()
    stopTracks(session.stream)
    preparing.value = false
    mode.value = 'idle'
  }

  function stopSpeech() {
    epoch++
    if (!playback) return
    playback.abort()
    playback = null
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    if (player) {
      player.onended = player.onerror = null
      player.pause()
      URL.revokeObjectURL(player.src)
      player.removeAttribute('src')
      player = null
    }
    mode.value = 'idle'
    onSpeechBeat?.(0)
  }

  function primeSpeech() {
    if (primedPlayer || typeof Audio === 'undefined') return
    const audio = new Audio()
    primedPlayer = audio
    audio.src = SILENT_AUDIO
    try {
      void audio.play().then(() => {
        if (audio.src === SILENT_AUDIO) {
          audio.pause()
          audio.removeAttribute('src')
        }
      }).catch(() => undefined)
    } catch { /* Playback permission may not be available yet. */ }
  }

  function reset() {
    cancel()
    stopSpeech()
    error.value = ''
  }

  function handleVisibility() {
    if (document.hidden) reset()
  }

  watch(enabled, reset, { flush: 'sync' })
  if (account) watch(account, reset, { flush: 'sync' })
  onMounted(() => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return
    mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/mp4;codecs=mp4a.40.2'].find(type => MediaRecorder.isTypeSupported(type)) ?? ''
    available.value = !!mimeType
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', reset)
  })
  onBeforeUnmount(() => {
    available.value = false
    reset()
    primedPlayer?.pause()
    primedPlayer?.removeAttribute('src')
    primedPlayer = null
    document.removeEventListener('visibilitychange', handleVisibility)
    window.removeEventListener('pagehide', reset)
  })

  function fail(session: Recording, message = RECORD_ERROR) {
    if (active !== session) return
    cancel()
    error.value = message
  }

  async function transcribe(session: Recording, audio: Blob) {
    if (active !== session) return
    stopTracks(session.stream)
    if (!audio.size || audio.size > MAX_BYTES) return fail(session)
    try {
      const base64 = await audioBase64(audio)
      if (active !== session) return
      const result = await $fetch<{ text: string }>('/api/ai/voice', {
        method: 'POST', headers: headers(session.owner), signal: session.controller.signal, retry: 0, timeout: 25_000,
        body: { audio: base64 },
      })
      if (active !== session) return
      const transcript = result.text?.trim()
      if (!transcript) return fail(session)
      cancel()
      if (enabled.value && !document.hidden) onTranscript(transcript)
    } catch { fail(session) }
  }

  function finish(session: Recording) {
    if (session.media?.state !== 'recording' || session.startedAt == null) return cancel()
    if (performance.now() - session.startedAt < 350) {
      return fail(session, 'Запись слишком короткая. Удерживай и говори после сигнала.')
    }
    clearTimeout(session.timer)
    mode.value = 'thinking'
    session.media.stop()
    stopTracks(session.stream)
  }

  async function begin() {
    if (!available.value || !enabled.value || document.hidden) return
    if (active) {
      if (mode.value === 'listening') finish(active)
      return
    }
    stopSpeech()
    primeSpeech()
    error.value = ''
    const session: Recording = { owner: account?.value, pressedAt: performance.now(), controller: new AbortController() }
    active = session
    preparing.value = true
    mode.value = 'listening'
    try {
      const capability = await $fetch<{ available: boolean }>('/api/ai/voice', {
        headers: headers(session.owner), signal: session.controller.signal, retry: 0, timeout: 7000,
      })
      if (session !== active) return
      if (!capability.available) return fail(session, 'Голосовой режим ещё не подключён на сервере.')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (session !== active) return stopTracks(stream)
      session.stream = stream
      const media = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 })
      session.media = media
      const chunks: Blob[] = []
      media.ondataavailable = event => {
        if (active === session && event.data.size) chunks.push(event.data)
      }
      media.onerror = () => fail(session)
      media.onstop = () => {
        if (active !== session) return
        if (mode.value !== 'thinking') return fail(session)
        void transcribe(session, new Blob(chunks, { type: mimeType }))
      }
      media.start()
      preparing.value = false
      session.startedAt = performance.now()
      session.timer = setTimeout(() => fail(session, 'Лимит записи 30 секунд. Попробуй сказать короче.'), 30_000)
    } catch (issue) {
      fail(session, issue instanceof DOMException && issue.name === 'NotAllowedError'
        ? 'Разреши доступ к микрофону в настройках сайта.' : RECORD_ERROR)
    }
  }

  function release() {
    if (active && mode.value === 'listening' && performance.now() - active.pressedAt >= HOLD_MS) finish(active)
  }

  async function speak(reply: TimiVoiceGrant | null) {
    if (!reply || !available.value || !enabled.value || active || document.hidden) return
    stopSpeech()
    const controller = new AbortController()
    playback = controller
    mode.value = 'speaking'
    function unavailable() {
      if (playback !== controller) return
      stopSpeech()
      error.value = 'Фирменный голос сейчас недоступен. Ответ остался в чате.'
    }
    try {
      const { audio, cues = [] } = await $fetch<AudioReply>('/api/ai/speech', {
        method: 'POST', headers: headers(account?.value), body: reply, signal: controller.signal, retry: 0, timeout: 25_000,
      })
      if (playback !== controller) return
      const bytes = Uint8Array.from(atob(audio), char => char.charCodeAt(0))
      const element = primedPlayer ?? new Audio()
      player = element
      element.onended = stopSpeech
      element.onerror = unavailable
      element.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
      await element.play()
      if (playback !== controller) return
      onSpeechBeat?.(0.52)
      let index = 0
      function beat() {
        if (playback !== controller) return
        while (index < cues.length && cues[index].at <= element.currentTime) onSpeechBeat?.(cues[index++].strength)
        if (index < cues.length) frame = requestAnimationFrame(beat)
      }
      if (onSpeechBeat) beat()
    } catch { unavailable() }
  }

  // A text reply can arrive after the panel has closed or the account has changed.
  function replyHandler() {
    const request = epoch
    return (reply: TimiVoiceGrant | null) => {
      if (epoch === request) void speak(reply)
    }
  }

  return { available, mode, error, preparing, begin, release, cancel, speak, stopSpeech, replyHandler }
}
