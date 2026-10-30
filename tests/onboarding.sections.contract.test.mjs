// Контрактные проверки двух переделанных секций лендинга (#collab, #donate) и
// расширения примитива AppButton пропом `href`. Проверяются исходники SFC, а
// не рантайм: решение зафиксировано в разметке/скрипте/стилях, и тест должен
// упасть, если кто-то вернёт в секции цену, подписку, «ранний доступ», живые
// контролы внутри декоративной доски, CSS-нарисованную мини-доску вместо
// реальных кадров, усечёт крипто-адрес или подменит реквизиты доната.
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
const demoSeed = await read('utils/demoSeed.ts')
const accentColors = await read('utils/accentColors.ts')
const presenceLayer = await read('components/branch/BoardPresenceLayer.vue')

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

const templateStart = onboarding.indexOf('<template>')
const template = onboarding.slice(templateStart, onboarding.lastIndexOf('</template>'))
assert.ok(templateStart > 0 && template.length > 0, 'нет блока <template>')
const script = between(onboarding, '<script setup lang="ts">', '</script>', 'script')
const newStyles = between(onboarding, '\n.collab {', '</style>', 'стили новых секций')
// Регионы берём по разделителям «// ── », а не по точному тексту комментария:
// редакция формулировок в комментариях не должна ронять контракт. Запрет
// hover/focus/pointer действует только на декорацию доски — в #donate живут
// интерактивные контролы, им focus-состояния обязательны.
const collabStylesStart = onboarding.indexOf('\n.collab {')
assert.notEqual(collabStylesStart, -1, 'маркер начала не найден: стили #collab (\n.collab {)')
const donateStylesStart = onboarding.indexOf('\n// ── ', collabStylesStart)
assert.notEqual(donateStylesStart, -1, 'между стилями #collab и #donate нет разделителя секции')
const collabStyles = onboarding.slice(collabStylesStart, donateStylesStart)
const donateStyles = between(
  onboarding,
  '\n.donate {',
  '</style>',
  'стили #donate'
)

/** Разметка секции по её id — от открывающего <section> до закрывающего </section>. */
function sectionMarkup(id) {
  const start = template.indexOf(`<section id="${id}"`)
  assert.notEqual(start, -1, `секция #${id} отсутствует на лендинге`)
  const end = template.indexOf('</section>', start)
  assert.notEqual(end, -1, `секция #${id} не закрыта`)
  return template.slice(start, end + '</section>'.length)
}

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

/**
 * Все блоки `scrollTrigger: { ... }` в исходнике — со съёмом вложенных фигурных
 * скобок (regex `[^}]*` обрезал бы блок на первом вложенном `{`, поэтому
 * «пауза рядом с инвалидацией» проверяется по полному блоку, а не по префиксу).
 */
function scrollTriggerBlocks(source) {
  const blocks = []
  const anchor = /scrollTrigger:\s*\{/g
  let m
  while ((m = anchor.exec(source)) !== null) {
    let depth = 0
    for (let i = anchor.lastIndex - 1; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      else if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          blocks.push({ at: m.index, text: source.slice(m.index, i + 1) })
          break
        }
      }
    }
  }
  return blocks
}

const collabMarkup = sectionMarkup('collab')
const donateMarkup = sectionMarkup('donate')
// Тексты секций живут и в разметке, и в данных скрипта (пункты, роли, копир).
// Регион данных — от collabPoints до первого onMounted.
const newSectionData = between(script, 'const collabPoints', '\nonMounted', 'данные новых секций')
const newSectionsText = collabMarkup + donateMarkup + newSectionData
const frameNeedle = '<div class="hero-shot collab__frame"'
const boardSubtree = divSubtree(collabMarkup, frameNeedle, 'кадр доски')
const boardOpen = openingTag(collabMarkup, frameNeedle, 'открывающий тег кадра доски')

// GSAP-код новых секций: от запроса `.collab` до закрытия no-preference-условия.
const noPrefAt = script.indexOf("matchMediaController.add('(prefers-reduced-motion: no-preference)'")
assert.notEqual(noPrefAt, -1, 'нет условия (prefers-reduced-motion: no-preference)')
const closer = /\n  \}\)\n/.exec(script.slice(noPrefAt))
assert.ok(closer, 'не найден конец no-preference-условия')
const noPrefEnd = noPrefAt + closer.index
const newGsapStart = script.indexOf("root.querySelector<HTMLElement>('.collab')")
assert.notEqual(newGsapStart, -1, 'нет GSAP-кода шестой/седьмой секций')
const newGsap = script.slice(newGsapStart, noPrefEnd)

// Тело отложенного вызова хвоста — все reveal-триггеры хвостовой части страницы
// (пятая/шестая/седьмая секции + сцена доски). Именно на нём проверяются
// правила инвалидации: секции #flow/#rule к хвосту не относятся.
const tailAt = script.indexOf('registerTailReveals = () => {')
assert.notEqual(tailAt, -1, 'нет тела registerTailReveals')
const tailGsap = script.slice(tailAt, noPrefEnd)

// ── 1. Порядок секций ──────────────────────────────────────────────────────────
test('новые секции идут после #handoff и в правильном порядке до футера', () => {
  const at = (needle) => {
    const i = template.indexOf(needle)
    assert.notEqual(i, -1, `нет маркера ${needle}`)
    return i
  }
  const handoff = at('<section id="handoff"')
  const collab = at('<section id="collab"')
  const donate = at('<section id="donate"')
  const mainEnd = at('</main>')
  const footer = at('<footer')

  assert.ok(handoff < collab, '#collab должна идти после #handoff')
  assert.ok(collab < donate, '#donate должна идти после #collab')
  assert.ok(donate < mainEnd, 'обе секции должны быть внутри <main>')
  assert.ok(mainEnd < footer, 'футер идёт после </main>')
  // Между #donate и </main> не должно появляться третья секция.
  assert.doesNotMatch(template.slice(donate + 1, mainEnd), /<section\b/,
    'после #donate и до футера секций быть не должно')
})

