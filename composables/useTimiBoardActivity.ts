import { readonly, shallowRef } from 'vue'

export const TIMI_BOARD_ACTIVITY_HOLD = 900
export const TIMI_BOARD_ACTIVITY_LIMIT = 8000

/** A lease is created for the real apply phase, but it stays invisible until
 * the caller verifies a change in the active board. No prompt or reply text
 * can start the effect. All timers are bounded, including hung requests. */
export function createTimiBoardActivity() {
  const activeBoardId = shallowRef<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let expiry = 0
  let generation = 0
  let detach: (() => void) | undefined

  function clear() {
    generation++
    clearTimeout(timer)
    expiry = 0
    activeBoardId.value = null
    detach?.()
    detach = undefined
  }

  function begin(signal?: AbortSignal) {
    clear()
    const token = generation
    const cancel = () => { if (token === generation) clear() }
    signal?.addEventListener('abort', cancel, { once: true })
    detach = () => signal?.removeEventListener('abort', cancel)
    let finished = false

    return {
      markApplied(boardId: string) {
        if (finished || token !== generation || signal?.aborted || !boardId) return
        if (!expiry) {
          expiry = Date.now() + TIMI_BOARD_ACTIVITY_LIMIT
          timer = setTimeout(cancel, TIMI_BOARD_ACTIVITY_LIMIT)
        }
        activeBoardId.value = boardId
      },
      finish() {
        if (finished) return
        finished = true
        if (token !== generation) return
        if (!activeBoardId.value || signal?.aborted) {
          cancel()
          return
        }
        clearTimeout(timer)
        timer = setTimeout(cancel, Math.max(0, Math.min(
          TIMI_BOARD_ACTIVITY_HOLD, expiry - Date.now(),
        )))
      },
      cancel,
    }
  }

  return { activeBoardId: readonly(activeBoardId), begin, clear }
}

const boardActivity = createTimiBoardActivity()
export const useTimiBoardActivity = () => boardActivity