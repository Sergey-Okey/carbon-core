import { afterAll } from 'vitest'

type TestWindow = Window & { __cofDisposeGsap?: () => void }

if (typeof window !== 'undefined') {
  afterAll(() => {
    // Do not import GSAP from a setup file: Nuxt's test entry resets modules
    // before installing the app, which can create a second plugin instance.
    const testWindow = window as TestWindow
    if (!testWindow.__cofDisposeGsap) throw new Error('Nuxt GSAP test cleanup was not installed')
    testWindow.__cofDisposeGsap()
    delete testWindow.__cofDisposeGsap
  })
}
