// Контрактные проверки лендинга /onboarding: порядок секций, строй и стиль
// заголовков, шапка/мобильное меню, копирайт футера и регрессия примитива
// AppButton пропом `href`. Проверяются исходники SFC, а не рантайм.
// Секции #collab и #donate сняты с лендинга по решению владельца и будут
// пересобраны с нуля; их контракты удалены вместе с разметкой.
// UPDATE: #collab пересобрана (Vitrazh-спека, вердикт Brush) — motion-сцена
// «Делайте вместе» между #showcase и #handoff; #donate по-прежнему снята.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// Нормализация переводов строк: часть файлов в рабочем дереве CRLF, regex-разбор
// должен работать одинаково независимо от того, как git их тронул.
const read = async (relativePath) =>
  (await readFile(join(root, relativePath), 'utf8')).replace(/\r\n/g, '\n')

const onboarding = await read('pages/onboarding.vue')
const appButton = await read('components/ui/primitives/AppButton.vue')

// ── Regions ────────────────────────────────────────────────────────────────────
function between(source, startMarker, endMarker, label) {
  const start = source.indexOf(startMarker)
  assert.notEqual(start, -1, `маркер начала не найден: ${label} (${startMarker})`)
  const end = endMarker === null ? source.length : source.indexOf(endMarker, start)
  assert.notEqual(end, -1, `маркер конца не найден: ${label} (${endMarker})`)
  return source.slice(start, end)
}

/** Полное правило CSS по его селектору — с подсчём вложенных блоков. */
function rule(source, selector, label) {
  const at = source.search(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`, 'm'))
  assert.notEqual(at, -1, `${label}: не найдено правило ${selector}`)
  let depth = 0
  for (let i = source.indexOf('{', at); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(at, i + 1)
    }
  }
  assert.fail(`${label}: не закрыто правило ${selector}`)
}

/** Все правила с данным « точным » селектором: базовое + медиа-переопределения. */
function rulesFor(source, selector) {
  const re = new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`, 'gm')
  const out = []
  let m
  while ((m = re.exec(source)) !== null) {
    let depth = 0
    for (let i = source.indexOf('{', m.index); i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      else if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          out.push(source.slice(m.index, i + 1))
          break
        }
      }
    }
  }
  assert.ok(out.length > 0, `не найдено правило ${selector}`)
  return out
}

/** Значения всех деклараций свойства (без комментариев) внутри блока. */
function decls(blockBody, property) {
  const code = blockBody.replace(/\/\/[^\n]*/g, '')
  return [...code.matchAll(new RegExp(`${property}[a-z-]*:\\s*[^;\\n]+`, 'g'))].map((x) => x[0])
}

const templateStart = onboarding.indexOf('<template>')
const template = onboarding.slice(templateStart, onboarding.lastIndexOf('</template>'))
assert.ok(templateStart > 0 && template.length > 0, 'нет блока <template>')
const script = between(onboarding, '<script setup lang="ts">', '</script>', 'script')

/** Открывающий тег элемента, внутри которого встречается `needle`. */
function openingTag(source, needle, label) {
  const at = source.indexOf(needle)
  assert.notEqual(at, -1, `${label}: не найден якорь "${needle}"`)
  const open = source.lastIndexOf('<', at)
  const close = source.indexOf('>', at)
  assert.notEqual(open, -1, `${label}: не найден начала тега`)
  assert.notEqual(close, -1, `${label}: не найден конец тега`)
  return source.slice(open, close + 1)
}

/** Поддерево <div>-элемента, начинающегося с `needle` (счёт вложенности div). */
function divSubtree(source, needle, label) {
  const tagStart = source.indexOf(needle)
  assert.notEqual(tagStart, -1, `${label}: не найден "${needle}"`)
  let depth = 0
  const scanner = /<div\b|<\/div>/g
  scanner.lastIndex = tagStart
  let m
  while ((m = scanner.exec(source)) !== null) {
    depth += m[0] === '</div>' ? -1 : 1
    if (depth === 0) return source.slice(tagStart, scanner.lastIndex)
  }
  assert.fail(`${label}: не удалось найти закрывающий </div>`)
}

