import { defineNuxtPlugin } from '#app'
import { useGSAP } from '#imports'
import type { ScrollTrigger as ScrollTriggerPlugin } from 'gsap/ScrollTrigger'

// Added only to Vitest's Nuxt environment. Capture the actual plugin instance
// whose global interval and RAF ticker will otherwise survive suite teardown.
export default defineNuxtPlugin(() => {
  const gsap = useGSAP()
  const core = gsap.core as typeof gsap.core & {
    globals(): { ScrollTrigger: typeof ScrollTriggerPlugin }
  }
  const testWindow = window as Window & { __cofDisposeGsap?: () => void }
  testWindow.__cofDisposeGsap = () => {
    core.globals().ScrollTrigger.disable(true, true)
    gsap.ticker.sleep()
  }
})
