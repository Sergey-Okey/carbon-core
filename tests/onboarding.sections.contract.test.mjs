// Контрактные проверки двух переделанных секций лендинга (#collab, #donate) и
// расширения примитива AppButton пропом `href`. Проверяются исходники SFC, а
// не рантайм: решение зафиксировано в разметке/скрипте/стилях, и тест должен
// упасть, если кто-то вернёт в секции цену, подписку, «ранний доступ», живые
// контролы внутри декоративной доски, CSS-нарисованную мини-доску вместо
// реальных кадров или сломает семантику radiogroup в переключателе доната.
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
// Стили #collab — отдельный регион: запрет hover/focus/pointer действует только
// на декорацию доски, в #donate переключатель обязан их иметь.
const collabStyles = between(
  onboarding,
  '\n.collab {',
  '// ── Седьмая секция — полоса поддержки',
  'стили #collab'
)
const donateStyles = between(
  onboarding,
  '// ── Седьмая секция — полоса поддержки',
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
  assert.ok(revealCount >= 4, `в #collab должно быть несколько reveal-узлов, найдено ${revealCount}`)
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
  // удалён из разметки и стилей — единственная подпись под кадром это
  // .collab__note, она же остаётся видимым текстом для скринридера.
  assert.doesNotMatch(collabMarkup, /collab__board-desc/,
    'дубль описания доски запрещён: подпись под кадром одна')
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
  // кадр ограничен 1040 px, и на узких экранах cqi не доживает даже до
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
  // Конечное состояние покоя = кадр A: B выключенopacity 0 статически, без JS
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

test('подпись под доской — утверждённый текст, без TODO и без дубля', () => {
  const note = openingTag(collabMarkup, '<p class="collab__note"', 'подпись под кадром')
  assert.match(note, /data-collab-reveal/, 'подпись остаётся узлом reveal-анимации')
  assert.match(collabMarkup, /Кадр из приложения: этап «Восстановление» перетащили вверх по холсту,[\s\S]*?связь перерисовалась\. Курсоры — демо-участники, на живой доске они[\s\S]*?выглядят так же\./,
    'подпись обязана стоять дословно по согласованной формулировке')
  assert.doesNotMatch(collabMarkup, /TODO\(copy\)/, 'маркер ожидания копирайта снят редакцией')
  // Старая формулировка и удалённый дубль не должны возвращаться в видимом тексте.
  const collabVisible = collabMarkup.replace(/<!--[\s\S]*?-->/g, '')
  assert.doesNotMatch(collabVisible, /Курсоры двигаются в демо/,
    'старая формулировка не должна рендериться')
  assert.doesNotMatch(collabVisible, /Пример: два участника работают на одной доске/,
    'дубль описания над кадром не должен вернуться')
  // Единственная подпись: .collab__note идёт после самой доски в DOM.
  assert.ok(collabMarkup.indexOf('data-collab-board') < collabMarkup.indexOf('class="collab__note"'),
    'подпись стоит под кадром')
})

// ── 5. Движение ────────────────────────────────────────────────────────────────
test('в CSS новых секций нет зацикленных анимаций и универсальных переходов', () => {
  assert.doesNotMatch(newStyles, /@keyframes/, 'новые @keyframes')
  assert.doesNotMatch(newStyles, /animation:\s*[a-z]/i, 'CSS-анимация в новых секциях')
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

// ── 5c. Переключатель доната: radiogroup с локальной реализацией ───────────────
test('переключатель способа — radiogroup с двумя radio и roving tabindex', () => {
  assert.doesNotMatch(donateMarkup, /donate__channel/, 'двухколоночные «каналы» из старой версии запрещены')
  assert.doesNotMatch(newStyles, /\.donate__channels\b/, 'старые стили каналов удалены')

  const group = openingTag(donateMarkup, 'role="radiogroup"', 'группа переключателя')
  assert.match(group, /aria-label="Способ поддержки"/)
  assert.match(donateMarkup, /v-for="method in donateMethods"/, 'опции рендерятся циклом')
  assert.match(donateMarkup, /role="radio"/)
  const optionsData = between(script, 'const donateMethods = [', '] as const', 'опции переключателя')
  assert.equal((optionsData.match(/value:/g) ?? []).length, 2, 'опции ровно две')
  assert.match(optionsData, /'cloudtips'/)
  assert.match(optionsData, /'usdt'/)
  assert.match(donateMarkup, /:aria-checked="donateMethod === method\.value"/)
  assert.match(donateMarkup, /:tabindex="donateMethod === method\.value \? 0 : -1"/,
    'roving tabindex: в табе только активная опция')
  assert.match(donateMarkup, /@click="selectDonateMethod\(method\.value, \$event\)"/)
  assert.match(donateMarkup, /@keydown="onDonateRadioKeydown"/)

  // Локальный блок, а не новый компонент: семантика AppSegmentedControl
  // воспроизведена внутри секции.
  assert.equal((donateMarkup.match(/AppSegmentedControl/g) ?? []).length, 0,
    'переключатель не должен уезжать в отдельный компонент')

  // Переключение меняет только видимую половину, без роутинга.
  assert.match(donateMarkup, /v-if="donateMethod === 'cloudtips'"/)
  assert.match(donateMarkup, /<template v-else>/)
  assert.doesNotMatch(donateMarkup, /NuxtLink|router\.push|useRouter/, 'переключатель не роутит')
})

test('стрелки switchают опцию и двигают фокус; состояние стартует с CloudTips', () => {
  assert.match(script, /const donateMethod = ref<DonateMethod>\('cloudtips'\)/)
  const handler = between(script, 'function onDonateRadioKeydown', '\n}', 'обработчик стрелок')
  assert.match(handler, /event\.key !== 'ArrowRight' && event\.key !== 'ArrowLeft' return|!== 'ArrowLeft'\) return/)
  assert.match(handler, /event\.preventDefault\(\)/, 'стрелки внутри radiogroup не скроллят страницу')
  assert.match(handler, /ArrowRight/)
  assert.match(handler, /closest\('\[role="radiogroup"\]'\)/)
  assert.match(handler, /querySelectorAll[\s\S]*?\[role="radio"\]/)
  assert.match(handler, /\.focus\(\)/, 'после switchа фокус обязан переехать на новую опцию')
})

test('фокус идёт за выбором: клик тоже переводит DOM-фокус на сегмент капли', () => {
  // Кольцо :focus-visible обязано стоять там же, где aria-checked и капля.
  // Safari не фокусит кнопку кликом, а синтетический click() (playwright,
  // скрипт приёмки) оставляет фокус на прежнем сегменте — поэтому обработчик
  // сам просит фокус на currentTarget.
  const selector = between(script, 'function selectDonateMethod', '\n}', 'обработчик выбора способа')
  assert.match(selector, /donateMethod\.value = value/)
  assert.match(selector, /event\?\.currentTarget/, 'клик-хендлер принимает событие')
  assert.match(selector, /target\.focus\(\{ preventScroll: true \}\)/,
    'выбранный сегмент получает DOM-фокус без прыжка прокрутки')

  const ctaHandler = /@click="selectDonateMethod\(method\.value, \$event\)"/
  assert.match(donateMarkup, ctaHandler, 'шаблон обязан передавать событие в обработчик')
})

test('капля остаётся внутри трека и не перехватывает ввод', () => {
  const switchRule = rule(donateStyles, '.donate__switch', '.donate__switch')
  assert.match(switchRule, /@include\s+glass/, 'трек — жидкое стекло из миксина')
  assert.match(switchRule, /@include\s+nest-shell\(var\(--radius-full\),\s*var\(--space-1\)\)/)
  assert.match(switchRule, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/,
    'две колонки без gap: translateX(100%) смещает каплю ровно на половину')
  assert.match(switchRule, /minmax\(0, 1fr\)/)

  const drop = rule(donateStyles, '.donate__drop', '.donate__drop')
  assert.match(drop, /@include\s+nest-item/, 'вложенный радиус капли — из шелла трека')
  assert.match(drop, /box-sizing:\s*border-box/)
  assert.match(drop, /inset-inline-start:\s*var\(--nest-pad\)/)
  assert.match(drop, /inline-size:\s*calc\(50% - var\(--nest-pad\)\)/,
    'абсолютный процент резолвится по padding-box — ширина колонки минус пад')
  assert.match(drop, /translateX\(100%\)/, 'вторая опция — сдвигом, а не второй позицией')
  assert.match(drop, /pointer-events:\s*none/, 'капля не перехватывает клики')
  assert.match(drop, /will-change:\s*transform/)
  assert.doesNotMatch(drop, /will-change:\s*all|transition:\s*all/, 'универсальные слои запрещены')
  assert.match(drop, /transition:\s*transform var\(--duration-emphasized\) var\(--ease-emphasized\)/,
    'пружинный ease — из токенов движения')
})

test('опции переключателя — touch-target, focus-visible и hover под медиа-гардом', () => {
  const radio = rule(donateStyles, '.donate__radio', '.donate__radio')
  assert.match(radio, /min-block-size:\s*var\(--touch-target\)/)
  assert.match(radio, /@include\s+text-ellipsis/, 'подпись — одна строка')
  assert.match(radio, /min-width:\s*0/, 'сжимаемая grid-колонка обязана давать себя уменьшать')
  assert.match(radio, /@media \(hover: hover\) and \(pointer: fine\)/, 'hover — только для hover-устройств')
  assert.match(radio, /:focus-visible\s*\{[\s\S]*?outline:\s*2px solid/,
    'focus-visible обязателен: переключатель — живой контрол')

  const pane = rule(donateStyles, '.donate__pane', '.donate__pane')
  assert.match(pane, /min-width:\s*0/)
})

test('reduced-motion выключает перетекание капли, неон остаётся', () => {
  const reduced = between(
    donateStyles,
    '@media (prefers-reduced-motion: reduce)',
    '\n}',
    'reduced-motion блок доната'
  ) + '}'
  assert.match(reduced, /\.donate__drop,\s*\.donate__radio\s*\{\s*transition:\s*none/,
    'при reduce переключение мгновенное')
  // Сам неон — статические стили, они не в этом блоке и не должны в него попадать.
  const drop = rule(donateStyles, '.donate__drop', '.donate__drop')
  assert.match(drop, /box-shadow:[\s\S]*#2563EB/, 'неоновая кромка капли остаётся при reduce')
})

test('светлая тема: неон капли — цветная кромка и тень, а не glow поверх', () => {
  // На белом стекле полупрозрачная серо-голубая капля не читалась. Та же
  // палитра color-mix от #2563EB/#7aa2ff, но логика инвертирована: кромка и
  // тень цветные, блик — светлый срез.
  const light = rule(donateStyles, '.light-theme', 'блок .light-theme доната')
  const dropLight = /donate__drop\s*\{([\s\S]*?)&::after/.exec(light)
  assert.ok(dropLight, 'у капли есть светлая ветка')
  assert.match(dropLight[1], /background:\s*color-mix\(in srgb, #7aa2ff 18%, var\(--color-surface-1\)\)/,
    'светлая капля тонирована тем же #7aa2ff, а не серой surface-3')
  assert.match(dropLight[1], /border:\s*1px solid color-mix\(in srgb, #2563EB 55%, transparent\)/,
    'кромка — цветная граница вместо glow')
  assert.match(dropLight[1], /box-shadow:[\s\S]*?0 4px 14px color-mix\(in srgb, #2563EB 26%, transparent\)/,
    'тень — цветная, из той же пары hex')
  assert.match(light, /outline:\s*2px solid color-mix\(in srgb, #2563EB 78%, transparent\)/,
    'кольцо фокуса на белом гуще, чем в тёмной теме')
  // Новые hex запрещены даже в светлой ветке.
  const extraHex = [...light.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0])
  for (const hex of extraHex) {
    assert.ok(['#2563EB', '#7aa2ff'].includes(hex), `вне прецедента: ${hex}`)
  }
})

test('хинты способов — согласованные формулировки дословно', () => {
  assert.match(donateMarkup, /Откроется страница CloudTips — там выбираете сумму и платите[\s\S]*?картой или через СБП\./,
    'хинт CloudTips обязан стоять по утверждённому тексту')
  assert.doesNotMatch(donateMarkup, /уйдёте на страницу CloudTips/,
    'старая формулировка хинта CloudTips не должна возвращаться')
  assert.match(donateMarkup, /Переводите в сети TRC-20: в другой сети USDT не вернуть\./,
    'предупреждение о сети стоит под адресом USDT')
  // Под адресом, до статуса копирования.
  assert.ok(
    donateMarkup.indexOf('class="donate__addr"') < donateMarkup.indexOf('Переводите в сети TRC-20') &&
    donateMarkup.indexOf('Переводите в сети TRC-20') < donateMarkup.indexOf('class="donate__status"'),
    'хинт сети идёт сразу под адресом'
  )
})

test('десктоп: адрес и кнопка в одну строку, у адреса ellipsis; на телефоне — колонка', () => {
  const desktopBlock = rule(donateStyles, '@include desktop', 'десктопный компактор #donate')
  assert.match(desktopBlock, /\.donate__addr\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto/,
    'две колонки: адрес растягивается, кнопка прижата справа')
  const valueMatch = /\.donate__addr-value\s*\{[\s\S]*?\n  \}/.exec(desktopBlock)
  assert.ok(valueMatch, 'на десктопе у адреса есть своё правило')
  const valueBlock = valueMatch[0]
  assert.match(valueBlock, /@include\s+text-ellipsis/, 'адрес — одна строка с усечением')
  assert.match(valueBlock, /min-width:\s*0/, 'сжимаемая grid-колонка обязана давать себя уменьшать')
  assert.match(desktopBlock, /\.donate__copy-slot\s*\{[^}]*grid-row:\s*2/,
    'кнопка стоит на строке адреса, а не растянута по двум')
  assert.match(desktopBlock, /\.donate__copy-slot\s*\{[^}]*justify-self:\s*end/,
    'кнопка — у правого края панели')

  // База (телефон) остаётся колонкой: одна колонка грида.
  const addrBase = rule(donateStyles, '.donate__addr', 'адрес USDT (база)')
  assert.match(addrBase, /grid-template-columns:\s*minmax\(0, 1fr\)/)

  // Панель подгоняется под контент: без прежних 640 px мёртвой ширины.
  const panelRule = rule(donateStyles, '.donate__panel', '.donate__panel')
  assert.match(panelRule, /max-inline-size:\s*560px/)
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

test('концентрические радиусы идут через nest-shell/nest-item', () => {
  // Кадр доски наследует шелл от .hero-shot (проверено выше), свои радиусы у
  // него быть не должно.
  const frameRule = rule(collabStyles, '.collab__frame', '.collab__frame')
  assert.doesNotMatch(frameRule, /border-radius/, 'у кадра нет своего border-radius — радиус наследуется')

  const panelRule = rule(donateStyles, '.donate__panel', '.donate__panel')
  assert.match(panelRule, /@include\s+nest-shell\(var\(--radius-lg\),\s*var\(--space-4\)\)/)
  const dropRule = rule(donateStyles, '.donate__drop', '.donate__drop')
  assert.match(dropRule, /@include\s+nest-item/)
  const radioRule = rule(donateStyles, '.donate__radio', '.donate__radio')
  assert.match(radioRule, /@include\s+nest-item/)
  assert.doesNotMatch(radioRule, /border-radius/, 'у radio нет своего border-radius — только вложенный')
})

test('сжимаемые дети grid не лезут из колонок', () => {
  // min-width: 0 обязателен всюду, где текст живёт в minmax(0, 1fr)-колонке или
  // в пилюле фиксированной ширины.
  const addrRule = rule(donateStyles, '.donate__addr', '.donate__addr')
  assert.match(addrRule, /min-width:\s*0/)
  const hintRule = rule(donateStyles, '.donate__hint', '.donate__hint')
  assert.match(hintRule, /min-width:\s*0/)
  const titleRule = rule(donateStyles, '.donate__title', '.donate__title')
  assert.match(titleRule, /@include\s+text-ellipsis/)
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