test('последовательность секций лендинга зафиксирована целиком', () => {
  const ids = [...template.matchAll(/<section\b[^>]*\bid="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual(ids, ['top', 'flow', 'rule', 'showcase', 'handoff', 'collab', 'donate'],
    'любая новая секция до #donate ломает согласованный порядок лендинга')
})

test('секции используют маркеры раскрытия, ожидаемые GSAP-кодом', () => {
  assert.match(collabMarkup, /data-collab-reveal/)
  assert.match(donateMarkup, /data-donate-reveal/)
  // Ни один reveal-маркер не должен остаться без анимации и наоборот.
  const revealCount = (collabMarkup.match(/data-collab-reveal/g) ?? []).length
  assert.ok(revealCount >= 3, `в #collab должно быть несколько reveal-узлов, найдено ${revealCount}`)
  assert.equal(
    (script.match(/\[data-collab-reveal\]/g) ?? []).length > 0,
    true,
    'GSAP должен анимировать [data-collab-reveal]'
  )
  assert.match(script, /gsap\.from\('\[data-donate-reveal\]'/)
})

// ── 2. Политика текста в #donate ───────────────────────────────────────────────
test('в #donate нет цен, подписки и упоминаний тарифов', () => {
  assert.doesNotMatch(newSectionsText, /подписк/i, 'упоминание подписки')
  assert.doesNotMatch(newSectionsText, /subscription/i, 'упоминание subscription')
  assert.doesNotMatch(newSectionsText, /robokassa/i, 'упоминание Robokassa')
  assert.doesNotMatch(newSectionsText, /Pro\b|\bpro\b/, 'упоминание Pro-тарифа')
  assert.doesNotMatch(newSectionsText, /тариф|прайс|цен[аыуе]\b|стоимость|оплат[аыуе]\s*\d/i,
    'ценообразование в секции доната')
  assert.doesNotMatch(newSectionsText, /\d[\d\s.,]*(₽|руб|€|\$|usd|грн|тенге)/i,
    'денежная сумма в секции доната')
})

test('в #donate нет исторических обещаний про ранний доступ, бейджи и подарки', () => {
  assert.doesNotMatch(newSectionsText, /ранн[ийееюой]\s+доступ|ранн[ийееюой]+\s+доступ/i,
    'обещание раннего доступа')
  assert.doesNotMatch(newSectionsText, /бейдж/i, 'обещание бейджа')
  assert.doesNotMatch(newSectionsText, /в подарок|подарочн/i, 'обещание подарка')
  assert.doesNotMatch(newSectionsText, /приоритетн[ыйаяе]|приоритет в поддержку/i,
    'обещание приоритетной поддержки за донат')
  // Позитивный замок редакции: донат ничего не открывает.
  assert.match(donateMarkup, /донат\s+[^.]*ничего\s+не\s+открывает/i,
    'дисклеймер «донат ничего не открывает» обязан оставаться в секции')
  assert.match(donateMarkup, /функции\s+и\s+доступ/i,
    'дисклеймер должен объяснять, что доступ от доната не меняется')
})

// ── 3. CloudTips-ссылка ────────────────────────────────────────────────────────
test('адрес USDT и ссылка CloudTips зафиксированы дословно', () => {
  assert.match(script, /const\s+donateUrl\s*=\s*'https:\/\/pay\.cloudtips\.ru\/p\/f36fd8ac'/)
  assert.match(script, /const\s+usdtTrc20Address\s*=\s*'TXjoHFudFFQT6hXSqb55xz5W2KQUAAbnF8'/)
  assert.match(donateMarkup, /:href="donateUrl"/, 'CTA должна брать адрес из donateUrl')
})

test('CTA CloudTips — ссылка с target=_blank только вместе с rel=noopener noreferrer', () => {
  const cta = openingTag(donateMarkup, 'class="donate__cta"', 'CTA доната')
  assert.match(cta, /target="_blank"/)
  const rel = /rel="([^"]*)"/.exec(cta)
  assert.ok(rel, 'у CTA нет rel-атрибута')
  const tokens = rel[1].split(/\s+/)
  assert.ok(tokens.includes('noopener'), `rel должен включать noopener, получено "${rel[1]}"`)
  assert.ok(tokens.includes('noreferrer'), `rel должен включать noreferrer, получено "${rel[1]}"`)
  assert.match(cta, /:href="donateUrl"/)
  assert.match(cta, /aria-label="[^"]*новой вкладке[^"]*"/i,
    'ссылка обязана предупреждать об открытии в новой вкладке')
})

test('любая target=_blank внутри новых секций несёт rel=noopener', () => {
  for (const markup of [collabMarkup, donateMarkup]) {
    const tags = markup.match(/<[a-zA-Z][^>]*\btarget="_blank"[^>]*>/g) ?? []
    for (const tag of tags) {
      const rel = /rel="([^"]*)"/.exec(tag)
      assert.ok(rel && rel[1].includes('noopener'),
        `тег с target="_blank" без rel=noopener: ${tag.replace(/\s+/g, ' ').slice(0, 120)}`)
    }
  }
})

