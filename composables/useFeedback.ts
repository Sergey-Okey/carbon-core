import { useSettingsStore } from '~/stores/settings.store'

export type FeedbackType = 'selection' | 'success' | 'warning' | 'error' | 'focusComplete'

const tones: Record<FeedbackType, Array<[number, number]>> = {
  selection: [[440, 0.05]],
  success: [[620, 0.08], [820, 0.1]],
  warning: [[330, 0.16]],
  error: [[180, 0.2]],
  focusComplete: [[520, 0.12], [660, 0.12], [840, 0.2]],
}

let audioContext: AudioContext | null = null
let feedbackUnlocked = false

export function unlockFeedback() {
  feedbackUnlocked = true
}

export function useFeedback() {
  const settingsStore = useSettingsStore()

  async function trigger(type: FeedbackType) {
    if (!import.meta.client) return

    await Promise.allSettled([
      settingsStore.hapticsEnabled ? playHaptic(type) : Promise.resolve(),
      settingsStore.soundEnabled && type !== 'selection'
        ? playTone(type, settingsStore.soundVolume)
        : Promise.resolve(),
    ])
  }

  return { trigger }
}

async function playHaptic(type: FeedbackType) {
  if (!feedbackUnlocked) return
  if (!('vibrate' in navigator)) return
  navigator.vibrate(type === 'selection' ? 12 : [18, 28, 24])
}

async function playTone(type: FeedbackType, volume: number) {
  if (!feedbackUnlocked) return
  const AudioContextClass =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return

  audioContext ??= new AudioContextClass()
  const context = audioContext
  if (context.state === 'suspended') await context.resume()
  let offset = 0

  for (const [frequency, duration] of tones[type]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(Math.max(0.001, volume * 0.12), context.currentTime + offset)
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + offset + duration)
    oscillator.start(context.currentTime + offset)
    oscillator.stop(context.currentTime + offset + duration)
    offset += duration + 0.035
  }
}
