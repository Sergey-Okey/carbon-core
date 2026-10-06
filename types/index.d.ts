import type { Lenis, LenisOptions } from 'lenis'

export * from './ai.types'
export * from './branch.types'
export * from './reward.types'
export * from './user.types'

declare module '#app' {
  interface NuxtApp {
    $lenis: {
      createLenis: (id: string, options?: LenisOptions) => Lenis
      getLenis: (id?: string) => Lenis | null
      destroyLenis: (id: string) => void
    }
  }
}

declare module 'pinia' {
  export interface PiniaCustomProperties {
    $persist?: () => void
    $persistedState?: {
      isReady: Promise<void>
    }
  }
}
