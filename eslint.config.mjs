
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'
import vueA11y from 'eslint-plugin-vuejs-accessibility'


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
      
      'vue/no-v-html': 'error',
    },
  },
  {
    
    
    
    files: ['components/ui/forms/AppNoteContent.vue'],
    rules: { 'vue/no-v-html': 'off' },
  },
  {
    rules: {
      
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
      
      
      
      'no-dupe-else-if': 'warn',
      'vue/no-side-effects-in-computed-properties': 'warn',
      'vue/no-template-shadow': 'warn',
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      
      'no-control-regex': 'off',
      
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
  
  
  
  files: ['**/*.{js,mjs,cjs}'],
  rules: {
    '@typescript-eslint/no-unused-vars': 'off',
    'no-unused-vars': [
      'warn',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
    ],
  },
})
