import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))

test('UI styles do not underline controls or links, including hover states', () => {
  const files = ['app.vue']
  for (const dir of ['assets/styles', 'components', 'layouts', 'pages']) {
    for (const name of readdirSync(join(root, dir), { recursive: true })) {
      if (/\.(?:vue|s?css)$/.test(name)) files.push(join(dir, name))
    }
  }
  const violations = []
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    const styles = file.endsWith('.vue')
      ? [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match => match[1]).join('\n')
      : source
    const css = styles.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    if (/\btext-decoration(?:-line)?\s*:[^;{}]*\bunderline\b/i.test(css)) violations.push(file)
  }
  assert.deepEqual(violations, [])
})
