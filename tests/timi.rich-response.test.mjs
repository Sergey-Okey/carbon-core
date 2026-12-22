import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const { parseTimiResponse, timiTextParts, verifiedTimiUrl } = await createJiti(import.meta.url).import('../utils/timiResponseFormat.ts')

test('rich replies preserve natural text and selectively interpret semantic hierarchy', () => {
  const blocks = parseTimiResponse('Обычный ответ 😊\n\n## Что важно\n**Главное** и *пояснение*.\n\n- Один\n- Два\n\n> [!TIP] Полезный совет\n> Используй `команду`.\n\n1. Первый\n2. Второй')
  assert.deepEqual(blocks.map(b => b.kind), ['paragraph', 'heading', 'paragraph', 'list', 'callout', 'ordered'])
  assert.deepEqual(blocks[0].lines[0], [{ kind: 'text', text: 'Обычный ответ 😊' }])
  assert.equal(blocks[2].lines[0][0].kind, 'bold')
  assert.equal(blocks[2].lines[0][2].kind, 'italic')
  assert.equal(blocks[4].callout, 'TIP')
  assert.equal(blocks[4].title, 'Полезный совет')
  assert.equal(blocks[4].lines[0][1].kind, 'code')
})

test('links are clickable only if HTTPS URL exactly matches a verified source and no HTML is interpreted', () => {
  const known = 'https://example.test/article'
  const blocks = parseTimiResponse('[Документ](' + known + ') [Выдумка](https://unknown.test/) <script>alert(1)</script>', [known])
  const parts = blocks[0].lines[0]
  assert.deepEqual(parts[0], { kind: 'link', text: 'Документ', href: known })
  assert.equal(parts[2].kind, 'text')
  assert.equal(parts[2].text, 'Выдумка')
  assert.ok(parts.some(part => part.text.includes('<script>')))
  assert.equal(verifiedTimiUrl('https://user:pass@example.test/article', new Set(['https://user:pass@example.test/article'])), undefined)
  assert.equal(verifiedTimiUrl('http://example.test/article', new Set(['http://example.test/article'])), undefined)
  assert.ok(timiTextParts('[X](javascript:alert(1))', new Set()).every(part => part.kind === 'text'))
})

test('unknown callout markers remain text and long replies are not truncated', () => {
  const plain = parseTimiResponse('> [!DANGER] Нельзя выдумывать тип')
  assert.equal(plain[0].kind, 'paragraph')
  const long = Array.from({ length: 110 }, (_, n) => '## Раздел ' + n).join('\n')
  const blocks = parseTimiResponse(long)
  assert.equal(blocks.length, 101)
  assert.ok(blocks.at(-1).lines[0][0].text.includes('Раздел 109'))
})

test('long plain replies break on real sentence boundaries without losing words', () => {
  const plain = 'Это содержательное предложение о целях проекта. В следующем абзаце можно объяснить причину. Дальше нужно оценить риски. '.repeat(12).trim()
  const blocks = parseTimiResponse(plain)
  assert.ok(blocks.length > 2)
  assert.ok(blocks.every(block => block.kind === 'paragraph'))
  assert.equal(blocks.flatMap(b => b.lines.flatMap(line => line.map(part => part.text))).join(' ').replace(/\s+/gu, ' '), plain)
})
test('formats bold section labels, ordered continuation and safe fenced code without visible markup', () => {
  const blocks = parseTimiResponse('**Инструкция**\n\nТекст.\n\n4. Продолжение\n5. Проверка\n\n---\n\n~~~js\nconst x = "<img>";\n~~~')
  assert.deepEqual(blocks.map(b => b.kind), ['heading', 'paragraph', 'ordered', 'separator', 'code'])
  assert.equal(blocks[0].lines[0][0].text, 'Инструкция')
  assert.equal(blocks[2].start, 4)
  assert.equal(blocks[4].lines[0][0].text, 'const x = "<img>";')
})
