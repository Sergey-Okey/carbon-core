import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { auditStyle, rawCategory, countDebt, extraDebt } from '../scripts/design-system.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

test('design guard checks logical, fractional, negative and computed raw spacing', () => {
  for (const [property, value] of [
    ['padding', '5px'], ['margin-block-start','-7px'], ['padding-block-end','2.5px'],
    ['gap','calc(3px + 1vw)'], ['padding-inline','var(--space-2, 5px)'],
    ['border-radius','17px'], ['font-size','15px'], ['line-height','1.2'],
    ['transition-duration','230ms'], ['animation','fade 0.3s ease both'],
    ['FONT-WEIGHT','500'], ['LINE-HEIGHT','1.2'], ['font','500 13px/1.2 Inter'],
    ['gap','2e1px'], ['padding','1cm'], ['transition-duration','1e2ms'],
  ]) assert.ok(rawCategory(property,value), `${property}: ${value}`)
  for (const [property,value] of [ ['padding','0 var(--space-2)'], ['gap','max(var(--space-3), 1vw)'], ['line-height','var(--leading-normal)'], ['transition','opacity var(--transition-standard)'], ['width','fit-content'], ['border','1px solid var(--border)'] ]) assert.equal(rawCategory(property,value),null)
})

test('existing declaration cannot approve a duplicate or another selector', () => {
  const old = auditStyle('.a { padding: 5px }', 'components/example.vue')
  assert.equal(extraDebt(old,countDebt(old)).length,0)
  const newer = auditStyle('.a { padding: 5px; padding: 5px } .b { padding: 5px }','components/example.vue')
  assert.equal(extraDebt(newer,countDebt(old)).length,2)
  assert.equal(extraDebt(auditStyle('\n\n.a { padding: 5px }','components/example.vue'),countDebt(old)).length,0)
})

test('generated token artifacts and existing raw declaration budget are current', () => {
  const output = execFileSync(process.execPath,['scripts/design-system.mjs'],{cwd:root,encoding:'utf8'})
  assert.match(output,/0 new; token snapshot and preview current/)
})

test('glass fallback wins over later consumer-specific background and filter', async () => {
  const { compileString } = await import('sass')
  const { readFileSync } = await import('node:fs')
  const css = compileString(readFileSync(new URL('../assets/styles/mixins.scss',import.meta.url),'utf8') + '\n.fixture { @include glass; background: transparent; backdrop-filter: var(--glass-strong-filter); }').css
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)[\s\S]*?background-color: var\(--surface\) !important;[\s\S]*?backdrop-filter: none !important;/)
  assert.match(css, /@supports not[\s\S]*?background-color: var\(--surface\) !important;/)
})
