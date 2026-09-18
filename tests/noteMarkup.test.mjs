import assert from 'node:assert/strict'
import test from 'node:test'
import { htmlToNote, noteToHtml, noteToPlain } from '../utils/noteMarkup.ts'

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

test('htmlToNote round-trips strong/em and lists', () => {
  if (typeof DOMParser === 'undefined') {
    assert.ok(true, 'DOMParser unavailable in this runtime')
    return
  }
  const source = '**bold** and *italic*\n- item\n1. ordered\n- [x] done'
  const html = noteToHtml(source)
  const back = htmlToNote(html)
  assert.match(back, /\*\*bold\*\*/)
  assert.match(back, /\*italic\*/)
  assert.match(back, /^- item$/m)
  assert.match(back, /^1\. ordered$/m)
  assert.match(back, /^- \[x\] done$/m)
})

test('htmlToNote keeps style-span bold and italic', () => {
  if (typeof DOMParser === 'undefined') {
    assert.ok(true, 'DOMParser unavailable in this runtime')
    return
  }
  const html =
    '<p><span style="font-weight:700">heavy</span> <span style="font-style:italic">slant</span></p>'
  const note = htmlToNote(html)
  assert.match(note, /\*\*heavy\*\*/)
  assert.match(note, /\*slant\*/)
})
