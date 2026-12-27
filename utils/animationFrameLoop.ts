/** At most one frame may be pending. A frame can be requested for a static redraw. */
export function createAnimationFrameLoop(
  request: (callback: FrameRequestCallback) => number,
  cancel: (id: number) => void,
  draw: FrameRequestCallback,
  shouldContinue: () => boolean,
) {
  let pending: number | undefined
  function redraw() {
    if (pending !== undefined) return
    pending = request((timestamp) => {
      pending = undefined
      draw(timestamp)
      if (shouldContinue()) redraw()
    })
  }
  function stop() {
    if (pending === undefined) return
    cancel(pending)
    pending = undefined
  }
  return { redraw, stop }
}
