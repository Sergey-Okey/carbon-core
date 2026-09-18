const DRAG_THRESHOLD_PX = 4
const SKIP_SELECTOR = [
  'input',
  'textarea',
  'select',
  'option',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[data-no-drag-scroll]',
  '.vue-flow',
  '.vue-flow__pane',
  '.vue-flow__node',
  '.vue-flow__edge',
  '.vue-flow__handle',
  '.vue-flow__minimap',
  '.vue-flow__controls',
].join(', ')

type Axis = 'x' | 'y' | 'both'

function canScroll(el: HTMLElement, axis: 'x' | 'y') {
  if (axis === 'x') {
    return el.scrollWidth > el.clientWidth + 1
  }
  return el.scrollHeight > el.clientHeight + 1
}

function overflowAllows(style: CSSStyleDeclaration, axis: 'x' | 'y') {
  const value = axis === 'x' ? style.overflowX : style.overflowY
  return value === 'auto' || value === 'scroll' || value === 'overlay'
}

function findScrollParent(start: Element | null): { el: HTMLElement; axis: Axis } | null {
  let node: Element | null = start
  while (node && node !== document.documentElement) {
    if (node instanceof HTMLElement) {
      const style = window.getComputedStyle(node)
      const xOk = overflowAllows(style, 'x') && canScroll(node, 'x')
      const yOk = overflowAllows(style, 'y') && canScroll(node, 'y')
      if (xOk || yOk) {
        return {
          el: node,
          axis: xOk && yOk ? 'both' : xOk ? 'x' : 'y',
        }
      }
    }
    node = node.parentElement
  }

  const root = (document.scrollingElement || document.documentElement) as HTMLElement
  if (canScroll(root, 'y') || canScroll(root, 'x')) {
    return {
      el: root,
      axis: canScroll(root, 'x') && canScroll(root, 'y') ? 'both' : canScroll(root, 'x') ? 'x' : 'y',
    }
  }
  return null
}

function shouldIgnoreTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return true
  if (target.closest(SKIP_SELECTOR)) return true
  return false
}

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return

  let active: {
    pointerId: number
    el: HTMLElement
    axis: Axis
    startX: number
    startY: number
    originLeft: number
    originTop: number
    dragging: boolean
    moved: boolean
  } | null = null

  function endDrag(event?: PointerEvent) {
    if (!active) return
    const state = active
    active = null
    document.documentElement.classList.remove('is-drag-scrolling')
    if (event) {
      try {
        state.el.releasePointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    }
    if (state.moved) {
      // Suppress the click that follows a drag.
      const suppress = (clickEvent: MouseEvent) => {
        clickEvent.preventDefault()
        clickEvent.stopPropagation()
        window.removeEventListener('click', suppress, true)
      }
      window.addEventListener('click', suppress, true)
      window.setTimeout(() => window.removeEventListener('click', suppress, true), 0)
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return
    if (event.pointerType === 'touch') return
    if (shouldIgnoreTarget(event.target)) return

    const found = findScrollParent(event.target as Element | null)
    if (!found) return
    if (found.el.closest('[data-no-drag-scroll]')) return

    active = {
      pointerId: event.pointerId,
      el: found.el,
      axis: found.axis,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: found.el.scrollLeft,
      originTop: found.el.scrollTop,
      dragging: false,
      moved: false,
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (!active || event.pointerId !== active.pointerId) return

    const dx = event.clientX - active.startX
    const dy = event.clientY - active.startY
    if (!active.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      active.dragging = true
      active.moved = true
      document.documentElement.classList.add('is-drag-scrolling')
      try {
        active.el.setPointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    }

    event.preventDefault()
    if (active.axis === 'x' || active.axis === 'both') {
      active.el.scrollLeft = active.originLeft - dx
    }
    if (active.axis === 'y' || active.axis === 'both') {
      active.el.scrollTop = active.originTop - dy
    }
  }

  function onPointerUp(event: PointerEvent) {
    if (!active || event.pointerId !== active.pointerId) return
    endDrag(event)
  }

  window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true })
  window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false })
  window.addEventListener('pointerup', onPointerUp, { capture: true, passive: true })
  window.addEventListener('pointercancel', onPointerUp, { capture: true, passive: true })
})
