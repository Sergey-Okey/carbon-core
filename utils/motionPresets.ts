/**
 * iOS-like spring presets for @vueuse/motion (already in nuxt.config).
 */
export const iosSpring = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 28,
  mass: 0.9,
}

export function springEnter(delayMs = 0) {
  return {
    initial: { opacity: 0, y: 14, scale: 0.98 },
    enter: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { ...iosSpring, delay: delayMs },
    },
  }
}

export function springHover() {
  return {
    initial: { scale: 1 },
    hovered: {
      scale: 1.015,
      transition: { ...iosSpring, stiffness: 420, damping: 22 },
    },
    tapped: {
      scale: 0.985,
      transition: { ...iosSpring, stiffness: 500, damping: 28 },
    },
  }
}
