import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { parseBingHtml, unwrapBingLink, buildSearchBlock, extractPage, isAiSearchPrivateAddress, readPage, parseDdgHtml, unwrapDdgLink, timiSearchQueryVariants, searchWeb } =
  await jiti.import('../server/utils/aiSearch.ts')

const BING_HTML = `
<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&amp;&amp;p=abc&amp;u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9wYWdl&amp;ntb=1">Заголовок &amp; тест</a></h2>
<p class="b_lineclamp3">Сниппет с <b>тегом</b> и &quot;кавычками&quot;</p></li>
<li class="b_algo"><h2><a href="https://пример.рф/статья">Второй</a></h2>
<p class="b_lineclamp2">Второй сниппет</p></li>
<li class="b_algo"><h2><a href="javascript:alert(1)">Плохая ссылка</a></h2></li>
`

test('duckduckgo results are parsed and redirect links unwrapped', () => {
  const html = `
    <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage&amp;rut=x">Заголовок <b>жирный</b></a>
    <a class="result__snippet" href="#">Сниппет &amp; текст</a>
    <a class="result__a" href="https://direct.example.org/post">Прямая ссылка</a>
  `
  const results = parseDdgHtml(html)
  assert.equal(results.length, 2)
  assert.equal(results[0].url, 'https://example.com/page')
  assert.equal(results[0].title, 'Заголовок жирный')
  assert.match(results[0].snippet, /Сниппет & текст/)
  assert.equal(results[1].url, 'https://direct.example.org/post')
  assert.equal(unwrapDdgLink('https://example.com/keep'), 'https://example.com/keep')
})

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

test('page text is extracted without scripts and styles', () => {
  const html = `<!doctype html><html><head><title>Погода в Москве</title>
    <style>.x{color:red}</style><script>alert(1)</script></head>
    <body><h1>Завтра</h1><p>+2 °C, <b>снег</b></p><noscript>нет</noscript></body></html>`
  const page = extractPage(html)
  assert.equal(page.title, 'Погода в Москве')
  assert.match(page.text, /Завтра/)
  assert.match(page.text, /\+2 °C, снег/)
  assert.doesNotMatch(page.text, /alert|color:red|нет js/)
})

test('private and service addresses are rejected', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '192.168.0.5',
    '169.254.169.254',
    '172.16.0.1',
    '::1',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '2002:7f00:1::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
  ]) {
    assert.equal(isAiSearchPrivateAddress(ip), true, ip)
  }
  for (const ip of [
    '8.8.8.8',
    '1.1.1.1',
    '93.184.216.34',
    '2a00:1450:4010::c78',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
  ]) {
    assert.equal(isAiSearchPrivateAddress(ip), false, ip)
  }
})

test('readPage refuses localhost, private IPs and file scheme', async () => {
  assert.equal(await readPage('http://127.0.0.1/secret'), null)
  assert.equal(await readPage('http://169.254.169.254/latest/meta-data'), null)
  assert.equal(await readPage('file:///etc/passwd'), null)
  assert.equal(await readPage('http://localhost:3005/api/health'), null)
})


test('search recovery creates a bounded focused variant from public query words only', () => {
  const variants = timiSearchQueryVariants('Пожалуйста найди мне информацию COF Board сегодня')
  assert.equal(variants.length, 2)
  assert.equal(variants[0], 'информацию COF Board сегодня')
  assert.equal(variants[1], 'COF Board сегодня')
  assert.deepEqual(timiSearchQueryVariants('Фотографии северного сияния', 'images'), ['северного сияния'])
  assert.deepEqual(timiSearchQueryVariants('мой пароль и личные данные'), [])
})

test('missing snippets cannot move another result’s evidence to the wrong URL', () => {
  const ddg = '<a class="result__a" href="https://first.example.org/a">First</a><a class="result__a" href="https://second.example.org/b">Second</a><a class="result__snippet">Second only</a>'
  const bing = '<h2><a href="https://first.example.org/a">First</a></h2><h2><a href="https://second.example.org/b">Second</a></h2><p class="b_lineclamp2">Second only</p>'
  for (const [parser, html] of [[parseDdgHtml, ddg], [parseBingHtml, bing]]) {
    assert.deepEqual(parser(html).map(row => row.snippet), ['', 'Second only'])
  }
})

test('links preserve percent encoding and reject oversize rather than clipping', () => {
  const exact = 'https://example.com/a%2Fb?ref=%2520&long=' + 'x'.repeat(500)
  const relay = '//duckduckgo.com/l/?uddg=' + encodeURIComponent(exact)
  assert.equal(unwrapDdgLink(relay), exact)
  assert.equal(parseDdgHtml('<a class="result__a" href="' + relay + '">Exact</a>')[0].url, exact)
  assert.equal(parseBingHtml('<h2><a href="' + exact + '">Exact</a></h2>')[0].url, exact)
  assert.deepEqual(parseDdgHtml('<a class="result__a" href="https://example.com/' + 'x'.repeat(1600) + '">Oversize</a>'), [])
})

test('unsafe-only search results do not suppress a safe fallback', async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  const calls = []
  globalThis.fetch = async target => {
    const host = new URL(target).hostname
    calls.push(host)
    if(host==='html.duckduckgo.com') return new Response('<a class="result__a" href="http://example.org/a">Unsafe</a>')
    return new Response('<h2><a href="https://example.org/article">Safe fallback</a></h2><p class="b_lineclamp2">Evidence</p>')
  }
  assert.deepEqual((await searchWeb('поиск уникального публичного тестового термина')).map(row=>row.url), ['https://example.org/article'])
  assert.deepEqual(calls, ['html.duckduckgo.com','www.bing.com'])
})
