import assert from 'node:assert/strict'
import test from 'node:test'
import { noteToHtml, noteToPlain } from '../utils/noteMarkup.ts'

test('noteToHtml renders bold, italic and combined markers', () => {
  const html = noteToHtml('**bold** and *italic* and ***both***')
  assert.match(html, /<strong>bold<\/strong>/)
  assert.match(html, /<em>italic<\/em>/)
  assert.match(html, /<strong><em>both<\/em><\/strong>/)
})

test('noteToHtml renders lists and checklist', () => {
  const html = noteToHtml('- one\n1. two\n- [x] done')
  assert.match(html, /<ul>/)
  assert.match(html, /<ol>/)
  assert.match(html, /data-note="check"/)
  assert.match(html, /data-checked="true"/)
})

test('noteToPlain strips markers', () => {
  assert.equal(noteToPlain('**bold** *italic* ***both***'), 'bold italic both')
})
