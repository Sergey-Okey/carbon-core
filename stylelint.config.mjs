/**
 * Stylelint держит UI-правила проекта машинно: токены вместо хардкода,
 * запрет `transition: all`, `border-radius: 999px` и px в отступах.
 *
 * Режим — предупреждения: база большая, поэтому сначала видим долг,
 * блокирующие ошибки включим отдельным шагом, когда шум разберём.
 */
const hardcodedStep = /(^|\s)(([2-9])|([1-9]\d+))px/

export default {
  extends: ['stylelint-config-standard-scss'],
  plugins: ['stylelint-declaration-strict-value', 'stylelint-csstree-validator'],
  defaultSeverity: 'warning',
  ignoreFiles: [
    'node_modules/**',
    '.nuxt/**',
    '.output/**',
    '.kilo/**',
    'dist/**',
    'deploy/**',
    'public/**',
  ],
  rules: {
    // Цвета — только токены и color-mix, новых hex нет.
    'color-no-hex': true,
    // Значения свойств проверяются по спецификации: опечатка в единице или
    // функции ловится до браузера. Миксины SCSS валидатор не знает.
    'csstree/validator': {
      ignoreAtrules: ['include', 'mixin', 'if', 'else', 'each', 'return', 'use', 'extend'],
      ignoreProperties: ['mask', '-webkit-mask', 'backdrop-filter', '-webkit-backdrop-filter'],
    },
    'declaration-property-value-disallowed-list': {
      transition: [/all/],
      'will-change': ['all'],
      'border-radius': ['999px'],
      padding: [hardcodedStep],
      'padding-inline': [hardcodedStep],
      'padding-block': [hardcodedStep],
      'padding-top': [hardcodedStep],
      'padding-right': [hardcodedStep],
      'padding-bottom': [hardcodedStep],
      'padding-left': [hardcodedStep],
      'padding-inline-start': [hardcodedStep],
      'padding-inline-end': [hardcodedStep],
      margin: [hardcodedStep],
      'margin-top': [hardcodedStep],
      'margin-right': [hardcodedStep],
      'margin-bottom': [hardcodedStep],
      'margin-left': [hardcodedStep],
      'margin-inline': [hardcodedStep],
      'margin-block': [hardcodedStep],
      gap: [hardcodedStep],
      'row-gap': [hardcodedStep],
      'column-gap': [hardcodedStep],
    },
    'scale-unlimited/declaration-strict-value': [
      ['color', 'background-color', 'border-color', 'fill', 'stroke', 'outline-color'],
      {
        ignoreValues: ['/^var\\(/', '/^color-mix\\(/', '/^rgba?\\(/', '/^hsla?\\(/'],
        ignoreKeywords: ['transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'none'],
        disableFix: true,
      },
    ],
    // Осознанные решения проекта: имена классов в kebab-case, но без запрета
    // на вложенность — миксины и nest-shell дают глубокие селекторы.
    'max-nesting-depth': null,
    'selector-max-compound-selectors': null,
    'no-descending-specificity': null,
    'scss/at-rule-no-unknown': [true, { ignoreAtRules: ['include', 'mixin', 'if', 'else', 'each', 'return'] }],

    // Косметика базового конфига проекту не подходит: у нас BEM-классы,
    // плотные блоки без пустых строк и вендорные префиксы для backdrop-filter.
    // Правила проекта — про токены и значения, их и держим.
    'selector-class-pattern': null,
    'selector-id-pattern': null,
    'declaration-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'rule-empty-line-before': null,
    'at-rule-empty-line-before': null,
    'comment-empty-line-before': null,
    'declaration-block-no-redundant-longhand-properties': null,
    'media-feature-range-notation': null,
    'property-no-vendor-prefix': null,
    'color-function-alias-notation': null,
    'color-function-notation': null,
    'alpha-value-notation': null,
    'selector-not-notation': null,
    'value-keyword-case': null,
    'number-max-precision': null,
    'shorthand-property-no-redundant-values': null,
    'length-zero-no-unit': null,
    'no-duplicate-selectors': null,
    'keyframes-name-pattern': null,
    'font-family-no-missing-generic-family-keyword': null,
    'scss/at-mixin-pattern': null,
    'scss/dollar-variable-pattern': null,
    'scss/comment-no-empty': null,
    'scss/double-slash-comment-empty-line-before': null,
    'scss/operator-no-unspaced': null,
    'scss/operator-no-newline-after': null,
    'scss/dollar-variable-empty-line-before': null,
    'font-family-name-quotes': null,
    'function-url-quotes': null,
    'scss/selector-no-redundant-nesting-selector': null,
    'scss/at-extend-no-missing-placeholder': null,
    'selector-pseudo-class-no-unknown': [
      true,
      { ignorePseudoClasses: ['deep', 'global', 'slotted'] },
    ],
  },
  overrides: [
    {
      // Vue SFC: стили лежат внутри шаблона, нужен html-парсер.
      files: ['**/*.vue'],
      customSyntax: 'postcss-html',
      rules: {
        // Значения в SCSS проверяет сам sass при сборке, а csstree спотыкается
        // на интерполяциях и переменных.
        'csstree/validator': null,
      },
    },
    {
      // SCSS-файлы: то же самое, валидатор значений тут только шумит.
      files: ['**/*.scss'],
      rules: {
        'csstree/validator': null,
      },
    },
    {
      // Токены — единственное место, где hex-цвета живут по правилам.
      files: ['assets/styles/tokens/**/*.scss'],
      rules: {
        'color-no-hex': null,
        'scale-unlimited/declaration-strict-value': null,
      },
    },
  ],
}
