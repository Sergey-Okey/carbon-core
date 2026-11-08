import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

// Тикет 0005: мобильная доска агента собрана с нуля по референсу владельца —
// чёрный точечный холст, матрица-волна в пустом чате, плавающая карточка
// разговора с градиентом от акцента. Контракты — по коду, без запуска браузера.
// Тикет 0006 (раунд 2): фраза дня вместо «Тими», карточка в край и её
// спуск за спрятанным меню, свайп по карточке и скрытие меню через
// ui.store, широкая волна с дрейфом по всему холсту.
// Тикет 0008 (раунд 4): пилюля-инпут убрана — тело панели само стало
// полем ввода; в диалоге и с первого события input панель сужается
// 40dvh → 20dvh, круглая отправка выровнена по нижней кромке поля.

const hubFiles = [
  'components/ai/TimiHub.vue',
  'components/ai/TimiPanel.vue',
  'components/ai/TimiMessage.vue',
]

test('timi hub is wired into pages/index.vue mobile branch only', async () => {
  const index = await read('pages/index.vue')

  // Хаб рендерится только в мобильной ветке (<768), десктоп — прежний BranchFlow.
  assert.match(index, /<LazyTimiHub v-if="isMobileViewport" \/>/)
  assert.match(index, /<LazyBranchFlow v-else \/>/)
  assert.match(index, /window\.innerWidth < 768/)
  assert.match(index, /addEventListener\('resize', checkViewport\)/)
  assert.match(index, /removeEventListener\('resize', checkViewport\)/)

  // Больше нигде в страницах хаб не подключён.
  const pages = (await readdir(join(root, 'pages'))).filter((name) => name.endsWith('.vue'))
  for (const page of pages) {
    if (page === 'index.vue') continue
    const source = await read(`pages/${page}`)
    assert.doesNotMatch(source, /TimiHub/, `TimiHub замечен в pages/${page}`)
  }
})

test('agent card follows the owner reference: 44px token, 40dvh, edge to edge', async () => {
  const tokens = await read('assets/styles/tokens/_radius.scss')
  const panel = await read(hubFiles[1])

  // Новый токен радиуса карточки — 44px, единственный добавленный токен
  // (явный запрос владельца), и он применён к карточке.
  assert.match(tokens, /--border-radius-agent: 44px;/)
  assert.match(tokens, /--radius-agent: var\(--border-radius-agent\);/)
  assert.match(panel, /border-radius: var\(--radius-agent\)/)

  // Карточка плавающая: высота 40dvh (dvh, не vh — клавиатура). Раунд 4
  // (тикет 0008): в диалоге и с первого ввода сужается вдвое — 20dvh.
  assert.match(panel, /block-size: 40dvh;/)
  assert.match(panel, /&\.is-compact \{\s*block-size: 20dvh;/)

  // Тикет 0006 (решение 3): карточка в край — inset-inline 0, радиус 44px
  // и зазор снизу var(--space-2) сохранены (зазор — в замках спуска ниже).
  assert.match(panel, /inset-inline: 0;/)
  assert.doesNotMatch(panel, /inset-inline: var\(--space-3\)/)

  // Тело-поле: кнопка отправки выровнена по нижней кромке поля
  // (align-items: flex-end — решение «прижаты к низу» из раунда 1).
  assert.match(panel, /align-items: flex-end/)

  // Низ не резервируем дважды: табар вычтен layout'ом (--app-main-pad-bottom),
  // холст не знает высоту таббара (ловушка живой проверки 0002). Карточка
  // с раунда 15 (тикет 0019, решение владельца «зазор 3px от навбара»)
  // ставится от видимой полосы — это fixed-оверлей вне потока, двойного
  // резерва в нём нет.
  const hub = await read(hubFiles[0])
  assert.doesNotMatch(hub, /--board-tabbar-height/)
})

test('card follows the menu: descends to the screen bottom when it hides', async () => {
  const panel = await read(hubFiles[1])

  // Карточка прижата к вьюпорту: предки до самой полосы резерва закрывают
  // низ overflow hidden, спуск к кромке экрана из потока невозможен.
  assert.match(panel, /position: fixed/)

  // Геометрия «меню видно»: карточка на 3px над видимой полосой навбара —
  // calc(var(--board-tabbar-height) + 3px). Раунд 15 (тикет 0019) прошёл
  // три правки по слову владельца: 20px → 8px → вплотную к резерву → 3px от
  // навбара. Формула на резерве дока (--board-island-*) снята решением
  // владельца: fixed-карточка вне потока, резерв скроллу ленты не дублируется.
  assert.match(
    panel,
    /inset-block-end: calc\(var\(--board-tabbar-height\) \+ 3px\);/,
  )
  assert.doesNotMatch(
    panel,
    /inset-block-end: calc\([^)]--space-3[^)]*\)/,
    'карточка снова отодвинута от навбара на --space-3 сверх зазора',
  )
  assert.doesNotMatch(
    panel,
    /inset-block-end: calc\([^)]--space-2[^)]*\)/,
    'карточка снова отодвинута от резерва на --space-2 — владелец просил плотнее',
  )

  // Меню скрыто — карточка у нижнего края экрана с зазором --space-2;
  // спуск и подъём плавные, на токенах движения, без transition: all.
  // Раунд 4: тем же транзишеном анимировано сужение высоты (block-size
  // перечислен явно рядом с inset-block-end).
  assert.match(panel, /'is-menu-hidden': uiStore\.mobileMenuHidden/)
  assert.match(panel, /&\.is-menu-hidden \{\s*inset-block-end: var\(--space-2\)/)
  assert.match(
    panel,
    /transition: inset-block-end var\(--duration-normal\) var\(--ease-emphasized\), block-size var\(--duration-normal\) var\(--ease-emphasized\);/,
  )
  assert.doesNotMatch(panel, /transition:\s*all/)
})