// ── 4. Кадр доски: реальные снимки в hero-шелле, декорация инертна ─────────────
test('доска — реальные кадры в шелле .hero-shot, а не CSS-миниатюра', () => {
  // Тот же_frame, что у hero: класс hero-shot на самом кадре.
  assert.match(boardOpen, /class="hero-shot collab__frame"/,
    'кадр доски обязан использовать шелл hero-shot')
  const heroShot = rule(onboarding, '.hero-shot', 'правило .hero-shot')
  assert.match(heroShot, /@include\s+nest-shell\(var\(--radius-lg\),\s*var\(--space-2\)\)/)
  assert.match(heroShot, /overflow:\s*hidden/)
  assert.match(heroShot, /border:\s*1px solid color-mix\(in srgb, var\(--color-text-primary\) 13%, transparent\)/)
  assert.match(heroShot, /background:\s*var\(--color-surface-1\)/)
  assert.match(heroShot, /box-shadow:\s*var\(--shadow-md\)/)
  assert.match(heroShot, /img\s*\{[\s\S]*?@include\s+nest-item/)

  // Два настоящих снимка 1440×900: базовый кадр A с осмысленным alt, кадр B —
  // накладка, скрытая от ассистивных технологий.
  assert.doesNotMatch(collabStyles, /\.collab__board\s*\{/, 'CSS-рисованная мини-доска запрещена')
  assert.match(collabMarkup, /src="\/images\/onboarding\/collab-board-a\.jpg"/)
  assert.match(collabMarkup, /src="\/images\/onboarding\/collab-board-b\.jpg"/)
  const shotA = openingTag(collabMarkup, 'collab-board-a.jpg', 'кадр A')
  assert.match(shotA, /alt="Доска COF Board[^"]*Восстановление[^"]*"/,
    'у базового кадра обязано быть настоящее описание')
  assert.match(shotA, /width="1440"/)
  assert.match(shotA, /height="900"/)
  const shotB = openingTag(collabMarkup, 'collab-board-b.jpg', 'кадр B')
  assert.match(shotB, /alt=""/, 'кадр B — декорация, пустой alt')
  assert.match(shotB, /aria-hidden="true"/)
  assert.match(shotB, /data-collab-shot="b"/)
})

test('кадр доски объявлен декорацией и не содержит контролов', () => {
  assert.match(boardOpen, /aria-hidden="true"/, 'доска обязана быть aria-hidden')
  assert.doesNotMatch(boardOpen, /aria-label/, 'у aria-hidden-доски не должно своего aria-label')

  assert.doesNotMatch(boardSubtree, /<AppButton/, 'внутри декоративной доски не должно быть AppButton')
  assert.doesNotMatch(boardSubtree, /<a[\s>]/, 'внутри декоративной доски не должно ссылок')
  assert.doesNotMatch(boardSubtree, /href=|@click|tabindex|role="button"/,
    'внутри декоративной доски не должно интерактивных атрибутов')
  // Второго описания при одном кадре быть не должно: дубль .collab__board-desc
  // удалён из разметки и стилей. Подписи под кадром тоже больше нет — экран
  // секции читают по заголовку и пунктам, кадр остаётся декорацией.
  assert.doesNotMatch(collabMarkup, /collab__board-desc/,
    'дубль описания доски запрещён')
  assert.doesNotMatch(collabStyles, /\.collab__board-desc/,
    'стили удалённого дубля описания не должны возвращаться')
})

test('стили кадра: pointer-events сняты, hover/focus-состояний в #collab нет', () => {
  const frameRule = rule(collabStyles, '.collab__frame', 'правило .collab__frame')
  assert.match(frameRule, /pointer-events:\s*none/, '.collab__frame обязана быть pointer-events: none')

  assert.doesNotMatch(collabStyles, /:hover/, 'в стилях #collab не должно hover-состояний')
  assert.doesNotMatch(collabStyles, /:focus(-visible)?\b/, 'в стилях #collab не должно focus-стилей')
  assert.doesNotMatch(collabStyles, /cursor:\s*pointer/, 'в стилях #collab не должно курсора-указателя')
  assert.doesNotMatch(collabStyles, /transition:/, 'в стилях #collab не должно CSS-переходов — движением правит GSAP')
})

// ── 4b. Присутствие: курсоры — дословная копия BoardPresenceLayer ──────────────
test('демо-участники берутся из DEMO_COLLABORATORS и не привносят новых hex', () => {
  assert.ok(demoSeed.includes('export const DEMO_COLLABORATORS'), 'нет экспорта DEMO_COLLABORATORS')
  const exportRegion = between(demoSeed, 'export const DEMO_COLLABORATORS', '] as const', 'DEMO_COLLABORATORS')
  assert.match(exportRegion, /name:/)
  assert.match(exportRegion, /accentColor:/)
  assert.equal(/#[0-9a-fA-F]{3,8}/.test(exportRegion), false,
    'в DEMO_COLLABORATORS запрещены hex-литералы — цвета только из utils/accentColors.ts')
  // Компонент обязан ссылаться на существующие акценты, а не выдумывать цвета.
  assert.match(demoSeed, /import\s*\{\s*ACCENT_COLORS\s*\}\s*from\s*'~\/utils\/accentColors'/)
  const referenced = [...demoSeed.matchAll(/demoAccent\('([^']+)'\)/g)].map((m) => m[1])
  assert.equal(referenced.length, 2, 'у демо-сцены ровно два участника с акцентами из палитры')
  for (const name of referenced) {
    assert.ok(
      accentColors.includes(`name: '${name}'`),
      `акцент «${name}» должен существовать в utils/accentColors.ts`
    )
  }
  // Пометка, что это демо-данные, а не реальные аккаунты, обязана быть в коде.
  const beforeExport = demoSeed.slice(Math.max(0, demoSeed.indexOf(exportRegion) - 700), demoSeed.indexOf(exportRegion))
  assert.match(beforeExport, /демо|не реальные/i, 'над экспортом обязан быть комментарий, что это демо-данные')

  // Лендинг берёт имена/цвета из этого экспорта, а не хардкодит их в шаблоне.
  assert.match(script, /import \{ DEMO_COLLABORATORS[^}]*\} from '~\/utils\/demoSeed'/)
  assert.match(script, /const collabOwner = DEMO_COLLABORATORS\[0\]/)
  assert.match(script, /const collabDrifter = DEMO_COLLABORATORS\[1\]/)
  assert.match(collabMarkup, /:style="\{ '--presence-color': collabOwner\.accentColor \}"/)
  assert.match(collabMarkup, /:style="\{ '--presence-color': collabDrifter\.accentColor \}"/)
  assert.match(collabMarkup, /\{\{ collabOwner\.name \}\}/)
  assert.match(collabMarkup, /\{\{ collabDrifter\.name \}\}/)
})

test('курсоры лендинга — дословная копия presence-слоя живой доски', () => {
  // Тот же глиф: path и viewBox переезжают из BoardPresenceLayer без правок.
  const glyph = /<path\s+d="([^"]+)"/.exec(presenceLayer)
  assert.ok(glyph, 'в BoardPresenceLayer не найден path курсора')
  const copies = collabMarkup.match(/d="M5\.6 4\.8[^"]*"/g) ?? []
  assert.equal(copies.length, 2, 'оба курсора лендинга рисуются одним глифом доски')
  assert.ok(copies[0].includes(glyph[1]), 'глиф лендинга обязан совпадать с глифом BoardPresenceLayer')
  assert.equal((collabMarkup.match(/viewBox="0 0 32 38"/g) ?? []).length, 2)

  // 15×18, обводка фоном страницы, stroke-width 2.4 — как в
  // .presence-cursor__pointer. С оговоркой на размер: на лендинге глиф живёт в
  // долях ширины кадра (cqi), как в transform-панели Vue Flow, где курсор
  // режется тем же scale, что и холст: 15/1440→1.04cqi, 18/1440→1.25cqi. Но
  // кадр ограничен 1280 px, и на узких экранах cqi не доживает даже до
  // половины живого размера — поэтому у каждой величины нижний порог max():
  // token-эквивалент живого слоя (15×18 → --space-4/--space-5). Пороги обязаны
  // оставаться токенами — px-директ запрещён и здесь.
  const pointerRule = rule(collabStyles, '.collab__cursor-pointer', '.collab__cursor-pointer')
  assert.match(pointerRule, /inline-size:\s*max\(1\.04cqi,\s*var\(--space-4\)\)/,
    'глиф масштабируется кадром, но не меньше живых 15 px (--space-4)')
  assert.match(pointerRule, /block-size:\s*max\(1\.25cqi,\s*var\(--space-5\)\)/,
    'глиф масштабируется кадром, но не меньше живых 18 px (--space-5)')
  assert.match(pointerRule, /fill:\s*var\(--presence-color/)
  assert.match(pointerRule, /stroke:\s*var\(--color-bg\)/)
  assert.match(pointerRule, /stroke-width:\s*2\.4/)

  // Пилюля-подпись: 88% цвета участника, сдомнённого чёрным; текст — фон
  // страницы; одна строка с ellipsis. Всё из .presence-cursor__label — сверяем
  // дословно с оригиналом, чтобы копия не «улучшилась».
  const labelRule = rule(collabStyles, '.collab__cursor-label', '.collab__cursor-label')
  const mixDecl = /background:\s*([^;]*color-mix\(in srgb, var\(--presence-color[^;]*)/
  const copy = mixDecl.exec(labelRule)
  const original = mixDecl.exec(presenceLayer)
  assert.ok(copy && original, 'фон подписи собран color-mix в обеих копиях')
  assert.equal(copy[1].replace(/\s+/g, ' ').trim(),
    original[1].replace(/\s+/g, ' ').trim(),
    'смесь 88% + #000 обязана совпадать с BoardPresenceLayer дословно')
  assert.match(labelRule, /border-radius:\s*var\(--radius-full\)/)
  assert.match(labelRule, /margin-inline-start:\s*max\(0\.56cqi,\s*var\(--space-2\)\)/,
    'отступ подписи — те же 8 бордовых px в долях кадра, порог --space-2 как в живом слое')
  assert.match(labelRule, /padding:\s*max\(0\.28cqi,\s*var\(--space-1\)\)\s*max\(0\.56cqi,\s*var\(--space-2\)\)/,
    'пады подписи — те же 4/8 бордовых px, пороги --space-1/--space-2 как в живом слое')
  assert.match(labelRule, /color:\s*var\(--color-bg\)/)
  assert.match(labelRule, /font-size:\s*max\(0\.83cqi,\s*var\(--text-xs\)\)/,
    'кегль подписи — те же 12 бордовых px, порог --text-xs как в живом слое')
  assert.match(labelRule, /max-inline-size:\s*max\(8\.33cqi,\s*var\(--space-16\)\)/)
  assert.match(labelRule, /text-overflow:\s*ellipsis/)
  assert.match(labelRule, /white-space:\s*nowrap/)

  // Пороги обязаны совпадать с токенами оригинала, а не быть выдуманными:
  // живой слой меряет gap/пады/кегль именно этими переменными.
  assert.match(presenceLayer, /gap:\s*var\(--space-1\)/)
  assert.match(presenceLayer, /margin-left:\s*var\(--space-2\)/)
  assert.match(presenceLayer, /padding:\s*var\(--space-1\)\s*var\(--space-2\)/)
  assert.match(presenceLayer, /font-size:\s*var\(--text-xs\)/)

  // Тень слоя присутствия — тот же drop-shadow, что у .presence-cursor, тоже
  // в долях кадра с порогом живых 8/18 px (--space-2/--space-5): на сжатом
  // мобильном кадре тень без порога размазывала бы трехпиксельный глиф.
  const cursorRule = rule(collabStyles, '.collab__cursor', '.collab__cursor')
  assert.match(cursorRule, /gap:\s*max\(0\.28cqi,\s*var\(--space-1\)\)/)
  assert.match(cursorRule, /filter:\s*drop-shadow\(0\s+max\(0\.56cqi,\s*var\(--space-2\)\)\s+max\(1\.25cqi,\s*var\(--space-5\)\)\s*[\r\n\s]*rgba\(0, 0, 0, 0\.2\)\)/,
    'тень — живые 8/18 px как минимум, значения из токенов шкалы')
  assert.match(cursorRule, /will-change:\s*transform/)
})

test('покои курсоров и кадров заданы в CSS, координаты — долями кадра', () => {
  // Конечное состояние покоя = кадр A: B выключен (opacity 0) статически, без JS
  // секция выглядит законченной.
  const carried = rule(collabStyles, '.collab__shots .collab__shot--carried', 'накладка B')
  assert.match(carried, /opacity:\s*0/, 'кадр B в покое выключен — иначе доска «переехала» без анимации')
  assert.match(carried, /position:\s*absolute/, 'кадр B лежит поверх кадра A absolutely')

  // Позиции — проценты от кадра 1440×900: слой масштабируется вместе с ним,
  // никаких пиксельных inset-координат. Масштаб задаёт container-type на рамке.
  const owner = rule(collabStyles, '.collab__cursor--owner', 'покой владельца')
  const drifter = rule(collabStyles, '.collab__cursor--drifter', 'покой второго')
  for (const [label, block] of [['owner', owner], ['drifter', drifter]]) {
    assert.match(block, /inset-inline-start:\s*[\d.]+%/, `${label}: позиция по X — процент`)
    assert.match(block, /inset-block-start:\s*[\d.]+%/, `${label}: позиция по Y — процент`)
    assert.doesNotMatch(block, /px/, `${label}: в покойных координатах запрещены пиксели`)
  }
  // Поле присутствия совпадает с padding-box шелла: inset = --nest-pad.
  const presence = rule(collabStyles, '.collab__presence', '.collab__presence')
  assert.match(presence, /inset:\s*var\(--nest-pad\)/)
  // Рамка кадра — контейнер по ширине: единицы cqi резолвятся по ней, поэтому
  // глифы и подписи присутствуют «внутри масштаба доски», как в Vue Flow.
  const frameRule = rule(collabStyles, '.collab__frame', 'рамка кадра')
  assert.match(frameRule, /container-type:\s*inline-size/,
    'presence-слой обязан масштабироваться через контейнер кадра')
  assert.doesNotMatch(presence, /transform/,
    'у самого слоя нет transform: translate курсоров принадлежит GSAP')
  // Проценты покоя = точка кончика стрелки на узле в бордовых координатах:
  // центр прямоугольника «Восстановления» ((1041+82)/1440, (724+39)/900).
  assert.match(owner, /inset-inline-start:\s*77\.9%/, 'покой владельца привязан к узлу в бордовых долях')
  assert.match(owner, /inset-block-start:\s*84\.8%/ , 'покой владельца привязан к узлу в бордовых долях')
})

test('подписей под кадром нет: экран секции читают по заголовку и пунктам', () => {
  assert.doesNotMatch(collabMarkup, /collab__note/,
    'подпись под кадром убрана по решению редакции и не должна возвращаться')
  assert.doesNotMatch(collabStyles, /\.collab__note/,
    'стили убранной подписи не должны возвращаться')
  assert.doesNotMatch(collabMarkup, /Кадр из приложения/,
    'съёмочная подпись под кадром запрещена')
  assert.doesNotMatch(collabMarkup, /Курсоры — демо-участники/,
    'отчёт о съёмке вместо человеческой подписи не должен возвращаться')
  assert.doesNotMatch(collabMarkup, /TODO\(copy\)/, 'маркер ожидания копирайта снят редакцией')
  // Старые формулировки не должны вернуться ни в каком виде.
  const collabVisible = collabMarkup.replace(/<!--[\s\S]*?-->/g, '')
  assert.doesNotMatch(collabVisible, /Курсоры двигаются в демо/,
    'старая формулировка не должна рендериться')
  assert.doesNotMatch(collabVisible, /Пример: два участника работают на одной доске/,
    'дубль описания над кадром не должен вернуться')
})

// ── 4c. Утверждённая копия хвоста лендинга ─────────────────────────────────────
test('тексты секций — утверждённая редакция, обращённая к посетителю', () => {
  const collabCopy = oneLine(collabMarkup)
  assert.match(collabCopy, /<h2 class="collab__title"> Пригласите друзей на доску, планируйте, выполняйте, ведите общие цели вместе\. <\/h2>/,
    'заголовок стоит дословно по формулировке пользователя')
  // Подзаголовка при таком заголовке нет: он повторял бы то же самое.
  assert.doesNotMatch(collabMarkup, /collab__lead/,
    'лид-подпись под заголовком убрана и не должна возвращаться')
  assert.doesNotMatch(collabStyles, /\.collab__lead/,
    'стили убранного лида не должны возвращаться')
  // Кадр «чуть меньше» экрана: потолок 1280px ниже нативных 1440px снимка.
  assert.match(rule(collabStyles, '.collab__frame', '.collab__frame'), /inline-size:[^;]*1280px/,
    'кадр ограничен 1280px: снимок всегда ужат, а не растянут')
  assert.doesNotMatch(collabCopy, /Добавьте человека к доске — цели, этапы и курсоры видны обоим/,
    'убранный лид не должен вернуться в разметку')
  assert.doesNotMatch(collabCopy, /Откройте доступ к доске — и ведите цели вместе/,
    'старая лид-формулировка не должна возвращаться')

  const pointsData = between(script, 'const collabPoints = [', '\nconst collabRoles', 'пункты #collab')
  assert.match(pointsData, /Передайте код приглашения или позовите друга из списка — он войдёт сам\./)
  assert.match(pointsData, /Владелец решает, кто двигает этапы, а кто только смотрит/)
  assert.match(pointsData, /У каждого — свой курсор с именем: видно, кто на доске и куда смотрит\./)

  const donateCopy = oneLine(donateMarkup)
  assert.match(donateCopy, /<h2 class="donate__title">Независимая разработка<\/h2>/,
    'заголовок стоит дословно по августовской редакции')
  assert.match(donateCopy, /COF Board создаёт один человек как инструмент для осознанного управления задачами\. Проект в активной бета-стадии: возможны мелкие недочёты, но каждую деталь доводим до конца\./,
    'первый лид обязан остаться .donate__lead и стоять дословно')
  assert.match(donateCopy, /Поддержите разработку — любая сумма помогает быстрее выпускать новые возможности\./,
    'второй абзац просит поддержку и говорит, что сумма не фиксирована')
  assert.doesNotMatch(donateCopy, /придумывает, пишет и поддерживает один разработчик/,
    'прежняя автобиографичная формулировка не должна возвращаться')
  assert.doesNotMatch(donateCopy, /Проект делает один человек/,
    'прежний заголовок секции не должен возвращаться')
  assert.doesNotMatch(donateCopy, /Код, дизайн, тексты и письма в поддержку/,
    'прежний лид не должен возвращаться')
  assert.doesNotMatch(donateCopy, /Если доска помогает, поблагодарите делом/,
    'прежняя просьба не должна возвращаться')

  // Подписи способов переехали внутрь кнопок: 1-я строка — название,
  // 2-я — короткое пояснение в caption-шкале.
  assert.equal((donateMarkup.match(/class="donate__cta-lines"/g) ?? []).length, 2,
    'у обеих кнопок способов двухстрочный слот')
  assert.match(donateCopy, /<span>Поддержать на CloudTips<\/span>/,
    'первая строка CloudTips называет действие и сервис')
  assert.match(donateCopy, /Банковская карта или СБП\. Откроется в новой вкладке\./,
    'вторая строка CloudTips называет способы оплаты')
  assert.doesNotMatch(donateCopy, /Сумма любая/,
    'прежняя формулировка подсказки не должна возвращаться')
  assert.match(donateCopy, /<span>USDT \(TRC-20\)<\/span>/,
    'первая строка второй кнопки называет способ и сеть')
  assert.match(donateCopy, /Только сеть TRC-20: в другой сети перевод не вернуть\./,
    'предупреждение о сети обязано оставаться видимым дословно')
  assert.ok(
    donateCopy.indexOf('Только сеть TRC-20') < donateCopy.indexOf('id="donate-usdt-address"') &&
    donateCopy.indexOf('id="donate-usdt-address"') < donateCopy.indexOf('class="donate__status"'),
    'сначала предупреждение о сети, потом адрес, потом статус копирования'
  )
  assert.match(donateCopy, /Адрес USDT \(TRC-20\)/, 'метка блока адреса называет сеть')
  assert.match(donateCopy, /Нажмите «Копировать адрес» — кошелёк окажется в буфере обмена\./,
    'под блоком адреса обязана быть подсказка про копирование, с буквой ё')
})

// ── 5. Движение ────────────────────────────────────────────────────────────────
test('движется только SVG-лента доната: в #collab нет ни петель, ни переходов', () => {
  // Амбиент-петля в новых стилях ровно одна — donate-wave-drift (её reduced-
  // motion и hex-дисциплина проверены ниже). #collab остаётся чисто GSAP-секцией.
  assert.equal((newStyles.match(/@keyframes/g) ?? []).length, 1, 'одна петля на две секции — donate-wave-drift')
  assert.match(newStyles, /@keyframes donate-wave-drift/, 'петля называется donate-wave-drift')
  assert.doesNotMatch(collabStyles, /@keyframes|animation:/, 'движение #collab целиком в GSAP')
  assert.doesNotMatch(newStyles, /transition:\s*all/, 'transition: all')
  assert.doesNotMatch(newStyles, /will-change:\s*all/, 'will-change: all')
})

test('цикл сцены живёт только в GSAP-ветке с движением и возвращается в покой', () => {
  // Бесконечный цикл разрешён: он внутри no-preference условия и в min-width
  // ветке, а не в CSS, и его конец совпадает со стартом — рывка на склейке нет.
  const branches = tailGsap.split(/matchMediaController\?\.add\(/).slice(1)
  const sceneBranches = branches.filter((b) => /repeat:\s*-1/.test(b))
  assert.equal(sceneBranches.length, 1, 'зацикленная сцена одна — в ветке (min-width: 768px)')
  assert.match(sceneBranches[0], /'\(min-width: 768px\)'/)
  assert.doesNotMatch(tailGsap, /repeat:\s*-1[\s\S]*?yoyo:\s*true/, 'зацикленный yoyo запрещён')

  // Возврат в стартовое состояние: кадр B гаснет, курсор встаёт на место.
  assert.match(tailGsap, /\.to\(\s*shotB,\s*\{\s*opacity:\s*1/)
  assert.match(tailGsap, /\.to\(\s*shotB,\s*\{\s*opacity:\s*0/)
  assert.match(tailGsap, /startAt:/, 'до первого прохода курсор стоит в покойной позиции')
  // Ни одна пауза цикла не короче движения — иначе «дёрганье».
  const holds = [...tailGsap.matchAll(/to\(\s*\{\},\s*\{\s*duration:\s*([\d.]+)/g)].map((m) => +m[1])
  assert.ok(holds.length >= 2, 'в цикле есть паузы наведения и финального состояния')

  // Никаких CSS-петель в движущихся стилях: переходы есть только у доната.
  assert.doesNotMatch(collabStyles, /transition:/, 'движение #collab целиком в GSAP')
})

test('анимируются только translate/opacity', () => {
  const banned = /scale:|scaleX|scaleY|xPercent|yPercent|rotation|skew|borderRadius|filter:|left:|top:/
  for (const m of tailGsap.matchAll(/\.to\(\s*(owner|drifter|shotB),\s*\{([^}]*)\}/g)) {
    assert.doesNotMatch(m[2], banned, `твид ${m[1]} трогает не translate/opacity: ${m[2]}`)
  }
})

test('весь GSAP новых секций живёт внутри prefers-reduced-motion: no-preference', () => {
  const markers = [
    "gsap.from('[data-collab-reveal]'",
    "gsap.from('[data-donate-reveal]'",
    '[data-collab-cursor="owner"]',
    '[data-collab-cursor="drifter"]',
    "'[data-collab-shot=\"b\"]'",
  ]
  for (const marker of markers) {
    const at = script.indexOf(marker)
    assert.notEqual(at, -1, `нет GSAP-кода для ${marker}`)
    assert.ok(at > noPrefAt && at < noPrefEnd, `${marker} должен быть внутри no-preference условия`)
  }

  // Редукшн-ветка выходит из GSAP-настройки до того, как тот создан.
  const reducedReturn = script.indexOf('if (prefersReduced) {')
  const gsapSetup = script.indexOf('matchMediaController = gsap.matchMedia()')
  assert.ok(reducedReturn !== -1 && reducedReturn < gsapSetup,
    'при prefers-reduced-motion: reduce GSAP-сцена не должна настраиваться')
})

test('скролл-триггеры новых секций: хвост стартует от входа в вьюпорт, сцена паузится вне экрана', () => {
  // Ловушка хвоста страницы: у последней секции стартовая линия — нижняя кромка
  // вьюпорта, иначе на высоком окне строки остались бы с opacity 0.
  assert.match(script, /scrollTrigger:\s*{\s*trigger:\s*donate,\s*start:\s*'top bottom'/,
    '#donate должна раскрываться по входу в вьюпорт')
  assert.match(script, /scrollTrigger:\s*{\s*trigger:\s*collab,\s*start:\s*'top 88%'/)

  const blocks = scrollTriggerBlocks(tailGsap)
  assert.ok(blocks.length >= 4, `ожидались новые scrollTrigger, найдено ${blocks.length}`)

  // Триггер сцены: функция вне вьюпорта обязана ставиться на паузу (дорогой
  // translate-слой нельзя гонять за экраном) и инвалидировать проценты на refresh.
  const sceneBlock = blocks.find((b) => /trigger:\s*collabBoard/.test(b.text))
  assert.ok(sceneBlock, 'у сцены доски должен быть свой scrollTrigger')
  assert.match(sceneBlock.text, /toggleActions:\s*'play pause resume pause'/)
  assert.match(sceneBlock.text, /invalidateOnRefresh:\s*true/,
    'дистанции сцены — функции от раскладки, их надо пересчитывать на refresh')

  // Необязательное (и намеренно отсутствующее) для one-shot-реvealов: фиксированные
  // opacity/y не зависят от раскладки, но решение должно быть обосновано в коде,
  // а не «забыто». Отсутствие обоснования = молчаливая регрессия.
  const uninvalidated = blocks.filter(
    (b) => !/toggleActions:/.test(b.text) && !/invalidateOnRefresh:/.test(b.text)
  )
  assert.ok(uninvalidated.length >= 3, `ожидались one-shot-триггеры без инвалидации, найдено ${uninvalidated.length}`)
  for (const block of uninvalidated) {
    const before = tailGsap.slice(Math.max(0, block.at - 600), block.at)
    assert.match(before, /инвалидац/i,
      `one-shot-триггер без invalidateOnRefresh обязан иметь обоснование в комментарии над ним: ${block.text.replace(/\s+/g, ' ')}`)
  }
})

test('сцена запрещена на телефоне: ниже 768px курсоры просто стоят на местах', () => {
  assert.match(newGsap, /matchMediaController\?\.add\('\(min-width: 768px\)'/)
  assert.doesNotMatch(newGsap, /\(max-width: 767px\)[\s\S]*?(owner|drifter)/,
    'на телефоне движения курсоров быть не должно')
  // Компактор на узкой ширине: только одна колонка пунктов. С порогами max()
  // курсор на 390 держит живой размер слоя, и под покойной точкой владельца
  // (узел нижнего ряда «Восстановление», 84,8%) пилюле не остаётся места до
  // нижней кромки рамки — на мобильной ширине подпись разворачивается вверх
  // и центрируется по кончику стрелки. Точка покоя при этом одна на все
  // ширины: координаты не двигаются, разворачивается только подпись.
  const compact = rule(collabStyles, '@include mobile', 'мобильный компактор #collab')
  assert.match(compact, /\.collab__points\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/,
    'на мобильной ширине пункты становятся одной колонкой')
  const flip = /\.collab__cursor--owner \.collab__cursor-label\s*\{([\s\S]*?)\n  \}/.exec(compact)
  assert.ok(flip, 'на телефоне у подписи владельца есть override')
  assert.match(flip[1], /position:\s*absolute/,
    'пилюля владельца уходит из потока — ложится выше кончика стрелки')
  assert.match(flip[1], /inset-block-end:\s*100%/,
    'низ пилюли — у самой точки покоя: с зазором край лез бы на соседний узел')
  assert.match(flip[1], /inset-inline-start:\s*0/)
  assert.match(flip[1], /transform:\s*translateX\(-50%\)/,
    'пилюля центрирована по узлу, а не уезжает вправо за соседние узлы')
  assert.match(flip[1], /margin-inline-start:\s*0/,
    'базовый отступ 8px гасится: центрирование считает от кончика')
  // Сам покой — только проценты, без мобильной правки координат.
  const ownerMobileShift = /\.collab__cursor--owner\s*\{[^}]*inset-block-start/.exec(compact)
  assert.ok(!ownerMobileShift,
    'мобильный сдвиг точки покоя запрещён: разворачивается подпись, координаты общие')
})

// ── 5b. Порядок регистрации хвоста (регрессия BLOCKER) ─────────────────────────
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

// ── 5c. Два способа поддержки: столбец кнопок вместо переключателя ─────────────
test('у доната больше нет radiogroup-переключателя: оба способа живут в столбце', () => {
  assert.doesNotMatch(donateMarkup, /role="radio(group)?"/, '_radiogroup выбранную_половину_показывать')
  assert.doesNotMatch(donateMarkup, /donate__channel/, 'двухколоночные «каналы» из старой версии запрещены')
  for (const dead of ['donate__panel', 'donate__switch', 'donate__drop', 'donate__radio', 'donate__pane']) {
    assert.doesNotMatch(newStyles, new RegExp(`\\.${dead}\\b`), `мёртвый стиль .${dead} удалён`)
    assert.doesNotMatch(script, new RegExp(dead), `переменная/разметка ${dead} удалена`)
  }
  assert.doesNotMatch(script, /donateMethod|DonateMethod|selectDonateMethod|onDonateRadioKeydown/,
    'логика переключателя способа удалена вместе с ним')

  // Оба способа видимы сразу: ни один из них не спрятан за выбором.
  assert.equal((donateMarkup.match(/<AppButton/g) ?? []).length, 3,
    'CloudTips + USDT + копир адреса — ровно три контрола')
  assert.match(donateMarkup, /class="donate__actions"/)
  assert.equal((donateMarkup.match(/class="donate__method"/g) ?? []).length, 2,
    'у каждого способа своя ячейка: кнопка и подсказка')
})

test('кнопка USDT — раскрывашка адреса с aria-expanded и aria-controls', () => {
  const toggle = openingTag(donateMarkup, 'class="donate__toggle"', 'кнопка USDT')
  assert.match(toggle, /:aria-expanded="usdtOpen"/, 'состояние раскрытия объявлено')
  assert.match(toggle, /aria-controls="donate-usdt-address"/, 'кнопка связана с блоком адреса')
  assert.match(toggle, /@click="usdtOpen = !usdtOpen"/)
  assert.doesNotMatch(toggle, /href=/, 'раскрывашка — кнопка, а не ссылка')

  const addrBlock = openingTag(donateMarkup, 'id="donate-usdt-address"', 'блок адреса')
  assert.match(addrBlock, /v-show="usdtOpen"/,
    'адрес скрыт через v-show: узл остаётся в DOM и не пересоздаётся при каждом клике')

  // Свёрнуто по умолчанию — и на desktop тоже: решение Шефа, проверка от
  // регрессии «секция стартует с раскрытым адресом».
  assert.match(script, /const usdtOpen = ref\(false\)/)

  // Оба способа — примитив AppButton, а не самописная «пилюля»: локальный
  // override меняет только геометрию и раскладку слота (крупная кнопка в две
  // строки), цвета, границы, фокус и наведение по-прежнему ведёт компонент.
  const ctaOverride = /\.donate__cta,\s*\.donate__toggle\s*\{([\s\S]*?)\n\}/.exec(donateStyles)
  assert.ok(ctaOverride, 'у кнопок доната есть локальный override раскладки')
  assert.match(ctaOverride[1], /inline-size:\s*100%/, 'обе кнопки — на всю ширину колонки')
  assert.match(ctaOverride[1], /min-block-size:\s*var\(--control-height-lg\)/,
    'крупная высота задана токеном контрола, а не px')
  assert.match(ctaOverride[1], /padding-block:\s*var\(--space-\d+\)/, 'вертикальный паддинг — токен шкалы')
  assert.doesNotMatch(ctaOverride[1], /background|border|opacity|border-radius|:hover|:focus/,
    'состояния и краску кнопок рисует AppButton, не секция')

  const linesRule = rule(donateStyles, '.donate__cta-lines', '.donate__cta-lines')
  assert.match(linesRule, /display:\s*grid/, 'двухстрочный слот складывает строки вертикально')
  assert.match(linesRule, /white-space:\s*normal/, 'навязанный примитивом nowrap снят у слота')
  const noteRule = rule(donateStyles, '.donate__cta-note', '.donate__cta-note')
  assert.match(noteRule, /font-size:\s*var\(--text-xs\)/, 'пояснение — caption-шкала')
  assert.match(noteRule, /line-height:\s*var\(--leading-tight\)/)
  assert.match(noteRule, /color:\s*var\(--color-text-(secondary|muted)\)/)

  assert.match(donateMarkup, /variant="primary"/, 'основной способ — первичный вариант примитива')
  assert.match(donateMarkup, /variant="secondary"/, 'запасной способ — вторичный вариант')
})

test('SVG-лента доната — инертный слой за контентом, анимируется только transform', () => {
  const glow = rule(donateStyles, '.donate__glow', '.donate__glow')
  assert.match(glow, /position:\s*absolute/, 'слой привязан к секции')
  assert.match(glow, /inline-size:\s*200%/, 'лента шире секции: translate-петле есть куда уезжать без оголения края')
  assert.match(glow, /overflow:\s*hidden/, 'размытые края не лезут за пределы секции')
  assert.match(glow, /pointer-events:\s*none/, 'декорация не перехватывает клики')
  assert.match(glow, /z-index:\s*0/)
  assert.match(glow, /filter:\s*blur/, 'края ленты размыты — мягкая подсветка, а не плашка')
  assert.doesNotMatch(glow, /animation:/, 'без медиа-условия слой статичен — именно он при reduce')
  const inner = rule(donateStyles, '.donate__inner', '.donate__inner')
  assert.match(inner, /z-index:\s*1/, 'контент лежит над лентой')

  // Декорация — инлайн <svg>: объявлена aria-hidden, волны нарисованы <path>
  // с градиентами из <defs>. SMIL запрещён: его нельзя вырубить по
  // prefers-reduced-motion, движение ведёт одна CSS-петля.
  const glowTag = openingTag(donateMarkup, 'class="donate__glow"', 'SVG-слой секции доната')
  assert.match(glowTag, /^<svg/, 'слой — <svg>, а не <span> с CSS-градиентами')
  assert.match(glowTag, /aria-hidden="true"/, 'декорация объявлена aria-hidden')
  assert.match(donateMarkup, /<defs>/, 'градиенты живут в defs')
  assert.equal((donateMarkup.match(/<linearGradient/g) ?? []).length, 2, 'две ленты — два градиента')
  assert.equal((donateMarkup.match(/<path\b/g) ?? []).length, 2, 'две волнистые полосы слева направо')
  assert.doesNotMatch(donateMarkup, /<animate\b/, 'SMIL-анимация запрещена')

  // Единственная петля в новых стилях — эта эмбиентная: она возвращается в старт
  // (0% и 100% равны), поэтому на склейке цикла нет рывка, и трогает только
  // transform — не фильтр и не цвета.
  const keyframes = between(donateStyles, '@keyframes donate-wave-drift', '\n}', 'петля ленты')
  const offsets = [...keyframes.matchAll(/transform:\s*(translate3d\([^)]*\))/g)]
  assert.ok(offsets.length >= 2, 'петля описана ключевыми значениями')
  assert.equal(offsets[0][1], offsets[offsets.length - 1][1],
    'начало и конец петли совпадают — иначе скачок на склейке')
  for (const o of offsets) {
    assert.match(o[1], /^translate3d/, 'петля двигает слой только через translate3d')
    assert.doesNotMatch(o[1], /filter|opacity|scale/, 'движение — translate, не свечение')
  }
})

test('лента анимируется только при no-preference, в reduce остаётся статичной', () => {
  const noPref = between(
    donateStyles,
    '@media (prefers-reduced-motion: no-preference)',
    '\n}',
    'no-preference блок ленты'
  ) + '}'
  assert.match(noPref, /\.donate__glow\s*\{[\s\S]*?animation:\s*donate-wave-drift \d+s linear infinite/)
  assert.match(noPref, /will-change:\s*transform/)
  // Привязка одна: петля крутит transform самого <svg>, а не внутренние слои.
  const periods = [...newStyles.matchAll(/animation:\s*donate-wave-drift (\d+)s/g)].map((m) => +m[1])
  assert.equal(periods.length, 1, 'единственная animation-привязка в новых стилях')
  assert.ok(periods[0] >= 6, `эмбиентный период медленный, найдено ${periods[0]}s`)
  assert.doesNotMatch(newStyles, /will-change:\s*all|transition:\s*all/, 'универсальные слои запрещены')
})

test('лента — на прецедентной паре hex, широкая и размытая', () => {
  // Hex переехали в SVG-стопы: та же прецедентная пара подсветки героя
  // (#2563EB / #7aa2ff, useHeroGlow.ts), новых цветов не заводим.
  const glowHexes = [...donateMarkup.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0])
  for (const hex of glowHexes) {
    assert.ok(['#2563EB', '#7aa2ff'].includes(hex), `вне прецедента: ${hex}`)
  }
  assert.ok(glowHexes.includes('#2563EB') && glowHexes.includes('#7aa2ff'),
    'лента собрана из прецедентной пары, а не из прозрачного воздуха')
  const base = rule(donateStyles, '.donate__glow', '.donate__glow')
  assert.match(base, /inline-size:\s*200%/, 'слой шире секции: движению есть куда уезжать')
  assert.match(base, /filter:\s*blur/)
})

test('светлая тема ленты ниже по альфе, чем тёмная', () => {
  // На белом свечение не читается glow-ом: тот же SVG-слой, но приглушённый
  // opacity, поэтому эффективная альфа стопов (stop-opacity × opacity) ниже
  // тёмной базы. Блок ищем регуляркой, а не `rule()`: селектор `.light-theme`
  // встречается и в стилях #collab, и ниже по файлу.
  const lightGlow = /\.light-theme\s*\{([\s\S]*?)\n\}/.exec(donateStyles)
  assert.ok(lightGlow, 'в стилях #donate есть светлая ветка ленты')
  assert.match(lightGlow[1], /\.donate__glow\s*\{[^}]*opacity:/)
  const dim = +/opacity:\s*([\d.]+)/.exec(lightGlow[1])[1]
  assert.ok(dim > 0 && dim < 0.7, `в светлой теме слой приглушён ниже 0.7, найдено ${dim}`)
  const stopAlphas = [...donateMarkup.matchAll(/stop-opacity="([\d.]+)"/g)].map((m) => +m[1])
  assert.ok(stopAlphas.length >= 8, 'у каждой ленты затухающие края градиента')
  assert.ok(Math.max(...stopAlphas) <= 0.16,
    `тёмная база стоп не ярче прежней переливки 14–16%, найдено ${Math.max(...stopAlphas)}`)
  assert.ok(dim * Math.max(...stopAlphas) <= 0.12,
    'эффективная альфа в светлой теме не превышает прежние 12% color-mix')
})

test('контролы доната остаются живыми: touch-target и focus уходят в примитив', () => {
  const mobile = rule(donateStyles, '@include mobile', 'мобильный компактор #donate')
  assert.match(mobile, /\.donate__cta,[\s\S]*?\.donate__copy-slot\s*\{[^}]*min-block-size:\s*var\(--touch-target\)/,
    'на телефоне кнопки подняты до 44px')
  assert.match(mobile, /\.donate__inner\s*\{[^}]*align-items:\s*stretch/,
    'кнопки растянуты поперёк колонки, а не прижаты к центру')
  assert.doesNotMatch(mobile, /:hover|:focus/, 'hover/focus-состояния рисует AppButton, не секция')
})

test('десктоп: две колонки, адрес и кнопка в строку без усечения; на телефоне — колонка', () => {
  const desktopBlock = rule(donateStyles, '@include desktop', 'десктопный компактор #donate')
  assert.match(desktopBlock, /\.donate__inner\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 380px\)/,
    'слева заголовок и подпись, справа столбец способов')
  assert.match(desktopBlock, /\.donate__disclaimer\s*\{[^}]*grid-column:\s*1 \/ -1/,
    'дисклеймер — под колонками во всю ширину')
  assert.match(desktopBlock, /\.donate__addr\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto/,
    'две колонки: адрес растягивается, кнопка прижата справа')
  const valueMatch = /\.donate__addr-value\s*\{([\s\S]*?)\n  \}/.exec(desktopBlock)
  assert.ok(valueMatch, 'на десктопе у адреса есть своё правило')
  assert.doesNotMatch(valueMatch[1], /text-overflow|@include\s+text-ellipsis|white-space:\s*nowrap/,
    'реквизиты нельзя усекать: получатель должен сверить адрес целиком')
  assert.match(valueMatch[1], /min-width:\s*0/, 'сжимаемая grid-колонка обязана давать себя уменьшать')
  assert.match(desktopBlock, /\.donate__copy-slot\s*\{[^}]*grid-row:\s*2/,
    'кнопка стоит на строке адреса, а не растянута по двум')
  assert.match(desktopBlock, /\.donate__copy-slot\s*\{[^}]*justify-self:\s*end/,
    'кнопка — у правого края колонки')

  // База (телефон) остаётся колонкой: одна колонка грида.
  const addrBase = rule(donateStyles, '.donate__addr', 'адрес USDT (база)')
  assert.match(addrBase, /grid-template-columns:\s*minmax\(0, 1fr\)/)
})

// ── 6. Копир адреса ────────────────────────────────────────────────────────────
test('кнопка копирования рендерится только при доступном clipboard.writeText', () => {
  const copyBtn = openingTag(donateMarkup, 'class="donate__copy"', 'кнопка копирования')
  assert.match(copyBtn, /v-if="canCopyAddress"/, 'кнопка обязана быть под v-if по доступности буфера')

  assert.match(script, /const canCopyAddress = ref\(false\)/,
    'флаг доступности стартует с false — до проверки буфера кнопки нет')
  const check = script.indexOf('canCopyAddress.value = Boolean(navigator.clipboard?.writeText)')
  assert.notEqual(check, -1, 'нет проверки navigator.clipboard?.writeText')
  assert.ok(script.indexOf('const canCopyAddress') < check,
    'проверка буфера должна стоять после объявления флага (на mount, до рендера кнопки)')
  assert.match(script, /if \(!clipboard\?\.writeText\) return/)

  // Без Clipboard API адрес остаётся выделемой строкой.
  assert.match(donateMarkup, /:class="\{ 'is-selectable': !canCopyAddress \}"/)
  const selectable = rule(donateStyles, '.donate__addr-value.is-selectable', 'выделяемый адрес')
  assert.match(selectable, /user-select:\s*all/)
})

test('статус копирования — polite live region с очисткой таймера на размонтировании', () => {
  const status = openingTag(donateMarkup, 'class="donate__status"', 'статус копирования')
  assert.match(status, /role="status"/)
  assert.match(status, /aria-live="polite"/)
  assert.match(status, /:class="copyTone"/, 'тон статуса (успех/ошибка) должен быть связан с состоянием')

  const cleanup = between(script, 'onBeforeUnmount(() => {', '\n})', 'onBeforeUnmount')
  assert.match(cleanup, /window\.clearTimeout\(copyFeedbackTimer\)/,
    'таймер возврата к idle обязан сниматься при размонтировании')

  // Подтверждение живёт конечное время и возвращается к idle.
  assert.match(script, /const COPY_FEEDBACK_MS = \d+/)
  assert.match(script, /window\.setTimeout\(resetCopyFeedback, COPY_FEEDBACK_MS\)/)
  assert.match(script, /resetCopyFeedback[\s\S]{0,120}copyFeedback\.value = ''/)

  // При отказе метка НЕ должна переключаться на «скопировано».
  const catchBlock = between(script, '} catch {', 'window.clearTimeout', 'catch копирования')
  assert.match(catchBlock, /addressCopied\.value = false/)
  assert.match(catchBlock, /USDT_COPY_FAILED_TEXT/)
})

test('обе подписи копира лежат в одной grid-ячейке и не меняют ширину кнопки', () => {
  const labels = donateMarkup.match(/class="donate__copy-label"/g) ?? []
  assert.equal(labels.length, 2, 'у копира ровно две подписи (idle и подтверждение)')
  assert.match(donateMarkup, /:class="\{ 'is-off': addressCopied \}"/)
  assert.match(donateMarkup, /:class="\{ 'is-off': !addressCopied \}"/)

  const labelsRule = rule(donateStyles, '.donate__copy-labels', '.donate__copy-labels')
  assert.match(labelsRule, /display:\s*grid/)
  const labelRule = rule(donateStyles, '.donate__copy-label', '.donate__copy-label')
  assert.match(labelRule, /grid-area:\s*1\s*\/\s*1/, 'обе подписи в одной ячейке')
  assert.match(labelRule, /\.is-off\s*\{\s*visibility:\s*hidden/,
    'скрытие — через visibility, иначе ячейка перестанет мерить вторую подпись')
  assert.doesNotMatch(labelRule, /display:\s*none/, 'подпись нельзя прятать через display')

  // Ячейка под контрол зарезервирована: кнопка появляется на mount без прыжка.
  const slotRule = rule(donateStyles, '.donate__copy-slot', '.donate__copy-slot')
  assert.match(slotRule, /min-block-size:\s*var\(--control-height-md\)/)
})

test('имя кнопки копирования стабильно и не зависит от состояния', () => {
  // Решение, а не деталь реализации: скринридер читает имя контрола при фокусе,
  // а новость о результате даёт live-область. Если привязать aria-label к
  // состоянию, имя «прыгает» вместе с подписью и одна и та же операция звучит
  // дважды (и ещё раз при возврате к idle).
  const copyBtn = openingTag(donateMarkup, 'class="donate__copy"', 'кнопка копирования')
  assert.match(copyBtn, /aria-label="Копировать адрес"/, 'имя копира — статичный атрибут')
  assert.doesNotMatch(copyBtn, /:aria-label=/, 'aria-label не должен быть привязан к состоянию')
  assert.doesNotMatch(copyBtn, /aria-live|role="(status|alert|log)"/, 'кнопка не объявляет новость сама')

  // Динамика состояния живёт только в визуальных подписях и в статусе.
  assert.match(script, /const USDT_COPIED_TEXT = 'Адрес скопирован'/)
  assert.doesNotMatch(newSectionData, /aria-label|accessibleLabel/,
    'в данных и логике новых секций нет генерации имён контролов — имя не должно стать производной от состояния')
})

test('role=status — единственный носитель новости о копировании', () => {
  const statusOpen = openingTag(donateMarkup, 'class="donate__status"', 'статус копирования')
  assert.match(statusOpen, /role="status"/)
  assert.match(statusOpen, /aria-live="polite"/)
  assert.equal((donateMarkup.match(/aria-live/g) ?? []).length, 1,
    'в #donate не должно появляться вторая live-область')

  // Вычёркиваем тег статуса и проверяем, что больше нигде объявление не дублируется:
  // ни на кнопке, ни на подписях, ни на строке адреса.
  const withoutStatus = donateMarkup.replace(statusOpen, '')
  assert.doesNotMatch(withoutStatus, /aria-live|aria-atomic|aria-relevant|assertive|role="(status|alert|log)"/,
    'объявление о копировании не имеет права дублироваться другим узлом')
})

// ── 7. Дисциплина стилей ───────────────────────────────────────────────────────
// Разрешённые hex — только задокументированные прецеденты:
// #000  — сдомнение подписи курсора (дословная копия BoardPresenceLayer),
// #2563EB / #7aa2ff — буквальные hex подсветки героя (useHeroGlow.ts,
// ACCENT_COLORS[0]); --color-accent в теме серый и не светится, поэтому
// неон собирается color-mix от них. Новые цвета — падение этого теста.
const HEX_ALLOWLIST = new Set(['#000', '#2563EB', '#7aa2ff'])
test('в новых секциях нет hex-цветов сверх прецедентов героя и presence-слоя', () => {
  const found = newStyles.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
  for (const hex of found) {
    assert.ok(HEX_ALLOWLIST.has(hex), `новый hex в стилях секций: ${hex}`)
  }
  // Прецедент обязан быть пояснён в комментарии, а не просто присутствовать.
  assert.match(donateStyles, /useHeroGlow/, 'неоновые hex обязаны ссылкой на геро-прецедент в комментарии')
  assert.match(collabStyles, /BoardPresenceLayer/, 'копия presence-слоя обозначена в комментариях')
})

test('px в новых секциях разрешён только на границы и геометрию, не на отступы', () => {
  const geometryOnly = new Set([
    'inline-size', 'block-size', 'max-inline-size', 'min-inline-size', 'max-block-size',
    'background-size', 'background-position', 'border', 'border-top', 'border-bottom',
    'stroke-width', 'outline', 'outline-offset', 'box-shadow', 'filter', 'min-block-size',
    'aspect-ratio',
    // Размер сетки — тоже геометрия, а не отступ: колонка под трек контрола
    // (380px) не имеет token-эквивалента, а паддинг/радиус по-прежнему обязаны
    // быть токенами.
    'grid-template-columns',
  ])
  const offenders = []
  for (const line of newStyles.split('\n')) {
    const decl = /^\s*([a-z-]+)\s*:\s*([^;]*);/.exec(line)
    if (!decl) continue
    const [, prop, value] = decl
    // 0 и 1px-линии разрешены любому свойству; остальное px — только линейная
    // геометрия из allowlist (отступы/радиусы/шрифты обязаны быть токенами).
    const rest = value.replace(/\b0px\b/g, '').replace(/\b1px\b/g, '')
    if (!/\d+(?:\.\d+)?px/.test(rest)) continue
    if (!geometryOnly.has(prop)) offenders.push(`${prop}: ${value}`)
  }
  assert.deepEqual(offenders, [], `px вне разрешённых свойств: ${offenders.join(' | ')}`)
  assert.match(collabStyles, /border:\s*1px solid var\(--ui-border-color\)/,
    'чипы роли рисуются 1px-границей токена')
})

test('концентрические радиусы идут через шеллы, а не через локальные значения', () => {
  // Кадр доски наследует шелл от .hero-shot (проверено выше), свои радиусы у
  // него быть не должно — даже когда поверхность перебита акрилом.
  const frameRule = rule(collabStyles, '.collab__frame', '.collab__frame')
  assert.doesNotMatch(frameRule, /border-radius/, 'у кадра нет своего border-radius — радиус наследуется')

  // В #donate вложенных шеллов больше нет: панель-«стекло» ушла вместе с
  // переключателем, поэтому и локальных border-radius в секции быть не должно.
  assert.doesNotMatch(donateStyles, /border-radius/, 'в #donate радиусы рисует AppButton')
})

test('сжимаемые дети grid не лезут из колонок', () => {
  // min-width: 0 обязателен всюду, где текст живёт в minmax(0, 1fr)-колонке или
  // в пилюле фиксированной ширины. .donate__hint удалён вместе с выносными
  // подписями (пояснения переехали внутрь кнопок) — вместо него двухстрочный
  // слот и подсказка под адресом.
  for (const selector of [
    '.donate__addr', '.donate__actions', '.donate__method', '.donate__usdt',
    '.donate__cta-lines', '.donate__usdt-tip',
  ]) {
    assert.match(rule(donateStyles, selector, selector), /min-width:\s*0/)
  }
  assert.doesNotMatch(donateStyles, /\.donate__hint\b/,
    'правило выносной подсказки удалено вместе с элементом')
  // Заголовок доната — дисплейная шкала: он переносится с balance, а не режется
  // многоточием (в один ряд его ставит воля пользователя, а не ellipsis).
  const titleRule = rule(donateStyles, '.donate__title', '.donate__title')
  assert.doesNotMatch(titleRule, /text-overflow|white-space:\s*nowrap/, 'заголовок не усекается')
  assert.match(titleRule, /text-wrap:\s*balance/)
  assert.match(titleRule, /font-size:\s*var\(--heading-display\)/, 'крупный — по дисплейной шкале')
  // Левая колонка читается с левого края: прежнее центрирование снято.
  const introRule = rule(donateStyles, '.donate__intro', '.donate__intro')
  assert.match(introRule, /justify-items:\s*start/)
  assert.match(introRule, /text-align:\s*start/)
})

// ── 8. Регрессия примитива AppButton ───────────────────────────────────────────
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
