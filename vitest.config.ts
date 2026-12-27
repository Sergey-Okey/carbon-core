import { fileURLToPath } from 'node:url'
import { defineVitestConfig } from '@nuxt/test-utils/config'


export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    include: ['tests/unit/**/*.spec.ts'],
    setupFiles: ['./tests/unit/setup/gsap.ts'],
    environmentOptions: {
      nuxt: {
        overrides: {
          plugins: [fileURLToPath(new URL('./tests/unit/setup/gsap-plugin.ts', import.meta.url))],
        },
      },
    },
    restoreMocks: true,
    hookTimeout: 120_000,
  },
})