test('card top row wires plus to restart and eraser to clear, send sits at the field bottom', async () => {
  const panel = await read(hubFiles[1])

  // Круглый «плюс» = новый чат (newChat useTimi, раунд 9 тикет 0013:
  // раньше перезаписывал единственный разговор, теперь плодит чат), справа
  // «очистить чат» (clear). Раунд 4: обе кнопки ещё и сбрасывают сужение —
  // пустой чат снова 40dvh.
  assert.match(panel, /aria-label="Новый чат"/)
  assert.match(panel, /aria-label="Новый чат"\s*\n\s*@click\.stop="handleRestart"/)
  assert.match(panel, /aria-label="Очистить чат"\s*\n\s*@click\.stop="handleClear"/)
  assert.match(
    panel,
    /function handleRestart\(\) \{\s*draft\.value = ''\s*narrowed\.value = false\s*(?:\/\/[^\n]*\n\s*)+newChat\(\)/,
  )
  assert.match(
    panel,
    /function handleClear\(\) \{\s*draft\.value = ''\s*narrowed\.value = false\s*clear\(\)/,
  )

  // Отправка — Enter в поле и белая круглая кнопка в теле панели, справа
  // от textarea, выровнена по нижней кромке поля (вне textarea).
  assert.match(panel, /@keydown\.enter\.exact\.prevent="submit"/)
  assert.match(panel, /aria-label="Отправить"/)
  const body = panel.match(/<div class="timi-panel__body"[^>]*>([\s\S]*?)\n {4}<\/div>/)
  assert.ok(body, 'нет тела панели .timi-panel__body')
  assert.match(body[1], /<textarea/, 'в теле панели нет textarea')
  assert.match(body[1], /timi-panel__send/, 'в теле панели нет круглой кнопки отправки')
  assert.ok(
    body[1].indexOf('timi-panel__send') > body[1].indexOf('timi-panel__input'),
    'кнопка отправки не после поля — не прижата к нижней кромке справа',
  )
  assert.match(body[1], /@click\.stop="submit"/)

  // Круглые кнопки — не меньше строки касаний.
  assert.match(panel, /--touch-target/)
})

test('fix round 0010: send button icon is ArrowUp from lucide-vue-next', async () => {
  const panel = await read(hubFiles[1])

  // Тикет 0010 (фикс-раунд): иконка отправки — ArrowUp из lucide-vue-next.
  // Обновлять, не удалять: замена иконки ломает визуальный контракт карточки.
  assert.match(panel, /import \{[^}]*\bArrowUp\b[^}]*\} from 'lucide-vue-next'/)
  const body = panel.match(/<div class="timi-panel__body"[^>]*>([\s\S]*?)\n {4}<\/div>/)
  assert.ok(body, 'нет тела панели .timi-panel__body')
  assert.match(body[1], /timi-panel__send[\s\S]*?<ArrowUp/)
})

