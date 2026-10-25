import { defineVitestConfig } from '@nuxt/test-utils/config'


export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    include: ['tests/unit/**/*.spec.ts'],
    restoreMocks: true,
    hookTimeout: 120_000,
  },
})