// Тексты для сверки: исходник перенесён на строки вёрстки, поэтому регэксп по
// копии пишется по «свёрнутому» варианту, где любой whitespace — один пробел.
const oneLine = (source) => source.replace(/\s+/g, ' ')

// ── 1. Порядок секций ──────────────────────────────────────────────────────────
test('последовательность секций лендинга зафиксирована целиком', () => {
  const ids = [...template.matchAll(/<section\b[^>]*\bid="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual(ids, ['top', 'flow', 'rule', 'showcase', 'collab', 'handoff'],
    'любая новая секция ломает согласованный порядок лендинга')

  const handoff = template.indexOf('<section id="handoff"')
  assert.notEqual(handoff, -1, 'нет маркера <section id="handoff"')
  const mainEnd = template.indexOf('</main>')
  assert.notEqual(mainEnd, -1, 'нет маркера </main>')
  // Между #handoff и </main> не должно появляться третья секция.
  assert.doesNotMatch(template.slice(handoff + 1, mainEnd), /<section\b/,
    'после #handoff и до футера секций быть не должно')
})

test('копирайт футера — вторичный текст, а не muted', () => {
  // --color-text-muted на фоне страницы давал 2,96–3,99:1 в тёмной теме;
  // secondary держит 5,29:1 (тёмная) и 8,13:1 (светлая). Возврат к muted
  // обязан ронять контракт, а не только e2e-аудит.
  const footerRule = rule(onboarding, '.footer__copy', 'копирайт футера')
  assert.match(footerRule, /color:\s*var\(--color-text-secondary\)/)
  assert.doesNotMatch(footerRule, /color:\s*var\(--color-text-muted\)/)
})

// ── 2. Порядок регистрации хвоста (регрессия BLOCKER) ──────────────────────────
test('регрессия BLOCKER: вызов registerTailReveals стоит ниже последнего pin в файле', () => {
  // Смещение −1620 px возвращаются молча, стоит перенести вызов хвоста на строку
  // выше регистрации пина `#showcase`: start/end хвостовых триггеров посчитались
  // бы по документу без pin-spacing заглушки. Проверка по номерам строк всего
  // файла — именно того исходника, который исполняется в браузере.
  const lines = onboarding.split('\n')
  const lineOf = (re, label) => {
    const idx = lines.findIndex((l) => re.test(l))
    assert.notEqual(idx, -1, `${label}: не найдено в pages/onboarding.vue`)
    return idx + 1
  }
  const lastPinLine = lines.reduce((acc, l, i) => (/\bpin:\s*true\b/.test(l) ? i + 1 : acc), 0)
  assert.ok(lastPinLine > 0, 'в файле обязан остаться хотя бы один pin: true')
  const defineLine = lineOf(/registerTailReveals = \(\) => \{/, 'объявление хвоста')
  const callLine = lineOf(/registerTailReveals\?\.\(\)/, 'вызов хвоста')

  assert.ok(defineLine < callLine,
    `хвост объявлен на ${defineLine}, а вызван на ${callLine}: объявление должно предшествовать вызову`)
  assert.ok(callLine > lastPinLine,
    `BLOCKER-регрессия: вызов хвоста на ${callLine} стоит не ниже последнего pin: true (${lastPinLine}) — ` +
    'start/end хвоста снова посчитаются по укороченному документу (смещение ~−1620 px)')
})

// ── 3. Регрессия примитива AppButton ───────────────────────────────────────────
test('AppButton без href рендерит тот же <button> с тем же набором атрибутов', () => {
  assert.match(appButton, /:is="href \? 'a' : 'button'"/, 'развилка element kind по href')
  assert.match(appButton, /:type="href \? undefined : type"/,
    'type обязан уходить только в <button> (по умолчанию "button")')
  assert.match(appButton, /:disabled="href \? undefined : isDisabled"/,
    'нативный disabled обязан уходить только в <button>')
  assert.match(appButton, /const props = withDefaults\(\s*defineProps<\{[\s\S]*?type\?: 'button' \| 'submit' \| 'reset'/,
    'проп type сохранён с дефолтом button')
  assert.match(appButton, /type: 'button',/, 'дефолт type === button')
  assert.match(appButton, /href: undefined,/, 'href по умолчанию undefined — прежний путь рендера')
  // прежнее состояние-маркеры
  assert.match(appButton, /:aria-busy="loading \|\| undefined"/)
  assert.match(appButton, /:data-disabled="isDisabled \? '' : undefined"/)
  assert.match(appButton, /:data-loading="loading \? '' : undefined"/)
  assert.match(appButton, /const isDisabled = computed\(\(\) => props\.disabled \|\| props\.loading\)/)
})

test('AppButton сохраняет touch-target bump, focus-visible и disabled-стили', () => {
  const coarse = rule(appButton, '@media (pointer: coarse), (max-width: 767px)', 'touch bump')
  assert.match(coarse, /\.size-md:not\(\.variant-link\),\s*\.size-sm:not\(\.variant-link\)\s*{\s*min-height:\s*var\(--space-11\)/,
    'на coarse/мобильной ширине контрол поднимается до 44px')
  assert.match(coarse, /\.icon\s*\{[\s\S]*?inline-size:\s*var\(--space-11\)/,
    'иконочный вариант тоже получает 44px')
  assert.match(appButton, /&:focus-visible\s*\{[\s\S]*?outline:\s*2px solid/)
  assert.match(appButton, /&:disabled,\s*&\[data-disabled\]\s*\{[\s\S]*?opacity:\s*0\.45/)
  assert.match(appButton, /&\[data-loading\]\s*\{\s*cursor:\s*wait/)
  assert.match(appButton, /@media \(hover: hover\) and \(pointer: fine\)/,
    'hover остаётся под hover:hover/pointer:fine')
})

test('ссылочный вариант AppButton не теряет визуальные состояния', () => {
  // `<a>` не поддерживает disabled: примитив оставляет data-маркеры, чтобы
  // стиль выключенного состояния продолжал работать.
  assert.match(appButton, /\['data-disabled'\]|&:disabled,/)
  assert.match(appButton, /text-decoration:\s*none/, 'ссылка не должна подчёркиваться')
  assert.match(appButton, /\.app-button\s*\{[\s\S]*?cursor:\s*pointer/,
    'у ссылки-кнопки курсор остаётся указателем')
  const variant = rule(appButton, '.variant-primary', '.variant-primary')
  assert.match(variant, /background:\s*var\(--color-accent\)/)
})

// ── 4. Шапка и мобильное меню ──────────────────────────────────────────────────
test('слово «желание» ушло из текстов лендинга целиком', () => {
  assert.doesNotMatch(onboarding.toLowerCase(), /желани/,
    'ни «желание», ни его падежные формы не должны возвращаться в копию или комментарии')
})

test('шапка — фиксированное стекло: rest 22%, на скролле 85% в обеих темах, тёмная с brightness', () => {
  const nav = rule(onboarding, '.nav', 'шапка')
  assert.match(nav, /position:\s*fixed/,
    'без fixed backdrop-filter не захватывает контент и стекло не читается')
  assert.match(nav, /-webkit-backdrop-filter:\s*var\(--nav-glass-filter\)/)
  assert.match(nav, /backdrop-filter:\s*var\(--nav-glass-filter\)/,
    'размытие — через локальную ручку темы')
  assert.match(nav, /background:\s*color-mix\(in srgb, var\(--color-bg\) 22%, transparent\)/,
    'в покое заливка прозрачная: видно размытый контент под шапкой')
  assert.match(nav, /&\.is-scrolled\s*\{[\s\S]*?background:\s*color-mix\(in srgb, var\(--color-bg\) 85%, transparent\)/,
    'на скролле светлая заливка плотнеет до 85%: шапка держит читаемость бренда и кнопок на любом кадре')
  assert.match(nav, /background var\(--duration-fast\) var\(--ease-standard\)/,
    'плотность меняется по --duration-fast: стекло «схлопывается» сразу, а не тянется')

  const darkNav = rule(onboarding, 'html:not(.light-theme) .nav', 'тёмная шапка')
  assert.match(darkNav, /--nav-glass-filter:\s*var\(--glass-filter\)\s*brightness\(0\.72\)/,
    'в тёмной теме backdrop гасится brightness(0.72)')
  assert.match(darkNav, /&\.is-scrolled\s*\{[\s\S]*?background:\s*color-mix\(in srgb, var\(--color-bg\) 85%, transparent\)/,
    'тёмная заливка на скролле — те же 85%: brightness остаётся страховкой от светлого кадра под шапкой')
})

test('мобильная панель прижата к шапке и держит только две кнопки входа', () => {
  const panel = rule(onboarding, '.nav__panel', 'панель меню')
  assert.match(panel, /position:\s*absolute/)
  assert.match(panel, /inset-block-start:\s*100%/,
    'панель начинается ровно на нижней кромке шапки — щели нет')
  assert.match(panel, /border-block-start:\s*none/, 'верхняя граница не рисует зазор')
  assert.match(panel, /border-start-start-radius:\s*0/)
  assert.match(panel, /border-start-end-radius:\s*0/,
    'верхние углы прямые: панель визуально продолжает шапку')
  assert.match(panel, /background:\s*var\(--color-surface-1\)/,
    'панель непрозрачная, чтобы подписи кнопок читались на любом фоне')

  // Панель — только вход и демо. Своих ссылок на разделы в шапке нет: навигация
  // по лендингу живёт в самой странице, а шапка остаётся одной парой действий.
  const panelMarkup = oneLine(divSubtree(template, 'id="landing-menu"', 'панель меню'))
  const buttons = [...panelMarkup.matchAll(
    /<AppButton variant="(\w+)" type="button" @click="(\w+)">([^<]+)<\/AppButton>/g
  )].map((m) => ({ variant: m[1], action: m[2], label: m[3].trim() }))
  assert.deepEqual(buttons, [
    { variant: 'secondary', action: 'goToAuth', label: 'Войти' },
    { variant: 'primary', action: 'startDemo', label: 'Попробовать демо' },
  ], 'панель держит ровно две кнопки входа')

  const header = oneLine(between(template, '<header class="nav"', '</header>', 'шапка'))
  assert.deepEqual([...header.matchAll(/<a class="([\w_]+)"/g)].map((m) => m[1]), ['nav__brand'],
    'единственная ссылка шапки — бренд наверх; навигации по разделам в ней нет')

  const burger = openingTag(template, 'class="nav__burger"', 'бургер')
  assert.match(burger, /:aria-expanded="menuOpen"/, 'состояние меню объявлено')
  assert.match(burger, /aria-controls="landing-menu"/, 'бургер связан с панелью')
  assert.match(burger, /:aria-label="menuOpen \? 'Закрыть меню' : 'Открыть меню'"/,
    'имя кнопки меняется вместе с состоянием')
})

// ── 5. Строй заголовков ────────────────────────────────────────────────────────
// Заголовки секций читаются одним набором: назывная фраза без точки, короткая
// строка. Точка у одного из заголовков и перечисление глаголов у другого ломали
// единый ритм — тест не даёт этому вернуться незаметно.
test('заголовки секций — назывные, короткие и без точки', () => {
  // Класс заголовка теперь составной: BEM-класс секции + общий .section-title.
  const titles = [...template.matchAll(
    /<h2\b[^>]*\bclass="[^"]*\b(\w+)__title\b[^"]*"[^>]*>([^<]*)<\/h2>/g
  )].map((m) => ({ cls: `${m[1]}__title`, text: oneLine(m[2]).trim() }))

  assert.deepEqual(titles, [
    { cls: 'flow__title', text: 'Этапы и задачи внутри цели' },
    { cls: 'rule__title', text: 'Три слота и архив' },
    { cls: 'showcase__title', text: 'Аналитика прогресса' },
    { cls: 'collab__title', text: 'Делайте вместе' },
    { cls: 'handoff__title', text: 'Планируйте по-крупному' },
  ], 'пять заголовков стоят в утверждённой редакции')

  assert.equal(titles.length, 5, 'на лендинге ровно пять заголовков секций')
  for (const { cls, text } of titles) {
    assert.doesNotMatch(text, /[.,;:]$/, `${cls}: заголовок дисплей-класса не заканчивается точкой`)
    assert.ok(text.length <= 32, `${cls}: ${text.length} символов — длиннее строки, начнёт переноситься`)
    // Граница `\b` кириллицу словом не считает, поэтому притяжательное ищется
    // просто как подстрока: в заголовках места «ваш/твой» быть не должно.
    assert.doesNotMatch(text, /ваш|твой|наш/iu, `${cls}: притяжательное убрано из заголовков`)
  }

  // Единственное повелительное в наборе — мостик к CTA пятой секции; герой и
  // остальные остаются назывными.
  const imperatives = titles.filter(({ text }) => /^(Планируйте|Пригласите|Создайте|Откройте|Ведите) /u.test(text))
  assert.deepEqual(imperatives.map((t) => t.cls), ['handoff__title'],
    'повелительное осталось ровно одно — заголовок секции про большой экран')

  // Герой — слоган из двух строк; его формула не дублируется в первом разделе.
  const heroLines = [...template.matchAll(/<span class="hero__line-inner">([^<]+)<\/span>/g)]
    .map((m) => oneLine(m[1]).trim())
  assert.deepEqual(heroLines, ['От цели', 'до плана на доске'],
    'герой идёт двумя строками, как задано')
  assert.ok(!titles.some(({ text }) => /^От .*(к|до) /.test(text)),
    'ни один заголовок секции не повторяет формулу героя «от … до/к …»')
})

// ── 6. Единый стиль секционных заголовков ─────────────────────────────────────
// Утверждённое решение владельца: все h2 читаются одним рецептом и стоят на
// оси экрана — как заголовок hero. Полная ширина шелла, без искусственных
// потолков ширины и балансировки переносов. Рецепт заперт в общем классе
// .section-title; локальные копии типографики запрещены.
test('секционные заголовки читаются одним общим стилем', () => {
  const sectionTitle = rule(onboarding, '.section-title', '.section-title')
  assert.match(sectionTitle, /font-size:\s*var\(--heading-display\)/, 'крупный — по дисплейной шкале')
  assert.match(sectionTitle, /text-transform:\s*uppercase/, 'капс единой шкалы')
  assert.match(sectionTitle, /text-align:\s*center/, 'строка на оси экрана')
  assert.match(sectionTitle, /justify-self:\s*stretch/, 'полная ширина шелла — центр честный, не за счёт авто-полей')
  assert.doesNotMatch(sectionTitle, /max-inline-size/, 'без искусственных потолков ширины')
  assert.doesNotMatch(sectionTitle, /text-wrap:\s*balance/, 'без балансировки переносов')
  assert.doesNotMatch(sectionTitle, /margin-inline:\s*auto/, 'авто-поля вместо растяжения запрещены')

  const sections = ['flow', 'rule', 'showcase', 'handoff']
  for (const sec of sections) {
    assert.match(template,
      new RegExp(`<h2\\b[^>]*class="[^"]*\\b${sec}__title\\b[^"]*\\bsection-title[^"]*"`),
      `${sec}__title: заголовок несёт общий класс .section-title рядом с BEM-классом`)
    assert.doesNotMatch(onboarding, new RegExp(`^\\s*\\.${sec}__title\\s*\\{`, 'm'),
      `${sec}__title: локальная копия рецепта удалена — вместо правил один класс`)
  }

  // Центром заголовка владеет один общий класс. Родители-обёртки не имеют
  // права ни центрировать ребёнка (justify-items), ни задавать свой
  // text-align — иначе у заголовка появляется второй источник выравнивания.
  for (const selector of ['.showcase__intro', '.handoff__head']) {
    const introRule = rule(onboarding, selector, selector)
    assert.doesNotMatch(introRule, /justify-items:\s*center/, `${selector}: не центрит ребёнка по горизонтали`)
    assert.doesNotMatch(introRule, /text-align:\s*center/, `${selector}: не центрит текст`)
  }
  const handoffInner = rule(onboarding, '.handoff__inner', '.handoff__inner')
  assert.doesNotMatch(handoffInner, /justify-items:\s*center/,
    '.handoff__inner: центр рамок держит их margin-inline: auto, а не сетка')
  const showcaseInner = rule(onboarding, '.showcase__inner', '.showcase__inner')
  assert.doesNotMatch(showcaseInner, /justify-items:\s*center/,
    '.showcase__inner: стол карточек центрует собственный margin-inline: auto')

  // Вертикальный шаг секций — общий ритм (.landing задаёт --section-pad-block
  // и --section-gap): локальные паддинги и шаги секций и их inner-сеток
  // выровнены по нему, ступенька padding-block-start у .flow__inner удалена.
  const flowInner = rule(onboarding, '.flow__inner', '.flow__inner')
  assert.doesNotMatch(flowInner, /padding-block-start/,
    'шаг перед заголовком даёт общий ритм секций, локальная ступенька запрещена')
})

// ── 6b. Описания под секционными заголовками ─────────────────────────────────
// Решение владельца: пояснение остаётся только у hero, у контентных секций
// под заголовком текста нет. Снятые лиды возвращаются молча — их не держит ни
// разметка, ни CSS, поэтому оба факта заперты здесь.
test('описание под заголовком есть только у hero', () => {
  assert.match(template, /<p class="hero__lead"/, 'hero-лид на месте')

  for (const cls of ['showcase__lead', 'handoff__lead', 'flow__lead', 'rule__lead', 'collab__lead']) {
    assert.doesNotMatch(template, new RegExp(cls), `.<${cls}>: разметка удалена`)
    assert.doesNotMatch(onboarding, new RegExp(`^\\s*\\.${cls}\\s*\\{`, 'm'),
      `.${cls}: правило удалено — мёртвого CSS не остаётся`)
  }
})

// ── 7. Единый ритм и общее свечение секций ────────────────────────────────────
// Решение владельца: вертикальный ритм контентных секций живёт в двух
// переменных на .landing, а подсветка — в одном общем классе. Локальные
// копии (свой padding-block/gap у секции, отдельный класс свечения)
// возвращаются молча, если их не держит контракт.
test('ритм секций идёт из общих переменных, а не из локальных значений', () => {
  const landing = rule(onboarding, '.landing', '.landing')
  assert.match(landing, /--section-pad-block:\s*clamp\(/,
    '.landing обязан задавать переменную вертикального паддинга секций')
  assert.match(landing, /--section-gap:\s*var\(--space-\d+\)/,
    '.landing обязан задавать переменную шага сетки секций из шкалы отступов')

  const sections = ['.flow', '.rule', '.showcase', '.handoff']
  for (const sel of sections) {
    for (const body of rulesFor(onboarding, sel)) {
      for (const decl of decls(body, 'padding-block')) {
        assert.match(decl, /var\(--section-pad-block\)/,
          `${sel}: паддинг секции берётся из общего ритма, локальное значение запрещено`)
      }
    }
    const inner = rule(onboarding, `${sel}__inner`, `${sel}__inner`)
    for (const decl of decls(inner, 'gap')) {
      assert.match(decl, /var\(--section-gap\)/,
        `${sel}__inner: шаг сетки — общий ритм (или его calc-вариант), не локальное значение`)
    }
    assert.doesNotMatch(inner, /padding-block-start:\s*var\(--space-\d+\)/,
      `${sel}__inner: локальная ступенька сверху запрещена`)
  }
})

test('свечение носит только #handoff, остальным секциям оно не назначено', () => {
  // Решение владельца (2026-11-02): приём хиро не разносят по секциям без
  // явного запроса. #flow/#rule/#showcase остаются на фоне страницы.
  for (const id of ['flow', 'rule', 'showcase', 'handoff']) {
    assert.ok(template.includes(`<section id="${id}"`), `нет секции #${id}`)
  }
  const glowHosts = [...template.matchAll(/<span class="section-glow([^"]*)"/g)]
  assert.equal(glowHosts.length, 1, 'ровно одна секция несёт носитель подсветки')
  assert.ok(glowHosts[0][1].includes('--canvas'),
    'носителем остаётся живой холст #handoff — тот же шейдер, что у hero')
  assert.doesNotMatch(template, /section-glow--wave/,
    'CSS-волна с других секций снята и обратно без запроса не возвращается')
  assert.doesNotMatch(onboarding, /\.section-glow--wave\s*\{/,
    'правило CSS-волны удалено вместе с разметкой')

  // Геометрия свечения определена один раз — общим классом, а не копией в секции.
  const glow = rule(onboarding, '.section-glow', '.section-glow')
  assert.match(glow, /inset-block-end:\s*0/, 'полоса прижата к нижнему краю секции')
  assert.match(glow, /z-index:\s*-1/, 'свечение уходит под контент сцены')
  assert.doesNotMatch(onboarding, /\.handoff__glow\s*\{/,
    'локального класса свечения #handoff нет — геометрия живёт в .section-glow')

  // Точечные сетки сцен — единственная текстура средних секций, и она на месте.
  for (const sel of ['.flow__rail', '.rule__board', '.showcase__table']) {
    const body = rulesFor(onboarding, `${sel}::before`).join('')
    assert.match(body, /background-size:\s*20px 20px/, `${sel}: точечная сетка цела`)
  }

  // Reduced-motion: живые холсты hero и #handoff остаются статичным кадром.
  const reduce = between(onboarding, '@media (prefers-reduced-motion: reduce)',
    '\n// ── Секция «два устройства»', 'блок reduced-motion')
  assert.match(reduce, /\.hero__canvas\s*\{\s*transition:\s*none/, 'hero-холст не мигает transition-ом')
  assert.match(reduce, /\.handoff__canvas\s*\{\s*transition:\s*none/, 'canvas #handoff не мигает transition-ом')
})

// Стол аналитики пинится всей семёркой карточек: три первые (activity, session,
// heat) летят в таймлайне на 0.03/0.16/0.29. Вырезать их — значит показать
// пользователю пустой стол в начале пина; регрессия заперта здесь.
test('пин #showcase анимирует все семь карточек, а не только хвост', () => {
  const pinned = between(onboarding,
    "matchMediaController.add('(min-width: 1101px) and (min-height: 813px)'",
    'matchMediaController.add(\'(max-width: 1100px)\'' , 'пин #showcase')
  const cards = [...pinned.matchAll(/\[data-showcase-card="(\w+)"\]/g)].map((m) => m[1])
  assert.deepEqual(cards, ['activity', 'session', 'heat', 'habits', 'modes', 'hours', 'tags'],
    'карточки прилетают по одна в общем порядке, все семь')
  const starts = [...pinned.matchAll(/data-showcase-card="(\w+)"\]',[\s\S]*?\n\s*(0\.\d+),/g)]
    .map((m) => `${m[1]}=${m[2]}`)
  assert.deepEqual(starts, [
    'activity=0.03', 'session=0.16', 'heat=0.29', 'habits=0.42',
    'modes=0.55', 'hours=0.67', 'tags=0.79',
  ], 'тайминги полёта не съезжают: карточки кладутся по очереди')
})
