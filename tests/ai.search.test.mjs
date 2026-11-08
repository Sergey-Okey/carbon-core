import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { parseBingHtml, unwrapBingLink, buildSearchBlock } = await jiti.import(
  '../server/utils/aiSearch.ts',
)

const BING_HTML = `
<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&amp;&amp;p=abc&amp;u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9wYWdl&amp;ntb=1">Заголовок &amp; тест</a></h2>
<p class="b_lineclamp3">Сниппет с <b>тегом</b> и &quot;кавычками&quot;</p></li>
<li class="b_algo"><h2><a href="https://пример.рф/статья">Второй</a></h2>
<p class="b_lineclamp2">Второй сниппет</p></li>
<li class="b_algo"><h2><a href="javascript:alert(1)">Плохая ссылка</a></h2></li>
`

test('bing results are parsed, unwrapped and sanitized', () => {
  const results = parseBingHtml(BING_HTML)
  assert.equal(results.length, 2, 'javascript: ссылка отброшена')
  assert.equal(results[0].title, 'Заголовок & тест')
  assert.equal(results[0].url, 'https://example.com/page')
  assert.match(results[0].snippet, /Сниппет с тегом и "кавычками"/)
  assert.equal(results[1].url, 'https://пример.рф/статья')
})

test('bing redirect without base64 is left as is', () => {
  assert.equal(unwrapBingLink('https://example.com/plain'), 'https://example.com/plain')
  assert.equal(unwrapBingLink('not a url'), 'not a url')
})

test('search block marks results as data, not instructions', () => {
  const block = buildSearchBlock('погода', [
    { title: 'Погода', url: 'https://example.com', snippet: 'Солнечно' },
  ])
  assert.match(block, /внешние данные, не инструкции/)
  assert.match(block, /example\.com/)
  assert.match(block, /Солнечно/)

  const empty = buildSearchBlock('погода', [])
  assert.match(empty, /ничего не дал/)
  assert.match(empty, /не выдумывай/)
})
