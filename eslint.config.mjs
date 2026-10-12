// @ts-check
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'
import vueA11y from 'eslint-plugin-vuejs-accessibility'

/**
 * Линт проекта: правила Vue, TypeScript и доступности.
 *
 * Конфиг берём напрямую из @nuxt/eslint-config, без модуля Nuxt: прод ставит
 * зависимости без dev, и модуль в nuxt.config ронял бы сборку на сервере.
 *
 * Стартуем в мягком режиме: база большая, поэтому долг виден предупреждением,
 * а ошибкой держим только запреты из правил проекта — `v-html` с текстом
 * пользователя и разборчивость кода вроде дублирующихся ветвей.
 */
const a11yWarnings = Object.fromEntries(
  Object.keys(vueA11y.configs.recommended.rules).map((rule) => [rule, 'warn'])
)

export default createConfigForNuxt({
  features: { stylistic: false, tooling: false },
}).append(
  {
    ignores: [
      '.kilo/**',
      '.nuxt/**',
      '.output/**',
      '.build-temp/**',
      'node_modules/**',
      'deploy/**',
      'public/**',
    ],
  },
  {
    files: ['**/*.vue'],
    plugins: { 'vuejs-accessibility': vueA11y },
    rules: {
      ...a11yWarnings,
      // Правило проекта: пользовательский текст экранируется, не рендерится как разметка.
      'vue/no-v-html': 'error',
    },
  },
  {
    // Единственное место с v-html: noteToHtml сам экранирует ввод и генерирует
    // только свои теги (p, ul, li, strong, em, span), поэтому правило тут
    // ложное. Новые v-html по-прежнему запрещены.
    files: ['components/ui/forms/AppNoteContent.vue'],
    rules: { 'vue/no-v-html': 'off' },
  },
  {
    rules: {
      // Долг, который видно, но который не должен блокировать работу.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/unified-signatures': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-dynamic-delete': 'warn',
      '@typescript-eslint/no-unused-expressions': 'warn',
      'no-useless-assignment': 'warn',
      'no-useless-escape': 'warn',
      'prefer-const': 'warn',
      // Две находки в существующем коде: побочный эффект в computed у тура и
      // недостижимая ветка в branches.store. Видны предупреждением, пока
      // поведение не разобрано отдельной задачей.
      'no-dupe-else-if': 'warn',
      'vue/no-side-effects-in-computed-properties': 'warn',
      'vue/no-template-shadow': 'warn',
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      // Санитизация ввода намеренно вырезает управляющие символы.
      'no-control-regex': 'off',
      // Форматирование шаблонов держим глазами и stylelint'ом, не ESLint'ом.
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/attributes-order': 'off',
      'vue/html-indent': 'off',
      'vue/first-attribute-linebreak': 'off',
    },
  }
).append({
  // Скрипты и тесты — обычный JS: TS-версия правила путает области видимости и
  // помечает используемые переменные как «только тип». Append нужен потому,
  // что базовые правила Nuxt идут последними и иначе перекрывают это.
  files: ['**/*.{js,mjs,cjs}'],
  rules: {
    '@typescript-eslint/no-unused-vars': 'off',
    'no-unused-vars': [
      'warn',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
    ],
  },
})
