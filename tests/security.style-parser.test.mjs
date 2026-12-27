import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import syntax from 'postcss-html'
import * as htmlparser from 'htmlparser2'
import stylelint from 'stylelint'

const source = `<template>
  <div style="color: red; display: block" :style="{color: value}"> &amp; </div>
</template>
<script setup lang="ts">const value = 'white'; const literal = '<style>fake {color:green}</style>'</script>
<style scoped>
.a{color:blue;}
</style>
<style lang="scss">
$b: #000;
.x { color: $b; & > .y {display: block;} }
</style>`

test('postcss-html retains Vue inline/scoped/SCSS positions and roundtrips the original SFC', () => {
  const root = syntax.parse(source, { from: 'fixture.vue' })
  const declarations = []
  root.walkDecls(node => declarations.push([node.prop, node.value, node.source.start.line]))
  assert.deepEqual(declarations, [
    ['color', 'red', 2], ['display', 'block', 2], ['color', 'blue', 6],
    ['$b', '#000', 9], ['color', '$b', 10], ['display', 'block', 10],
  ])
  assert.equal(root.toResult({ stringifier: syntax.stringify }).css, source)
})

test('stylelint still reports errors in actual Vue CSS and both HTML module formats load', async () => {
  const lint = await stylelint.lint({
    code: source.replace('.a{color:blue;}', '.a{color:#123456;}'),
    codeFilename: 'fixture.vue',
    config: { customSyntax: 'postcss-html', rules: { 'color-no-hex': true } },
  })
  assert.ok(lint.results[0].warnings.some(w => w.rule === 'color-no-hex' && w.line === 6))
  for (const parser of [htmlparser, createRequire(import.meta.url)('htmlparser2')]) {
    assert.equal(typeof parser.Parser, 'function')
    assert.equal(parser.DomUtils.textContent(parser.parseDocument('<b>fixture</b>')), 'fixture')
  }
})