test('fix round 0011: device taps, honest disabled, empty title, tap-focus', async () => {
  const panel = await read(hubFiles[1])

  // touch-action: manipulation на карточке, круглых кнопках, отправке и
  // поле — тап без задержки double-tap zoom на устройстве (причина
  // «кнопки не рабочие» из замера владельца).
  const root = panel.match(/\.timi-panel \{([\s\S]*?)\n\}/)
  assert.ok(root, 'нет корневого блока .timi-panel')
  assert.match(root[1], /touch-action: manipulation/)
  const round = panel.match(/\.timi-panel__round \{([\s\S]*?)\n\}/)
  assert.ok(round, 'нет стилей круглой кнопки')
  assert.match(round[1], /touch-action: manipulation/)
  const send = panel.match(/\.timi-panel__send \{([\s\S]*?)\n\}/)
  assert.ok(send, 'нет стилей кнопки отправки')
  assert.match(send[1], /touch-action: manipulation/)
  const input = panel.match(/\.timi-panel__input \{([\s\S]*?)\n\}/)
  assert.ok(input, 'нет стилей поля')
  assert.match(input[1], /touch-action: manipulation/)

  // Честный disabled в пустом чате: «плюс» — когда нет сообщений и пуст
  // черновик, «очистить» — когда нет сообщений; aria-disabled дублирует
  // нативный disabled для ясности. Приглушение — по образцу AppButton.
  assert.match(panel, /:disabled="isRestartDisabled"/)
  assert.match(panel, /:aria-disabled="isRestartDisabled"/)
  assert.match(panel, /:disabled="isClearDisabled"/)
  assert.match(panel, /:aria-disabled="isClearDisabled"/)
  assert.match(
    panel,
    /const isRestartDisabled = computed\(\(\) => messages\.value\.length === 0 && draft\.value === ''\)/,
  )
  assert.match(panel, /const isClearDisabled = computed\(\(\) => messages\.value\.length === 0\)/)
  assert.match(round[1], /&:disabled \{\s*opacity: 0\.45;\s*cursor: not-allowed;/)

  // Заголовок до первого сообщения пользователя пуст (роль status остаётся),
  // после — текст первого сообщения; ошибка видима в обоих состояниях.
  // Комментарии цитируют убранные строки для истории решения — проверяем код.
  const code = panel.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
  assert.match(panel, /firstUserMessage\.value\?\.text \?\? ''/)
  assert.doesNotMatch(code, /Рядом — готов помочь/)
  assert.doesNotMatch(code, /Тими печатает…/)
  assert.match(panel, /if \(status\.value === 'error'\) return TIMI_ERROR_TOPIC/)

  // Тап по телу фокусирует поле; click после свайпа глушится флагом,
  // чтобы жест меню не открывал клавиатуру следом.
  assert.match(panel, /class="timi-panel__body" @click="focusField"/)
  assert.match(panel, /function focusField\(\) \{\s*if \(swipeMoved\)/)
  assert.match(panel, /if \(Math\.abs\(dy\) >= threshold\) swipeMoved = true/)
})

test('panel body is the input field; first input narrows the card to 20dvh', async () => {
  const panel = await read(hubFiles[1])

  // Раунд 4 (тикет 0008): скрытая пилюля и логика тап-чтобы-раскрыть
  // удалены совсем — тело панели под верхним рядом стало полем ввода.
  assert.doesNotMatch(panel, /timi-panel__row/)
  assert.doesNotMatch(panel, /timi-panel__field/)
  assert.doesNotMatch(panel, /fieldOpen|openField|collapseField/)
  assert.doesNotMatch(panel, /@focusin/)

  // Поле — прозрачная textarea на всё тело: чернила холста --timi-ink,
  // плейсхолдер виден в пустом чате, минимальная высота — строка касаний,
  // стеклянная пилюля больше не рисуется. Раунд 7 (тикет 0011): обводку
  // фокуса убрали по запросу владельца. Раунд 9 (тикет 0013), пункты 1–2:
  // плейсхолдер приведён к общему размеру проекта (--text-md, 16px)
  // и получил отступ слева --space-2; раунд 10 (тикет 0014): набор —
  // тот же размер, что и подсказка.
  const input = panel.match(/\.timi-panel__input \{([\s\S]*?)\n\}/)
  assert.ok(input, 'нет стилей поля .timi-panel__input')
  assert.match(input[1], /background: transparent/)
  assert.match(input[1], /color: var\(--timi-ink/)
  assert.match(input[1], /min-block-size: var\(--touch-target\)/)
  assert.match(input[1], /resize: none/)
  assert.match(input[1], /padding-inline: var\(--space-2\) 0;/)
  // Правка владельца 2026-11-07: мобильный браузер зумит фокус на поле
  // с шрифтом <16px — поле держит 16px, а не наследует 14px. Тикет 0010
  // просил 32px; раунд 10 (тикет 0014) владелец отменил крупный шрифт:
  // набор = подсказка — --text-md (1rem = 16px).
  assert.match(input[1], /font-size: var\(--text-md\)/)
  assert.doesNotMatch(input[1], /--text-3xl/, '32px набора вернулся — раунд 10 его отменил')
  assert.match(input[1], /&::placeholder/)
  const ph = input[1].match(/&::placeholder \{([\s\S]*?)\n {2}\}/)
  assert.ok(ph && /font-size: var\(--text-md\)/.test(ph[1]), 'плейсхолдер не 16px')
  assert.doesNotMatch(input[1], /&:focus-visible/, 'обводка поля вернулась — раунд 7 её убрал')

  // Триггер сужения — первое событие input на textarea («как начинаешь
  // вводить»), не «после отправки»; сообщения в ленте тоже держат узкой.
  assert.match(panel, /@input="onInput"/)
  assert.match(panel, /function onInput\(\) \{\s*narrowed\.value = true/)
  assert.match(
    panel,
    /const isCompact = computed\(\(\) => narrowed\.value \|\| messages\.value\.length > 0\)/,
  )
  assert.match(panel, /'is-compact': isCompact/)

  // Высоты: пусто и не вводит — 40dvh; вводит или есть сообщения — 20dvh;
  // переход на токенах движения (block-size явно, не transition: all);
  // prefers-reduced-motion переключает сразу.
  assert.match(panel, /block-size: 40dvh;/)
  assert.match(panel, /&\.is-compact \{\s*block-size: 20dvh;/)
  assert.match(panel, /block-size var\(--duration-normal\) var\(--ease-emphasized\)/)
  assert.doesNotMatch(panel, /transition:\s*all/)
  assert.match(panel, /\.timi-panel\.is-compact \{\s*transition: none;/)

  // Круглая кнопка отправки — раунд 9 (тикет 0013): чуть больше строки
  // касаний — 48px (--space-12); aria-label сохранён, иконка следует за
  // --timi-accent (акцент с подмесом красного), фолбэк — чистый акцент.
  const send = panel.match(/\.timi-panel__send \{([\s\S]*?)\n\}/)
  assert.ok(send, 'нет стилей кнопки отправки')
  assert.match(send[1], /inline-size: var\(--space-12\)/)
  assert.match(send[1], /block-size: var\(--space-12\)/)
  assert.match(send[1], /border-radius: var\(--radius-full\)/)
  assert.match(send[1], /color: var\(--timi-accent, var\(--color-accent\)\)/)
})

test('canvas title is a call-to-action to Timi: ten verbatim lines, day of year mod 10', async () => {
  const composable = await read('composables/useTimi.ts')
  const hub = await read(hubFiles[0])

  // Раунд 9 (тикет 0013), пункт 3: «заголовки сверху — не просто
  // мотивационные, нужны призывы написать агенту». Десять CTA-строк
  // Перы живут в useTimi дословно; механизм выбора — день года по
  // модулю десяти, смена в полночь. Обновлять, не удалять: подмена
  // строк ломает голос хаба.
  const phrases = [
    'Спросите Тими, с чего начать сегодня',
    'Расскажите Тими о задаче — он разложит её по шагам',
    'Попросите Тими собрать привычки в один маршрут',
    'Спросите Тими, как уложить день в график',
    'Тими подскажет, какое дело стоит сделать первым',
    'Доверьте Тими разбор прошедшей недели',
    'Начните диалог: спросите Тими о самой сложной задаче',
    'Попросите Тими упростить большой план',
    'Спросите Тими, что откладывать нельзя',
    'Тими соберёт разрозненные дела в список — напишите ему',
  ]
  assert.match(composable, /export const TIMI_DAY_PHRASES = \[/)
  const block = composable.match(/TIMI_DAY_PHRASES = \[([\s\S]*?)\] as const/)
  assert.ok(block, 'нет экспорта TIMI_DAY_PHRASES')
  const lines = block[1].split('\n').filter((line) => line.trim().startsWith("'"))
  assert.equal(lines.length, 10, 'призывов должно быть ровно десять')
  for (const phrase of phrases) {
    assert.ok(composable.includes(`'${phrase}'`), `призыв не найден дословно: «${phrase}»`)
  }
  // Мотивационные цитаты раунда 2 не вернутся: замок снят владельцем.
  assert.doesNotMatch(composable, /Возможности не приходят сами/)

  // Выбор детерминированный: день года по модулю десяти, без хранилища.
  assert.match(composable, /export function dayOfYear/)
  assert.match(composable, /dayOfYear\(now\) % TIMI_DAY_PHRASES\.length/)

  // Заголовок холста — фраза дня, не «Тими»; в полночь фраза меняется
  // (таймер до полуночи в хабе, без localStorage).
  assert.match(hub, /\{\{ phraseOfDay \}\}/)
  assert.match(hub, /timiPhraseOfDay/)
  // Заголовок холста по-прежнему фраза дня, а не имя агента. Раунд 23
  // (тикет 0020): на десктопе у окна появилась собственная шапка с
  // названием «Тими» — это заголовок окна, не заголовок холста.
  assert.doesNotMatch(hub, /class="timi-hub__name">Тими</)
  assert.match(hub, /class="timi-hub__bar-name">Агент Тими<\/h2>/)
  assert.match(hub, /<header v-if="!isMobile" class="timi-hub__bar">/)
  assert.match(hub, /setHours\(24, 0, 0, 0\)/)
})

test('fix round 0016: the call-to-action hides once the talk starts, agent replies are signed', async () => {
  const hub = await read(hubFiles[0])
  const message = await read(hubFiles[2])

  // Раунд 12 (тикет 0016): диалог начат — заголовок-призыв уходит вместе
  // с небом, лента получает всё место; очистка чата возвращает его.
  assert.match(hub, /<header v-if="!messages\.length" class="timi-hub__head">/)

  // Подпись — только у ответов агента: имя под пузырём, сообщения
  // человека не подписываем (решение владельца). Обновлять, не удалять:
  // возврат подписи под сообщениями пользователя против воли владельца.
  assert.match(
    message,
    /<span v-if="message\.role === 'agent'" class="timi-message__sign">Тими<\/span>/,
  )
  assert.doesNotMatch(message, /v-if="message\.role === 'user'"[\s\S]{0,120}__sign/)

  // Пузырь и подпись — отдельные узлы обёртки: стекло и текст живут
  // на пузыре, подпись — meta-text под ним.
  assert.match(message, /class="timi-message__bubble"/)
  assert.match(message, /&__sign \{[\s\S]*?@include meta-text/)
})

test('fix round 0019: feed hugs the screen edges', async () => {
  const hub = await read(hubFiles[0])

  // Раунд 15 (тикет 0019): пузыри в 3px от края экрана — боковой отступ
  // ленты --space-3 → --space-2 → 3px по финальному слову владельца.
  // Возврат 8px/12px против воли владельца — замок.
  const feed = hub.match(/\.timi-hub__feed \{([\s\S]*?)\n\}/)
  assert.ok(feed, 'нет стилей ленты .timi-hub__feed')
  assert.match(feed[1], /padding-inline: 3px;/)
  assert.doesNotMatch(feed[1], /padding-inline: var\(--space-[23]\)/)
})

test('fix round 0018: sides restored — user right, Timi left, signature above', async () => {
  const message = await read(hubFiles[2])

  // Раунд 13 (тикет 0017) растянул пузыри на всю ленту — владельцу не
  // подошло: раунд 14 вернул стороны (ответы Тими слева, сообщения
  // человека справа) с потолком 85% и перенёс подпись «Тими» над пузырём.
  // Замок 0017 перевёрнут по решению владельца, не удалён.
  assert.match(message, /max-inline-size:\s*85%/)
  assert.match(message, /&--agent \{\s*align-self: flex-start/)
  assert.match(message, /&--user \{\s*align-self: flex-end/)
  assert.doesNotMatch(message, /inline-size:\s*100%/, 'пузыри снова растянуты на всю ленту')

  // Подпись идёт ДО пузыря: в разметке span __sign стоит перед __bubble.
  const signIdx = message.indexOf('timi-message__sign')
  const bubbleIdx = message.indexOf('timi-message__bubble')
  assert.ok(signIdx !== -1 && bubbleIdx !== -1, 'нет подписи или пузыря')
  assert.ok(signIdx < bubbleIdx, 'подпись «Тими» снова под пузырём — раунд 14 перенёс её наверх')
})

test('menu hides while the dialog runs, swipe on the card brings it back', async () => {
  const store = await read('stores/ui.store.ts')
  const nav = await read('components/base/TheNavbar.vue')
  const panel = await read(hubFiles[1])
  const hub = await read(hubFiles[0])

  // Решение 4 (тикет 0006): состояние — только в ui.store, не персистируется.
  assert.match(store, /const mobileMenuHidden = ref\(false\)/)
  assert.match(store, /function setMobileMenuHidden\(value: boolean\)/)
  assert.match(store, /omit: \['showAiAgent', 'mobileMenuHidden'\]/)

  // Диалог начат — хаб прячет меню; чат очищен до нуля — возвращает.
  assert.match(hub, /setMobileMenuHidden\(true\)/)
  assert.match(hub, /setMobileMenuHidden\(false\)/)

  // Навбар: плавный спуск transform + opacity на токенах движения,
  // visibility hidden переключается после транзишена — скрытый бар
  // не ловит фокус и тапы. Только мобильная ветка.
  assert.match(nav, /'is-hidden': isMobile && uiStore\.mobileMenuHidden/)
  const hidden = nav.match(/&\.is-hidden \{([\s\S]*?)\n {4}\}/)
  assert.ok(hidden, 'нет ветки .is-hidden в мобильной стилизации навбара')
  assert.match(hidden[1], /transform: translateY\(100%\)/)
  assert.match(hidden[1], /opacity: 0/)
  assert.match(hidden[1], /visibility: hidden/)
  assert.match(hidden[1], /visibility 0s linear var\(--duration-normal\)/)
  assert.match(hidden[1], /--ease-emphasized/)
  assert.doesNotMatch(nav, /transition:\s*all/)

  // Жест на корне панели: touchstart/touchend, порог по вертикали — токен
  // --space-12, горизонтальный свайп не перехватывается (|dx| < |dy|).
  assert.match(panel, /@touchstart\.passive="onTouchStart"/)
  assert.match(panel, /@touchend\.passive="onTouchEnd"/)
  assert.match(panel, /getPropertyValue\('--space-12'\)/)
  assert.match(panel, /Math\.abs\(dx\) >= Math\.abs\(dy\)/)

  // Свайп вверх возвращает меню, свайп вниз прячет — в любом состоянии
  // чата, включая пустой (раунд 11, тикет 0015: запрет 0006 снят).
  assert.match(panel, /dy <= -threshold/)
  assert.match(panel, /dy >= threshold/)
  assert.doesNotMatch(
    panel,
    /dy >= threshold && messages\.value\.length/,
    'свайп вниз снова запрещён в пустом чате — раунд 11 это отменил',
  )
})

test('empty chat paints the shimmering starfield and unmounts it once the talk starts', async () => {
  const hub = await read(hubFiles[0])

  // Небо — canvas 2D с requestAnimationFrame, живёт только в пустом
  // чате: переписка начата — узел размонтируется (v-if по пустой ленте).
  assert.match(hub, /<canvas/)
  assert.match(hub, /v-if="!messages\.length"/)
  assert.match(hub, /requestAnimationFrame/)
  assert.match(hub, /cancelAnimationFrame/)

  // Пауза, когда вкладка скрыта, и статичное небо вместо движения
  // при prefers-reduced-motion.
  assert.match(hub, /visibilitychange/)
  assert.match(hub, /document\.hidden/)
  assert.match(hub, /prefers-reduced-motion/)

  // Раунд 9 (тикет 0013), пункт 6: полосы-волны больше нет — вся площадь
  // холста усыпана звёздами (случайные x/y), яркость каждой — мерцание
  // своей фазы, приглушённое волнами света через всё небо. Число звёзд —
  // по площади, в коридоре 60–320. Обновлять, не удалять: возврат полосы
  // против воли владельца.
  assert.doesNotMatch(hub, /WAVE_BAND|WAVE_CREST|drawWave/)
  assert.match(hub, /STAR_MIN = 60/)
  assert.match(hub, /STAR_MAX = 320/)
  assert.match(hub, /Math\.min\(STAR_MAX, Math\.max\(STAR_MIN/)
  assert.match(hub, /const twinkle = 0\.5 \+ 0\.5 \* Math\.sin\(time \* star\.speed/)
  assert.match(hub, /\.timi-hub__sky \{[\s\S]*?position: absolute/)

  // Раунд 11 (тикет 0015), пункт 1: зыбь случайна — две волны сеются
  // Math.random при каждом startSky, направление дрейфует синусоидой,
  // фиксированная диагональ (x+y) и константа скорости убраны.
  assert.doesNotMatch(hub, /SKY_SWELL_SPEED|\(star\.x \+ star\.y\) \* 0\.006/)
  assert.match(hub, /function seedSwells\(\)/)
  assert.match(hub, /const SKY_SWELL_COUNT = 2/)
  assert.match(hub, /angle: Math\.random\(\) \* Math\.PI \* 2/)
  assert.match(hub, /swellSum \+= 0\.5 \+ 0\.5 \* Math\.sin\(star\.x \* wave\.nx \+ star\.y \* wave\.ny - wave\.ph\)/)
  assert.match(hub, /seedSwells\(\)\n\s*sizeSky\(\)/)

  // Раунд 5 (тикет 0009): холст — во весь вьюпорт, включая зону планки.
  // Слой .timi-hub__canvas зафиксирован на весь экран: position fixed, inset 0.
  const canvasLayer = hub.match(/\.timi-hub__canvas \{([\s\S]*?)\n\}/)
  assert.ok(canvasLayer, 'нет стилей слоя .timi-hub__canvas')
  assert.match(canvasLayer[1], /position: fixed/)
  assert.match(canvasLayer[1], /inset: 0/)

  // Цифр и чипов в хабе больше нет: dot-matrix цифра и чипы-подсказки
  // убраны вместе с пустым состоянием тикетов 0002–0004.
  assert.doesNotMatch(hub, /AppDotNumber/)
  assert.doesNotMatch(hub, /getTasksByType/)
  assert.doesNotMatch(hub, /timi-hub__chip/)
})

test('fix round 0011: canvas paints the viewport, header keeps its stock glass', async () => {
  const hub = await read(hubFiles[0])

  // Тикет 0009: fixed-слой красит весь вьюпорт --timi-canvas (переменная
  // наследуется от .timi-hub) — без светлых полей вокруг секции.
  const canvasLayer = hub.match(/\.timi-hub__canvas \{([\s\S]*?)\n\}/)
  assert.ok(canvasLayer, 'нет стилей слоя .timi-hub__canvas')
  assert.match(canvasLayer[1], /background-color: var\(--timi-canvas\)/)
  assert.match(canvasLayer[1], /position: fixed/)
  assert.match(canvasLayer[1], /inset: 0/)

  // Раунд 7 (тикет 0011): гейт timi-wave-live отменён владельцем — класс
  // не ставится и не снимается, не-scoped правил для .header больше нет.
  // Планка снова штатное матовое стекло TheHeader (--glass-surface +
  // --glass-filter): точки под ней размываются — это запрос владельца.
  // Обновлять, не удалять: возврат гейта сломает блюр планки на мобилке.
  assert.doesNotMatch(hub, /timi-wave-live/)
  assert.doesNotMatch(hub, /classList\.(add|remove)\('timi-wave-live'\)/)
  assert.doesNotMatch(hub, /<style lang="scss">/, 'не-scoped блок style вернулся в TimiHub.vue')
  assert.doesNotMatch(hub, /html\.light-theme\.timi-wave-live \.header/)
})

test('timi hub keeps a11y contracts on the themed canvas', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])

  // Лента озвучивается: role="log" + aria-live, как в тикете 0004.
  assert.match(hub, /role="log"/)
  assert.match(hub, /aria-live="polite"/)

  // Раунд 7 (тикет 0011): холст следует теме — белый в светлой, тёмный
  // в тёмной; инверсии html.light-theme .timi-hub больше нет, базовые
  // локальные переменные берут токены темы. Без новых hex.
  assert.doesNotMatch(hub, /html\.light-theme \.timi-hub/)
  assert.match(hub, /--timi-canvas: var\(--color-bg\)/)
  assert.match(hub, /--timi-ink: var\(--color-text-primary\)/)
  assert.match(hub, /--timi-canvas/)
  assert.match(hub, /--timi-ink/)

  // Слово статуса карточки озвучивается (role="status"), дорожка — декор.
  assert.match(panel, /role="status"/)
  assert.match(panel, /class="timi-panel__trail"[^>]*aria-hidden="true"/)
})

test('timi hub paints with tokens only: no hex, card gradient from the user accent', async () => {
  const strip = (source) => source.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
  const hub = strip(await read(hubFiles[0]))
  const panel = strip(await read(hubFiles[1]))
  const message = strip(await read(hubFiles[2]))

  for (const [file, code] of [
    [hubFiles[0], hub],
    [hubFiles[1], panel],
    [hubFiles[2], message],
  ]) {
    assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}/, `hex-цвет в ${file}`)
    // word-break: break-all запрещён языком дизайна.
    assert.doesNotMatch(code, /word-break:\s*break-all/, `word-break: break-all в ${file}`)
  }

  // Градиент карточки — замесы акцента пользователя через color-mix.
  // Раунд 3 (тикет 0007): слои живут на ::before и размыты blur(50px)
  // в мягкий ореол, фон панели — матовое стекло стандартным токеном
  // --glass-filter. Миксин glass не включаем целиком: он ставит
  // position: relative, а карточка обязана остаться fixed.
  // Раунд 9 (тикет 0013), пункт 7: источник цвета — --timi-accent
  // (акцент с подмесом красного по дисциплине, его задаёт хаб), фолбэк —
  // чистый --color-accent темы: вне хаба цвет не меняется.
  assert.match(panel, /radial-gradient/)
  assert.match(
    panel,
    /color-mix\(in srgb, var\(--timi-accent, var\(--color-accent\)\)/,
  )
  assert.doesNotMatch(panel, /@include glass/)

  // Градиент перенесён на ::before (absolute, вынесен за кромку отрицательным
  // inset — раунд 8) и размыт; панель закрывает размытие overflow: hidden,
  // чтобы ореол не вытекал за скруглённые углы. Сила размытия — решение
  // владельца, 50px. Фон рисуется в размере панели по центру выноса —
  // статичный кадр совпадает с раундом 7.
  const before = panel.match(/&::before \{([\s\S]*?)\n {2}\}/)
  assert.ok(before, 'нет ::before с градиентом в .timi-panel')
  assert.match(before[1], /position: absolute/)
  assert.match(before[1], /inset: var\(--card-halo-overscan\)/)
  assert.match(before[1], /filter: blur\(var\(--card-halo-blur\)\)/)
  assert.match(panel, /--card-halo-blur: 50px;/)
  // Ореол под содержимым карточки, не над текстом; тапы и свайпы сквозь слой.
  assert.match(before[1], /z-index: -1/)
  assert.match(before[1], /pointer-events: none/)

  // Фон панели — матовое стекло: полупрозрачная поверхность (--glass-surface
  // внутри хаба замешана от поверхности темы) + backdrop-filter токеном
  // --glass-filter; префикс -webkit- идёт ДО стандартного свойства
  // (lightningcss склеивает одинаковые значения и оставляет последнее).
  const panelBlock = panel.match(/\.timi-panel \{([\s\S]*?)\n\}/)
  assert.ok(panelBlock, 'нет корневого блока .timi-panel')
  assert.match(panelBlock[1], /overflow: hidden/)
  assert.match(panelBlock[1], /background-color: var\(--glass-surface\)/)
  assert.match(
    panelBlock[1],
    /-webkit-backdrop-filter: var\(--glass-filter\);\s*\n\s*backdrop-filter: var\(--glass-filter\);/,
  )

  // Раунд 7 (тикет 0011): градиент по референсу владельца — насыщенный
  // центр и светлая кромка. Доля акцента в центральном замесе 30–45%
  // (глубина цвета без потери контраста чернил), в кромке 55–85% на
  // чернилах темы — кромка светлее центра в тёмной теме. До 88% радиуса
  // угловой слой прозрачен — кайма остаётся каймой. Контраст чернил на
  // карточке проверяется живым замером в обеих темах (приёмка 0011).
  const coreShare = Number(
    panel.match(
      /--card-core:\s*color-mix\(in srgb,\s*var\(--timi-accent, var\(--color-accent\)\)\s+(\d+)%/,
    )?.[1] ?? NaN,
  )
  assert.ok(
    coreShare >= 30 && coreShare <= 45,
    `доля акцента в центральном stop вне 30–45%: ${coreShare}`,
  )
  const rimShare = Number(
    panel.match(
      /--card-rim:\s*color-mix\(in srgb,\s*var\(--timi-accent, var\(--color-accent\)\)\s+(\d+)%/,
    )?.[1] ?? NaN,
  )
  assert.ok(
    rimShare >= 55 && rimShare <= 85,
    `доля акцента в кромке вне 55–85%: ${rimShare}`,
  )
  assert.match(panel, /transparent 88%/)

  // Сообщения агента — тёмное стекло: миксин glass на локальной поверхности.
  assert.match(message, /@include glass/)
  assert.doesNotMatch(message, /gradient/)
})

test('fix round 0012: living gradient — two compositor layers, transform/opacity only', async () => {
  const panel = await read(hubFiles[1])

  // Раунд 8 (тикет 0012): градиент живой. Два псевдослоя: ::before дышит
  // (базовый ореол), ::after встречно дрейфует мягким бликом. Обновлять, не
  // удалять: возврат к статичному градиенту ломает запрос владельца «пусть
  // градиент будет живой».
  const before = panel.match(/&::before \{([\s\S]*?)\n {2}\}/)
  const after = panel.match(/&::after \{([\s\S]*?)\n {2}\}/)
  assert.ok(before, 'нет ::before в .timi-panel')
  assert.ok(after, 'нет ::after (второй световой слой) в .timi-panel')

  // Оба слоя — compositor-ные: absolute, вынос за кромку отрицательным
  // процентным inset (дрейф не оголяет край под overflow: hidden), под
  // содержимым (z-index: -1), тапы и свайпы сквозь них (pointer-events: none),
  // статичный blur токеном --card-halo-blur (в keyframes не входит).
  assert.match(panel, /--card-halo-overscan: -\d+%;/)
  for (const [name, layer] of [['::before', before[1]], ['::after', after[1]]]) {
    assert.match(layer, /position: absolute/, `${name}: не absolute`)
    assert.match(layer, /inset: var\(--card-halo-overscan\)/, `${name}: нет отрицательного выноса`)
    assert.match(layer, /z-index: -1/, `${name}: ореол не под содержимым`)
    assert.match(layer, /pointer-events: none/, `${name}: перехватывает тапы`)
    assert.match(layer, /filter: blur\(var\(--card-halo-blur\)\)/, `${name}: blur не статичным токеном`)
    assert.match(layer, /animation: timi-card-(breath|drift) var\(--card-(breath|drift)-duration\) ease-in-out infinite/, `${name}: нет бесконечной анимации`)
  }

  // Статичный кадр ::before совпадает с раундом 7: фон рисуется в размере
  // панели по центру выноса (1.24 = 1 + 2·0.12 связано с overscan -12%).
  assert.match(before[1], /background-position: center/)
  assert.match(before[1], /background-size: calc\(100% \/ 1\.24\) calc\(100% \/ 1\.24\)/)
  assert.match(before[1], /background-repeat: no-repeat/)

  // ::after — мягкий радиальный блик только из существующих замесов
  // --card-mid / --card-rim-soft, без новых цветов и hex.
  assert.match(after[1], /background-image: radial-gradient/)
  assert.match(after[1], /var\(--card-mid\)/)
  assert.match(after[1], /var\(--card-rim-soft\)/)
  assert.doesNotMatch(after[1], /#[0-9a-fA-F]{3,8}/)

  // Локальные длительности компонента (не глобальные токены), периоды разные
  // и некруглые — цикл не читается повтором.
  assert.match(panel, /--card-breath-duration: 16s;/)
  assert.match(panel, /--card-drift-duration: 22s;/)
  const breath = panel.match(/@keyframes timi-card-breath \{([\s\S]*?)\n\}/)
  const drift = panel.match(/@keyframes timi-card-drift \{([\s\S]*?)\n\}/)
  assert.ok(breath, 'нет keyframes дыхания timi-card-breath')
  assert.ok(drift, 'нет keyframes дрейфа timi-card-drift')

  // Keyframes содержат ТОЛЬКО transform и/или opacity: никаких
  // background-position/width/height/filter — blur не пересчитывается каждый
  // кадр, движение compositor-ное.
  for (const [name, frames] of [['breath', breath[1]], ['drift', drift[1]]]) {
    assert.doesNotMatch(
      frames,
      /(?:background-position|background-size|width|height|filter)\s*:/,
      `${name}: в keyframes не-compositor-ное свойство`,
    )
    assert.match(frames, /transform:/, `${name}: нет transform`)
  }
  assert.match(drift[1], /opacity:/, 'drift: нет пульса opacity')

  // Амплитуды держат контраст: translate ≤6%, scale ≤1.06, rotate ≤3deg,
  // opacity не ниже 0.65 — зона под текстом не уходит в светлое пятно.
  const numbers = (frames, re) => [...frames.matchAll(re)].map((m) => Number(m[1]))
  const scales = numbers(breath[1], /scale\(([\d.]+)\)/g)
  assert.ok(scales.length > 0 && Math.max(...scales) <= 1.06, `scale выше 1.06: ${scales}`)
  const translates = [...drift[1].matchAll(/translate3d\(\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%/g)]
  for (const m of translates) {
    assert.ok(Math.abs(Number(m[1])) <= 6 && Math.abs(Number(m[2])) <= 6, `translate выше 6%: ${m[0]}`)
  }
  assert.ok(translates.length >= 3, 'дрейф не орбитальный (мало точек translate)')
  const rotates = numbers(drift[1], /rotate\((-?[\d.]+)deg\)/g)
  assert.ok(rotates.length > 0 && Math.max(...rotates.map(Math.abs)) <= 3, `rotate выше 3deg: ${rotates}`)
  const opacities = numbers(drift[1], /opacity:\s*([\d.]+)/g)
  assert.ok(opacities.length > 0 && Math.min(...opacities) >= 0.65, `opacity ниже 0.65: ${opacities}`)

  // prefers-reduced-motion гасит анимацию обоим псевдослоям — статичный кадр.
  assert.match(
    panel,
    /\.timi-panel::before,\s*\.timi-panel::after \{\s*animation: none;/,
    'reduced-motion не гасит анимацию псевдослоёв',
  )
})

test('fix round 0013: chats in memory, switch and delete from the hub strip', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')

  // Пункты 4–5: чатов несколько, живут только в памяти модуля (замок
  // «offline» выше ловит персист). Сообщения активного чата — витрина
  // messages; push/update пишут через setActiveMessages.
  assert.match(composable, /export interface TimiChat/)
  assert.match(composable, /const chats = ref<TimiChat\[\]>/)
  assert.match(composable, /const activeChatId = ref\(/)
  assert.match(composable, /const messages = computed\(\(\) => activeChat\.value\.messages\)/)
  assert.match(composable, /function setActiveMessages\(next: TimiMessage\[\]\)/)
  assert.match(composable, /function newChat\(\)/)
  assert.match(composable, /function switchChat\(id: string\)/)
  assert.match(composable, /function deleteChat\(id: string\)/)
  // Удаление не оставляет пустой список: последний чат заменяется свежим.
  assert.match(composable, /const fresh: TimiChat = \{ id: `chat-\$\{chatSeq\+\+\}`, messages: \[\] \}/)

  // Лента пилюль в хабе: строка появляется при двух чатах и больше,
  // переключение — кнопка с aria-current, удаление — крестик с aria-label.
  assert.match(hub, /v-if="chats\.length > 1"/)
  assert.match(hub, /aria-label="Чаты Тими"/)
  assert.match(hub, /@click="switchChat\(chat\.id\)"/)
  assert.match(hub, /aria-label="Удалить чат"/)
  assert.match(hub, /@click\.stop="deleteChat\(chat\.id\)"/)
  assert.match(hub, /function chatTitle\(chat: TimiChat\): string/)

  // «Плюс» на карточке заводит новый чат, а не перезаписывает разговор.
  assert.match(panel, /const \{ send, clear, newChat, messages, status, activeChatId[^}]*\} = useTimi\(\)/)
  // Переключение чата из ленты — честный старт композера: черновик и
  // сужение сбрасываются, пустой чат снова 40dvh.
  assert.match(panel, /watch\(activeChatId, \(\) => \{\s*draft\.value = ''\s*narrowed\.value = false\s*\}\)/)
})

test('fix round 0013: chat strip classes in template and styles agree', async () => {
  const hub = await read(hubFiles[0])

  // Пилюли ленты: каждый класс из разметки имеет правило в стилях —
  // опечатка в имени (timm-…) осталась бы невидимой для Eye-проверки.
  for (const cls of [
    'timi-hub__chats',
    'timi-hub__chat',
    'timi-hub__chat-open',
    'timi-hub__chat-kill',
  ]) {
    assert.match(hub, new RegExp(`class="${cls}`), `в разметке нет .${cls}`)
    assert.match(hub, new RegExp(`\\.${cls}[ ,{]`), `в стилях нет .${cls}`)
  }
})

test('fix round 0013: accent mixes red when discipline slips (hub-local only)', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')
  const accentUtils = await read('utils/accentColors.ts')

  // Пункт 7: мера — окно 7 дней, доли дней с привычками (0.6) и любыми
  // завершениями (0.4); потолок подмеса 45%. Пустая история — красного нет.
  assert.match(composable, /const DISCIPLINE_WINDOW_DAYS = 7/)
  assert.match(composable, /const DISCIPLINE_RED_MAX = 45/)
  assert.match(composable, /export function timiDisciplineRedMix\(\): number/)
  assert.match(composable, /0\.6 \* habitScore \+ 0\.4 \* flowScore/)
  assert.match(composable, /if \(!hasHabits && recent\.length === 0\) return 0/)

  // Подмес живёт только в хабе: --timi-accent замешан из --color-accent и
  // --color-error, canvas-звёзды домешивают error в accent-rgb на ту же
  // долю. Глобальная система акцента (utils/accentColors.ts) не тронута.
  assert.match(hub, /'--timi-accent': `color-mix\(in srgb, var\(--color-accent\)/)
  assert.match(hub, /var\(--color-error\)/)
  assert.match(hub, /refreshDisciplineMix\(\)/)
  assert.match(hub, /parseRgbOrHex\(errRaw\)/)
  assert.match(
    panel,
    /--card-core: color-mix\(in srgb, var\(--timi-accent, var\(--color-accent\)\) \d+%/,
  )
  assert.doesNotMatch(accentUtils, /timiDiscipline|--color-error/)
})

test('chips are gone from the product and from useTimi', async () => {
  const hub = await read(hubFiles[0])
  const composable = await read('composables/useTimi.ts')

  // Чипы-подсказки убраны совсем: ни разметки, ни экспорта строк.
  assert.doesNotMatch(hub, /TIMI_CHIPS/)
  assert.doesNotMatch(composable, /TIMI_CHIPS/)
})

test('timi hub uses Pero strings verbatim', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')
  const combined = `${hub}\n${panel}\n${composable}`

  const strings = [
    'Тими',
    // Раунд 7 (тикет 0011): «Рядом — готов помочь» и «Тими печатает…»
    // убраны владельцем — заголовок до первого сообщения пуст, typing
    // читается по дорожке; строки больше не живут в коде хаба.
    'Спросите Тими…',
    // Демо-очередь убрана вместе с моком: ответы строит модель (тикет 0021).
    'Ответ не сложился. Повторите попытку или напишите позже.',
    // Формы подписи pluralRu — дословные строки Перы (заказ Пиксель → Перо).
    'задача',
    'задачи',
    'задач',
    // Подписи кнопок карточки — формулировки владельца (тикет 0005).
    'Новый чат',
    'Очистить чат',
    'Отправить',
  ]

  for (const line of strings) {
    assert.ok(combined.includes(line), `строка Перы не найдена дословно: «${line}»`)
  }
})

test('card keeps the 0004 dot track and reduced-motion respect', async () => {
  const panel = await read(hubFiles[1])

  // Точечная дорожка из тикета 0004: в простое точечная, при typing бежит
  // линия, prefers-reduced-motion гасит бег.
  assert.match(panel, /timi-panel__trail/)
  assert.match(panel, /is-typing/)
  assert.match(panel, /prefers-reduced-motion/)
})

test('useTimi talks to the agent endpoint and keeps durable memory', async () => {
  const source = await read('composables/useTimi.ts')
  const composable = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

  // Мозг на сервере: один вызов ручки агента, без сторонних SDK и без
  // демо-очереди ответов (тикет 0021).
  assert.match(composable, /\$fetch<\{[\s\S]*?\}>\('\/api\/ai\/act'/)
  assert.match(composable, /snapshot: buildSnapshot\(\)/)
  assert.match(composable, /localMemory: memory\.value/)
  assert.doesNotMatch(composable, /TIMI_DEMO_REPLIES|replyIndex/)

  // Память переживает перезагрузку и привязана к владельцу: ключ включает
  // user id, гость — отдельное пространство.
  assert.match(composable, /MEMORY_PREFIX = 'cof-timi-memory'/)
  assert.match(composable, /function memoryKey\(owner: string\)/)
  assert.match(composable, /localStorage\.setItem\(memoryKey\(memoryOwner\)/)
  assert.match(composable, /readMemory\(owner\)/)
  assert.match(composable, /bindOwner\(currentOwner\(\)\)/)

  // Варианты ответа и действия — часть контракта сообщения.
  assert.match(composable, /options\?: string\[\]/)
  assert.match(composable, /askOption/)
  assert.match(composable, /applyActions/)
})

test('navbar mobile branch mirrors the header look', async () => {
  const nav = await read('components/base/TheNavbar.vue')

  const mobileBlocks = [...nav.matchAll(/@include mobile \{([\s\S]*?)\n {2}\}/g)].map((m) => m[1])
  const island = mobileBlocks.find((block) => block.includes('board-tabbar-height'))
  assert.ok(island, 'нет мобильной ветки .nav-island с --board-tabbar-height')

  assert.match(island, /border-block-start: var\(--ui-border\)/)
  assert.match(island, /border-radius: var\(--radius-lg\) var\(--radius-lg\) 0 0/)
  assert.match(island, /background-color: var\(--glass-surface\)/)
  assert.doesNotMatch(island, /background-color: transparent/)
  assert.doesNotMatch(nav, /backdrop-filter:\s*none/)

  // Десктопная ветка не тронута: пилюля и поверхность тулбара доски на месте.
  assert.match(nav, /background-color: var\(--board-toolbar-surface\)/)
  assert.match(nav, /@include nest-shell\(var\(--border-radius-pill\), var\(--space-2\)\)/)
})
