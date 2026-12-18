type TooltipTarget = HTMLElement & {
  dataset: DOMStringMap & {
    tooltip?: string
    tooltipPosition?: string
    nativeTitle?: string
  }
}

let tooltipEl: HTMLDivElement | null = null
let activeTarget: TooltipTarget | null = null
let hideTimer: number | null = null
let placeFrame = 0

function ensureTooltip() {
  if (tooltipEl) return tooltipEl

  tooltipEl = document.createElement('div')
  tooltipEl.className = 'app-tooltip'
  tooltipEl.setAttribute('role', 'tooltip')
  document.body.appendChild(tooltipEl)
  return tooltipEl
}

function getTooltipTarget(target: EventTarget | null): TooltipTarget | null {
  if (!(target instanceof Element)) return null
  return target.closest<HTMLElement>(
    '[data-tooltip], [title], [data-native-title]'
  ) as TooltipTarget | null
}

function getTooltipText(target: TooltipTarget) {
  const title = target.getAttribute('title')
  if (title) {
    target.dataset.nativeTitle = title
    target.removeAttribute('title')
  }

  const text = (target.dataset.tooltip || target.dataset.nativeTitle || '').trim()
  if (!text) return ''

  const visible = (target.innerText || target.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (visible === text && target.scrollWidth <= target.clientWidth + 1) return ''

  return text
}

function placeTooltip(target: TooltipTarget, tooltip: HTMLDivElement) {
  const rect = target.getBoundingClientRect()
  const gap = 10
  const margin = 10
  const position = target.dataset.tooltipPosition || 'top'
  const maxWidth = Math.min(220, window.innerWidth - margin * 2)

  tooltip.style.maxWidth = `${maxWidth}px`
  tooltip.style.width = 'max-content'
  const tooltipRect = tooltip.getBoundingClientRect()
  const width = Math.min(tooltipRect.width || maxWidth, maxWidth)
  const height = tooltipRect.height || tooltip.offsetHeight

  let left = rect.left + rect.width / 2 - width / 2
  let top = rect.top - height - gap

  if (position === 'bottom') {
    top = rect.bottom + gap
  } else if (position === 'right') {
    left = rect.right + gap
    top = rect.top + rect.height / 2 - height / 2
  } else if (position === 'left') {
    left = rect.left - width - gap
    top = rect.top + rect.height / 2 - height / 2
  }

  if (position === 'top' && top < margin) {
    top = rect.bottom + gap
  } else if (position === 'bottom' && top + height > window.innerHeight - margin) {
    top = rect.top - height - gap
  }

  left = Math.min(Math.max(margin, left), window.innerWidth - width - margin)
  top = Math.min(Math.max(margin, top), window.innerHeight - height - margin)

  tooltip.style.left = `${Math.round(left)}px`
  tooltip.style.top = `${Math.round(top)}px`
}

function showTooltip(target: TooltipTarget) {
  const text = getTooltipText(target).trim()
  if (!text) return

  if (hideTimer) {
    window.clearTimeout(hideTimer)
    hideTimer = null
  }

  const tooltip = ensureTooltip()
  const sameTarget = activeTarget === target && tooltip.classList.contains('is-visible')
  activeTarget = target
  if (sameTarget && tooltip.textContent === text) return

  tooltip.textContent = text
  tooltip.classList.remove('is-visible')
  placeTooltip(target, tooltip)

  if (placeFrame) window.cancelAnimationFrame(placeFrame)
  placeFrame = window.requestAnimationFrame(() => {
    if (activeTarget !== target) return
    placeTooltip(target, tooltip)
    tooltip.classList.add('is-visible')
    placeFrame = 0
  })
}

function hideTooltip() {
  if (!tooltipEl) return

  tooltipEl.classList.remove('is-visible')
  activeTarget = null
}

function restoreNativeTitle(target: TooltipTarget | null) {
  if (!target?.dataset.nativeTitle) return
  target.setAttribute('title', target.dataset.nativeTitle)
  delete target.dataset.nativeTitle
}

export default defineNuxtPlugin(() => {
  document.addEventListener(
    'pointerover',
    (event) => {
      const target = getTooltipTarget(event.target)
      if (target && event.pointerType !== 'touch') showTooltip(target)
    },
    true
  )

  document.addEventListener(
    'pointerout',
    (event) => {
      const target = getTooltipTarget(event.target)
      if (!target) return
      if (
        event.relatedTarget instanceof Node &&
        target.contains(event.relatedTarget)
      )
        return
      restoreNativeTitle(target)
      hideTimer = window.setTimeout(hideTooltip, 80)
    },
    true
  )

  document.addEventListener(
    'focusin',
    (event) => {
      const target = getTooltipTarget(event.target)
      if (target) showTooltip(target)
    },
    true
  )

  document.addEventListener(
    'focusout',
    (event) => {
      const target = getTooltipTarget(event.target)
      restoreNativeTitle(target)
      hideTooltip()
    },
    true
  )

  window.addEventListener('scroll', () => activeTarget && hideTooltip(), true)
  window.addEventListener('resize', () => activeTarget && hideTooltip())
  document.addEventListener('pointerdown', () => hideTooltip())
})
