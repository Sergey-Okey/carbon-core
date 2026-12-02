
const hardcodedStep = /(^|\s)(([2-9])|([1-9]\d+))px/

export default {
  extends: ['stylelint-config-standard-scss'],
  plugins: ['stylelint-declaration-strict-value', 'stylelint-csstree-validator'],
  defaultSeverity: 'warning',
  ignoreFiles: [
    'node_modules/**',
    '.nuxt/**',
    '.output/**',
    'dist/**',
    'deploy/**',
    'public/**',
  ],
  rules: {
    
    'color-no-hex': true,
    
    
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
        ignoreKeywords: ['transparent', 'currentcolor', 'currentColor', 'inherit', 'initial', 'unset', 'none'],
        disableFix: true,
      },
    ],
    
    
    'max-nesting-depth': null,
    'selector-max-compound-selectors': null,
    'no-descending-specificity': null,
    'scss/at-rule-no-unknown': [true, { ignoreAtRules: ['include', 'mixin', 'if', 'else', 'each', 'return'] }],

    
    
    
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
      
      files: ['**/*.vue'],
      customSyntax: 'postcss-html',
      rules: {
        
        
        'csstree/validator': null,
      },
    },
    {
      
      files: ['**/*.scss'],
      rules: {
        'csstree/validator': null,
      },
    },
    {
      
      files: ['assets/styles/tokens/**/*.scss'],
      rules: {
        'color-no-hex': null,
        'scale-unlimited/declaration-strict-value': null,
      },
    },
  ],
}
