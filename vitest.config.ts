import { defineVitestConfig } from '@nuxt/test-utils/config'

/**
 * Компонентные тесты в окружении Nuxt: автоимпорты, сторы и роутер доступны
 * так же, как в приложении. Доменные контракты на `node --test` остаются
 * в tests/*.test.mjs и запускаются отдельной командой.
 */
export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    include: ['tests/unit/**/*.spec.ts'],
    restoreMocks: true,
  },
})
