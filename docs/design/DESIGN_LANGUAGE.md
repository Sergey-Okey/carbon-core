# Язык дизайна carbon-core

Эталон того, как выглядит и как собирается интерфейс Core of Life. Документ написан
по коду: токены — `assets/styles/tokens/`, миксины — `assets/styles/mixins.scss`,
компоненты — `components/ui/` и `components/base/`, состояния — витрина
`pages/gallery.vue`.

Правило одно: сверяйся с витриной и живыми экранами, а не с памятью. Новый стиль
не изобретаем — собираем из существующих токенов и компонентов.

## 1. Характер продукта

- **Тёмная база.** По умолчанию `color-scheme: dark`, фон — `--color-bg` (`#121212`).
  Светлая тема включается классом `light-theme` на `<html>`
  (`assets/styles/tokens/_colors.scss`).
- **Стеклянные поверхности.** Панели — миксины `glass`, `frosted`, `surface-panel`,
  нижние острова — `island-shell`. Размытие берётся из токена `--glass-filter`
  (`blur(20px) saturate(1.35)`), в режимах `html[data-background-mode="glass|image"]` —
  `blur(50px) saturate(1.75)`.
- **Тонкие границы.** Одна линия на всё: `--ui-border` = `1px solid var(--ui-border-color)`
  (`rgba(255, 255, 255, 0.08)` в тёмной теме, `rgba(0, 0, 0, 0.12)` в светлой).
- **Акцентное свечение.** Не новые цвета, а `color-mix` от токена:
  `background: color-mix(in srgb, var(--color-accent) 10%, transparent);`
- **Крупные плотные заголовки.** `--heading-display: clamp(1.5rem, 3vw, 2.5rem)`
  с трекингом `-0.035em`, герой-заголовки — `--heading-hero: clamp(2.2rem, 7vw, 4.4rem)`.
- **Моно-капс метки.** Надзаголовки и подписи полей: `--text-xs`, `--weight-medium`,
  `letter-spacing: 0.03em`, `text-transform: uppercase` — `.field-label` в
  `AppFormField`, `variant="eyebrow"` у `AppBadge`, `kicker` у `AppModal`.
- **Табличные числа.** Всё, что считает и обновляется: `font-variant-numeric: tabular-nums`
  (виджеты аналитики, `TaskCard`, `FocusPanel`, `AppTimePicker`).
- **Индикаторы загрузки.** В кнопках и виджетах — `AppSpinner` (кружок по кругу, `shape="circle"`); загрузка страниц — старт приложения и переход между маршрутами — сфера `DotSphereLoader`.

## 2. Токены

Токены живут в `assets/styles/tokens/`:

- `assets/styles/tokens/_spacing.scss` — отступы и семантические размеры;
- `assets/styles/tokens/_radius.scss` — радиусы и вложенные;
- `assets/styles/tokens/_colors.scss` — цвета обеих тем, стекло, границы;
- `assets/styles/tokens/_typography.scss` — шрифт, шкала текста, заголовки;
- `assets/styles/tokens/_motion.scss` — длительности и кривые;
- `assets/styles/tokens/_elevation.scss` — тени;
- `assets/styles/tokens/_z-index.scss` — слои;
- `assets/styles/tokens/index.scss` — сборка всех токенов.

Все — CSS-переменные на `:root`.

### Отступы (сетка 4px)

| Токен | Значение | Смысл |
| --- | --- | --- |
| `--space-1` … `--space-12` | 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48 | паддинги, гэпы, марджины |
| `--space-14`, `--space-16` | 56, 64 | крупные блоки, безопасные зоны |
| `--panel-padding` | `--space-4` (16) | паддинг панели и `GlassCard` |
| `--panel-gap` | `--space-3` (12) | зазор между панелями и карточками |
| `--touch-target` | `--space-11` (44) | минимальная зона нажатия |
| `--control-height-md` / `-sm` / `-lg` | 40 / 36 / 56 | высота контролов |
| `--control-icon-size`, `--control-glyph` | 36, 20 | кнопка-иконка и сама иконка |
| `--island-item`, `--island-gap`, `--island-pad-block`, `--island-pad-inline`, `--island-count` | 48, 8, 8, 12, 5 (6 на мобильном) | нижние острова: навигация, док |
| `--board-island-height`, `--board-island-width`, `--board-dock-end` | считаются из island-токенов | док доски и зазор под ним |
| `--overlay-offset-top`, `--overlay-offset-block` | 72, 88 | отступы оверлеев |

В шкале нет `--space-13` и `--space-15` — не выдумывай их.

### Радиусы

| Токен | Значение | Смысл |
| --- | --- | --- |
| `--radius-sm` | 8px | чипы, мелкие элементы |
| `--radius-md` | 16px | панели, контролы, свотчи |
| `--radius-lg` | 24px | крупные карточки |
| `--radius-full` | 999px | пилюли, круглые кнопки |
| `--radius-xl` | = `--radius-lg` | алиас |
| `--nest-radius`, `--nest-pad`, `--radius-nested` | — | вложенные радиусы, см. миксин `nest-shell` |

Формула вложенного радиуса: `inner = max(0, outer − padding)`. Задаётся миксином
`nest-shell($radius, $pad)`, применяется к детям через `nest-item`.

### Цвета

| Токен | Тёмная тема (по умолчанию) | Светлая тема (`.light-theme`) |
| --- | --- | --- |
| `--color-bg` | `#121212` | `#f5f5f5` |
| `--color-surface-1` / `-2` / `-3` | `#1e1e1e` / `#252525` / `#2c2c2c` | `#ffffff` / `#f0f0f0` / `#e8e8e8` |
| `--color-border` | `#2a2a2a` | `#4d4d4d` |
| `--color-text-primary` | `#d6d6d6` | `#2b2b2b` |
| `--color-text-secondary` / `-muted` | `#888888` / `#666666` | `#4a4a4a` / `#5c5c5c` |
| `--color-text-inverse` | `#121212` | `#f5f5f5` |
| `--color-accent` | `#d6d6d6` | `#2b2b2b` |
| `--color-success` / `-warning` / `-error` | `#4caf7f` / `#f59e0b` / `#ff4d4d` | `#008844` / `#b87400` / `#cc0000` |
| `--bronze` / `--silver` / `--gold` / `--platinum` | `#c08a52` / `#b0b0b0` / `#c9b06a` / `#c8c6c2` | `#9a6230` / `#8e8e8e` / `#b88700` / `#9f9f9f` |

Короткие алиасы: `--bg`, `--surface`, `--border`, `--text`, `--text-inverse`, `--dim`,
`--accent`, `--success`, `--warning`, `--error`.

Стекло и слои: `--glass-filter`, `--glass-surface`, `--glass-surface-strong`,
`--glass-border`, `--glass-highlight`, `--frosted-surface`, `--island-surface`,
`--ui-border-color`, `--ui-border`, `--header-icon`, `--board-card-surface`,
`--board-details-surface`, `--board-toolbar-surface`.

Контраст иконки на цветной подложке считает `utils/contrastColor.ts`
(`contrastInk`, `isLightColor`): токен разрешается через `getComputedStyle`, вне
браузера берётся безопасный вариант.

### Типографика

| Токен | Значение |
| --- | --- |
| `--font-sans` | `'Inter', 'Segoe UI', sans-serif` |
| `--text-2xs` … `--text-2xl` | 0.625, 0.75, 0.875, 1, 1.125, 1.25, 1.5 rem |
| `--leading-none` / `-tight` / `-normal` / `-relaxed` | 1 / 1.25 / 1.5 / 1.625 |
| `--weight-normal` / `-medium` / `-semibold` / `-bold` | 400 / 500 / 600 / 700 |
| `--heading-1-size/weight/leading/tracking` | `--text-2xl`, `--weight-semibold`, `--leading-tight`, `-0.02em` |
| `--heading-2-*` | `--text-xl`, `--weight-semibold`, `--leading-tight`, `-0.02em` |
| `--heading-3-*` | `--text-md`, `--weight-semibold`, `--leading-tight`, `0` |
| `--body-size` / `--body-leading` | `--text-sm` / `--leading-normal` |
| `--caption-size` / `--caption-leading` | `--text-xs` / `--leading-tight` |
| `--heading-display`, `--heading-display-leading`, `--heading-display-tracking` | `clamp(1.5rem, 3vw, 2.5rem)`, 1.05, `-0.035em` |
| `--heading-hero` | `clamp(2.2rem, 7vw, 4.4rem)` |

### Движение, тени, слои

| Токен | Значение |
| --- | --- |
| `--duration-fast` / `-normal` / `-slow` / `-emphasized` | 150 / 300 / 450 / 550 ms |
| `--ease-standard` / `--ease-emphasized` | `cubic-bezier(0.2, 0, 0, 1)` / `cubic-bezier(0.16, 1, 0.3, 1)` |
| `--transition-standard` / `--transition-emphasized` | `--duration-normal --ease-standard` / `--duration-emphasized --ease-emphasized` |
| `--shadow-xs` / `-sm` / `-md` / `-lg` | 0 1px 2px / 0 2px 8px / 0 8px 24px / 0 16px 40px rgba(0, 0, 0, …) |
| `--z-sticky` / `-modal` / `-dropdown` / `-tooltip` / `-toast` | 3000 / 5000 / 5200 / 7000 / 10000 |

```scss
/* Перечисляй свойства, а не всё подряд. */
transition:
  background var(--transition-standard),
  color var(--transition-standard);
```

## 3. Миксины

Все — в `assets/styles/mixins.scss`.

### Поверхности

| Миксин | Что даёт |
| --- | --- |
| `glass` | стекло: `--glass-surface`, `backdrop-filter: var(--glass-filter)`, `--ui-border`, фолбэк через `@supports` |
| `frosted` | матовая поверхность без блюра: `--frosted-surface`, `--shadow-sm` |
| `surface-panel` | плотная панель: `--color-surface-1`, `--ui-border`, `--shadow-sm` |
| `island-shell` | нижний остров: `nest-shell(--radius-full, --island-pad-block)`, размеры из island-токенов, стекло |
| `island-control` | квадратный контрол внутри острова (48×48) |
| `island-field` | поле внутри острова: прозрачный фон, `--text-md`, `--weight-medium` |
| `keyboard-gap-fill` | закрашивает зазор под островом (жестовая полоса) |
| `hide-scrollbar` | прячет полосу прокрутки |

```scss
.panel {
  @include surface-panel;
  border-radius: var(--radius-lg);
}
```

### Вложенные радиусы

```scss
.shell {
  @include nest-shell(var(--radius-md), var(--space-2)); // радиус + паддинг + --radius-nested
}

.shell .chip {
  @include nest-item;   // border-radius: var(--radius-nested)
}
```

`inner = max(0px, var(--nest-radius) − var(--nest-pad))` — углы остаются
концентрическими. Хардкодить внутренний радиус можно только если паддинг точно равен разнице.

### Типографика и текст

`heading-1`, `heading-2`, `heading-3` — заголовки с размером, весом, интерлиньяжем
и трекингом из токенов. `body-text`, `caption-text`, `meta-text` — текст и подписи.
`card-head` — шапка карточки (h2 слева, действие справа). `panel-head` — шапка
оверлея (заголовок + `.panel-head-note` + действия). `inline-link` — ссылка в тексте.

`text-ellipsis` — одна строка с многоточием (заголовки, чипы, навигация).
`text-clamp($lines: 2)` — несколько строк, осознанно, с `overflow-wrap: break-word`.

```scss
.title {
  @include heading-3;
  @include text-ellipsis;
}
```

### Формы и секции

- `form-control` — базовое поле: `min-height: var(--control-height-md)`,
  паддинги `--space-2/--space-4`, на мобильном `font-size: 16px` (иначе Safari зумит).
- `collapse-panel($pad: var(--space-2))`, `collapse-panel-compact` — складные секции;
  `collapse-toggle`, `collapse-toggle-copy`, `collapse-toggle-summary`,
  `collapse-toggle-icon` — их переключатели.
- `neon-wait-edge` — декоративная бегущая кромка ожидания (доска и композер агента);
  под `prefers-reduced-motion` анимация гасится. Это не индикатор загрузки.

### Брейкпоинты

| Миксин | Медиазапрос | Смысл |
| --- | --- | --- |
| `desktop` | `min-width: 768px` | от планшета и выше |
| `tablet` | `768px…1100px` | планшет |
| `mobile` | `max-width: 767px` | мобильный |
| `narrow` | `max-width: 420px` | узкий мобильный |

```scss
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));

  @include mobile {
    grid-template-columns: 1fr;
  }
}
```

## 4. Компоненты

### Каркас и поверхности — `components/base/`

| Компонент | Когда | Варианты и состояния |
| --- | --- | --- |
| `GlassCard` | любая карточка-поверхность | `variant: glass \| frosted \| surface` (по умолчанию `glass`), `noPadding` — когда паддинг задаёт содержимое |
| `PublicInfoPage` | страницы-документы (`terms`, `privacy`, `roadmap`, `support`) | пропсы `eyebrow`, `title`, `lead` + слот |
| `AppLaunchScreen` | стартовый экран приложения | сфера `DotSphereLoader` (`mode="boot"`), `role="status"`, `aria-live="polite"` |
| `PageLoadingOverlay` | переход между маршрутами | сфера `DotSphereLoader`, `role="status"` |
| `ToastContainer` | очередь уведомлений | данные из `useNotification()`, `role="status"` |
| `CustomCursor` | свой курсор приложения | состояния через `data-cursor`: `default`, `pointer`, `text`, `grab`, `grabbing`, `precision`, `disabled` |
| `TheNavbar` | навигация: слева остров, на доске — док снизу | классы `is-dock-nav`, `is-dock-composer` |
| `TheHeader` | шапка рабочего экрана | `HeaderBrand` + название раздела + `HeaderQuickActions` |

Шапка (`components/base/header/`): `HeaderBrand` (логотип), `HeaderAgentButton`
(`expanded`, `@toggle`), `HeaderQuickActions` (`isDemo`, слот `leading` — туда
ставится мини-таймер фокуса), `NotificationCenter` (`open`, `@update:open`),
`HeaderUserMenu` (`open`, `avatar`, события `toggle`, `open-profile`, `logout`).

### Примитивы — `components/ui/primitives/`

| Компонент | Когда | Пропсы и состояния |
| --- | --- | --- |
| `AppButton` | любое действие | `variant: primary \| secondary \| danger \| ghost \| link`, `size: sm \| md`, `type`, `iconOnly`, `disabled`, `loading`, `spinner` (по умолчанию `circle`) |
| `AppBadge` | статус, категория, надзаголовок | `variant: neutral \| accent \| success \| warning \| error \| eyebrow`, `size: sm \| md` |
| `AppInput` | текстовое поле | `modelValue`, `type`, `size`, `multiline`, `rows`, `invalid`, `disabled`, `maxlength`, `autocomplete`, `inputmode` |
| `AppCheckbox` | выбор одного пункта | `modelValue`, `label`, `disabled`, `invalid`, `size` |
| `AppSwitch` | мгновенное вкл/выкл | `modelValue`, `ariaLabel`, `disabled`, `size` |
| `AppSpinner` | загрузка | `size: sm \| md`, `shape: circle \| cube` (в продукте — `circle`), `label` |
| `ThemeToggleButton` | переключение темы | читает `settingsStore`, имя кнопки меняется по теме |

### Формы — `components/ui/forms/`

| Компонент | Когда | Пропсы и состояния |
| --- | --- | --- |
| `AppFormField` | подпись + подсказка/ошибка вокруг контрола | `label`, `forId`, `hint`, `error` (`role="alert"`) |
| `AppSelect` | выбор из списка | `modelValue`, `options`, `placeholder`, `disabled`, `size`, `id` |
| `AppSearch` | поиск с панелью результатов | `modelValue`, `results`, `placeholder`, `ariaLabel`, `clearable`, `variant: default \| compact`, `disabled`; внутри `role="combobox"` и пустое состояние «Ничего не найдено» |
| `AppDatePicker` | дата | `modelValue`, `placeholder`, `id`, `label`; календарь — телепорт-оверлей с `role="dialog"` |
| `AppTimePicker` | время | `modelValue`, `id`, `label` |
| `AppColorPicker` | системные цвета | `modelValue`, `options: { label, value, color? }`, `label`; `role="radiogroup"` |
| `AppCustomColorPicker` | свой цвет | `modelValue`, `label`, `active`, `compact`, `inline`; открывает `AppModal` с колесом |
| `AppIconPicker` | иконка доски | `modelValue`; панель по кнопке «Ещё» |
| `AppNoteContent` | показать заметку | `source` (разметка), `emptyText` |
| `AppNoteEditor` | редактировать заметку | `modelValue`, `id`, `label`, `placeholder`, `minHeight` |

### Оверлеи, обратная связь, навигация

| Компонент | Когда | Пропсы и состояния |
| --- | --- | --- |
| `AppModal` (`ui/overlays`) | модальные окна и шиты | `title`, `kicker`, `size: sm \| md \| lg`, `asForm`, `fillBody`, `closable`, `closeOnBackdrop`, `closeTitle`, `zIndex`, `allowOverflow`; события `close`, `submit` |
| `ConfirmDialog` (`ui/feedback`) | подтверждение удаления | работает через `useConfirm()`, рисует `AppButton variant="danger"` |
| `EmptyState` (`ui/feedback`) | пустой список | `title`, `description`, `icon`, `size`, слот `action`; `role="status"` |
| `Skeleton` (`ui/feedback`) | заглушка загрузки | `variant: text \| rect \| circle`, `size`, `width`, `height`, `round`; `aria-hidden` |
| `AppSegmentedControl` (`ui/navigation`) | переключение режимов | `modelValue`, `options`, `label`, `size`; `role="radiogroup"` |

Иконки — Phosphor (`@phosphor-icons/vue`) и Lucide (`lucide-vue-next`). На одном
экране — одна библиотека.

Шесть компонентов на витрину не попали — смотреть их нужно на живых экранах:

| Компонент | Где смотреть |
| --- | --- |
| `AppModal` | `TaskForm`, `NodeEditorModal`, `BranchModal`, `BoardAccessModal`, `BoardTabs` (новая доска и правка), `ProfilePanel`, `NotificationCenter`. Прямо на витрине — по клику на `AppCustomColorPicker` (модалка «Свой цвет») |
| `ConfirmDialog` | глобально в `app.vue`, состояние ведёт `useConfirm()` |
| `AppNoteEditor` | `TaskForm`, `NodeEditorModal`, `BranchModal` |
| `AppSegmentedControl` | `TaskToolbar` (вид и сортировка задач), `FriendsPanel` |
| `EmptyState` | `pages/index.vue` (пустой список задач), `TaskList`, `FriendsPanel`, `TagManager`, `NotificationCenter` |
| `Skeleton` | нигде не используется: компонент есть, живых экранов с ним нет — читай `components/ui/feedback/Skeleton.vue` |

## 5. Паттерны экранов

### Каркас приложения

`layouts/default.vue`: `.layout` → `TheHeader`, внутри `.layout-content` —
`TheNavbar` и `main`. Скролл живёт **внутри** layout, поэтому страницы-документы
(`roadmap`, витрина) разрешают скролл документа явно: класс на `<html>` и `<body>`
(`is-roadmap`, `is-gallery`) плюс правила в `assets/styles/global.scss`.

### Рабочий экран

Слева — остров навигации (`TheNavbar`), сверху — `TheHeader` (бренд, название
раздела, `HeaderQuickActions`: таймер фокуса, агент, уведомления, профиль),
дальше — `main` с панелями и виджетами. На доске навигация превращается в нижний
док-остров.

### Доска

`components/branch/BranchFlow.vue` на Vue Flow: узлы `BranchNode` и `MilestoneNode`,
связи-кривые, нижний тулбар `BoardControls`, навигация — `TheNavbar`. На
мобильном (`window.innerWidth < 768`) вместо холста — `BranchMobileView` с
секцией агента (`AiHub` → `AgentSurface`), нижняя навигация остаётся видимой.
`BoardAiGlow` на телефоне не рендерится: экран агента — сплошной `--color-bg`
без световой вуали доски (на десктопе компонент остаётся, но скрыт стилями).
Компонент `components/ai/BoardDock.vue` и `composables/useBoardDockSwipe.ts`
остаются в дереве, но на экране агента больше не монтируются (тикет #0006):
композер живёт в секции, свап composer ↔ nav выключен. Присутствие
участников рисует `BoardPresenceLayer` (курсоры живых людей). Панели и модалки
доски — в `components/branch/`: `BoardControls`, `BoardTabs`, `BoardTaskPicker`,
`BoardContextMenu`, `NodeEditorModal`, `BranchModal`.

### Агент

Одна логика (`composables/useAiAgent.ts`) и одна поверхность
`components/ai/AgentSurface.vue` на два места: мобильную секцию и десктопную
панель. Поверхность держит шапку, hero-зону, ленту `AgentThread`, ряд
`AgentChats`, чипы и композер; порядок блоков задан `order` явно для обоих
вариантов.

**Телефон.** `components/ai/AiHub.vue` — не отдельный хаб, а секция внутри
`BranchMobileView`: шапка с kicker-заголовком «Агент» и строкой статуса (не
больше двух строк), hero-зона с приветствием и «Чем помочь сегодня?», под
текстом у нижней кромки — волна OGL (`AgentGlow`, `mountDayGlow`). Пока
разговора нет, hero растянут, видны пять чипов, а лента показывает вводную.
После первого сообщения приветствие и подзаголовок скрываются, hero сжимается
до полосы 88 px (холст 64 px у нижней кромки), чипы исчезают, лента занимает
остаток. Новый чат возвращает пустое состояние. Скроллится только лента,
композер — последний flex-элемент и не `position: fixed`; нижний отступ секции
равен высоте навигации + `--board-dock-end` + `--space-2`, поэтому композер не
садится под остров; у композера нет второго нижнего margin, и между ним и
навигацией остаётся ровно один зазор. Нижняя навигация здесь всегда видима:
`TheNavbar` на доске не свапает composer ↔ nav (тап по текущей вкладке ничего
не меняет, свайп док не переключает), а `BranchMobileView` держит
`uiStore.boardDock = 'nav'` как страховку. `BoardDock` в секцию не монтируется.
`AiAgentPanel` на телефоне не монтируется вовсе — гейт в `TheHeader` по
`useMobileLayout`.

**Десктоп.** `components/ai/AiAgentPanel.vue` — тонкая оболочка: `Teleport`,
бэкдроп, `role="dialog"`, якорь над пилюлей `.board-controls-agent`, ресайз с
клампом, Esc, возврат фокуса. Механика раунда 1 не менялась. Шапка в две
строки (статус + строка доски с `--board-mark`), под ней hero-полоса 96 px с
тем же холстом, лента, ряд чипов с `hide-scrollbar` и правым фейдом-маской
24 px, композер-остров снизу (рост до 128 px, дальше внутренний скролл).
Акцентная — только последняя `AgentResultCard`: 12 % `--color-accent` в
`--color-surface-3` (светлая — 12 % в `--color-surface-1`), кромка собрана
слоистыми `inset`-тенями (на светлой карточке — тёмным инк-миксом), цифры —
dot-matrix. Второго холста карточка не получает.

**Волна.** Один WebGL-контекст на поверхность: `mountDayGlow` (прозрачный
холст, пауза вне вьюпорта, смена темы без пересоздания контекста), `dpr ≤ 1.5`,
`prefers-reduced-motion` — статичный кадр. Нет WebGL — на токенах остаётся
стеклянная поверхность. Слои: холст `z-index: 0`, `pointer-events: none`, маска
сверху в прозрачность; текст — `--color-text-primary` / `--color-bg`.


### Аналитика

Виджеты в `components/analytics/widgets/` (`AnalyticsHeatmap`, `AnalyticsRadarChart`,
`AnalyticsHourBarChart`, `AnalyticsLineChart`, `AnalyticsHeroProgress`,
`AnalyticsNestedArcs`, `AnalyticsHologram`, `AnalyticsCategoryChart`,
`AnalyticsTagChart`, `AnalyticsHabitToday|Week|Mix|Top|Trend`). Общая оболочка —
`AnalyticsWidgetShell`: задаёт поверхность, входные анимации (`.enter-fade-up`,
`.enter-slide-left`, `.enter-scale-pop`, `.enter-spin-soft`, `.enter-expand-blur`,
`.enter-bounce-in`, `.enter-wipe-up`, `.enter-slide-right`) и переменную `--tile-h`.
Графики — свои SVG/CSS на токенах, фон прозрачный, числа табличные.

### Карточка задачи

`components/task/TaskCard.vue`: тип (`.task-type`), заголовок, теги с прокруткой
(`.scroll-btn` слева и справа), прогресс/статистика привычки (`.habit-stat`,
`role="group"`), действия справа (выполнить, архив, правка, удаление) — все кнопки-иконки
с `aria-label`.

### Задачи

Собирается в `pages/index.vue`, раздел навигации `tasks`: `TaskToolbar` (поиск,
тег, вид через `AppSegmentedControl`), затем `TaskSections` — секции «Привычки»,
«Сегодня», «Неделя», «Месяц», «Год», «Архив», «Завершённые», «Удалённые»
(внутри — `TaskList` с `TaskCard`), ниже `TasksBoardIsland`, а создание и правка
открываются модалкой `TaskForm` (`@add`/`@edit` из секций или кнопка «плюс»).
Главное действие — создать задачу. Состояния: пусто — `EmptyState` («Задач пока
нет»), у секций свои подписи («Завершённых задач пока нет.»), загрузка — кружок
по кругу в кнопке.

### Фокус

`components/focus/FocusPanel.vue`, раздел навигации `shop`: кольцо таймера
(`.timer-ring`, SVG с `role="img"`), режимы-пресеты (`.preset-seg` и
`.preset-chip`, свои режимы с меню и полем минут), кнопки «Старт/Пауза» и
«Сброс», счёт дня (`.today-progress` с `role="progressbar"`). Главное действие —
запустить сессию. Состояния: день пуст — подсказка «Выберите режим, задайте
минуты и нажмите «Старт». Счётчик дня сохранится сам.», сессия завершена — тост.

### Настройки

`components/settings/SettingsPanel.vue`, раздел навигации `settings`: тема
(светлая/тёмная и режимы «система»/«расписание»), акцент двумя группами —
«Системные» (`AppColorPicker`) и «Свои» (`AppCustomColorPicker`), дальше секции
настроек и `TagManager`. Главное действие — переключить тему или акцент, они
применяются сразу. Состояния: своих цветов нет — подсказка в пикере, сохранение —
кнопка с кружком по кругу. Режимы фона (`appBackgroundMode: default | glass | image` и
`backgroundIntensity: soft | normal | contrast`) — это поля стора, они применяются
как `html[data-background-mode]`; отдельного контрола в интерфейсе пока нет.

### Профиль

`pages/profile.vue` → `components/profile/ProfilePanel.vue`: карточка профиля,
поля-«readme» в `AppFormField`/`AppInput`, кнопка «Сохранить» (форма отправляется
`type="submit"`), модалка настроек на `AppModal`. Главное действие — сохранить
профиль, успех приходит тостом «Профиль сохранён». Состояния: пустые поля —
подсказки, ошибка формы — `role="alert"`.

### Состояния

Категории одни и те же на всех экранах, различается носитель:

- **Пусто**
  - список целиком — `EmptyState` с заголовком, объяснением и действием в слоте
    `action`: задачи — «Задач пока нет» в `pages/index.vue`, теги — `TagManager`,
    друзья и заявки — `FriendsPanel`, история уведомлений — `NotificationCenter`;
  - внутри виджета аналитики — своя заглушка с `empty` / `emptyTitle` / `emptyHint`:
    радар — «Мало данных» и «Баланс появится после активности», heatmap — «Нет
    данных» и «Отмечайте задачи — здесь появится карта активности», категории —
    «Нет задач», теги — «Нет тегов», привычки — «Нет привычек»;
  - пустой день в фокусе — подсказка «Выберите режим, задайте минуты и нажмите
    «Старт». Счётчик дня сохранится сам.».
- **Загрузка** — `AppSpinner` (в кнопках кружок по кругу, размер кнопки не меняется).
  `Skeleton` есть как компонент, но пока не подключён ни на одном экране.
- **Ошибка** — причина и действие, не «что-то пошло не так»: текст с `role="alert"`
  рядом с полем (`.form-error` в `ProfilePanel`, `.error-text` в `AuthPanel`),
  целые страницы — `pages/errordocs/*.vue` (401, 403, 404, 429, 500, 503).
- **Успех** — тост, а не модалка: `useNotification().success('…')` (в
  `ProfilePanel` — «Профиль сохранён», «Фото профиля сохранено»), `toast({ type,
  message, duration })` для событий вроде завершённой сессии в `FocusPanel`.
  Показывает `ToastContainer`.
- **Нет прав** и **слишком много данных** — тоже состояния, а не край: продумывай сразу.

На витрине карточка «Пустое состояние списка» — это ручная разметка-образец, а не
компонент `EmptyState` (сам `EmptyState` на витрину не попал, смотри `pages/index.vue`
и `TaskList`).

### Где смотреть

`pages/index.vue` — рабочее пространство со всеми разделами: сверху `StatsOverview`
(если включена статистика), дальше по `uiStore.activeNav`:

| Раздел | Что рендерится |
| --- | --- |
| `board` | `BranchMobileView` на мобильном, иначе `LazyBranchFlow`; мобильный считается как `window.innerWidth < 768` |
| `tasks` | `TaskToolbar`, `EmptyState` при пустом списке, `TaskSections`, `TasksBoardIsland`, модалка `LazyTaskForm` |
| `shop` | `LazyFocusPanel` (экран фокуса) |
| `friends` | `LazyFriendsPanel` (общий доступ) |
| `analytics` | `LazyAnalyticsPanel` |
| `settings` | `LazySettingsPanel` |

Плюс `LazyGuidedTourOverlay` поверх.

Другие страницы: `pages/onboarding.vue`, `pages/auth.vue`, `pages/register.vue`,
`pages/profile.vue`, `pages/terms.vue`, `pages/privacy.vue`, `pages/roadmap.vue`,
`pages/support.vue`, `pages/gallery.vue`.

## 6. Что нельзя

- UI-библиотеки и утилитарные фреймворки: Tailwind, Headless UI, shadcn, Element,
  Vuetify, MUI.
- Новые hex-цвета и новые токены без явного запроса; вместо этого — `color-mix`
  от существующего токена.
- Хардкод `px` в padding / margin / gap / radius (исключение — `0` и `1px` границы).
- `border-radius: 999px` — есть `var(--radius-full)`.
- `transition: all` и `will-change: all` — перечисляй конкретные свойства.
- `overflow-wrap: anywhere` и `word-break: break-all` на заголовках.
- `v-html` с неэкранированным пользовательским текстом.
- Вторая chart-библиотека рядом с уже выбранной; смешивать Phosphor и Lucide
  на одном экране.
- Два равных акцента на экране: главное действие одно.
- Второй индикатор загрузки: их два по назначению — `AppSpinner` (кружок по кругу) в кнопках и виджетах, `DotSphereLoader` (сфера) на загрузке страниц.
- Паддинг `GlassCard` плюс собственный паддинг внутри; если карточка задаёт
  `--node-pad`, ставь `no-padding`.

## 7. Как сверяться

1. **Витрина `/gallery`** — 21 компонент отрисован живьём (каркас, примитивы,
   формы), ещё 8 описаны текстом на карточках «Глобальные слои и оболочки»
   (`CustomCursor`, `ToastContainer`, `AppLaunchScreen`, `PageLoadingOverlay`,
   `TheHeader`, `TheNavbar`, `NotificationCenter`, `PublicInfoPage`). Шесть
   компонентов на витрину не попали: `AppModal`, `ConfirmDialog`, `AppNoteEditor`,
   `AppSegmentedControl`, `Skeleton`, `EmptyState` — где их смотреть, написано в
   таблице раздела 4. Служебная страница: в навигации её нет, роботам закрыта.
2. **Живой экран-аналог** — как компонент стоит в реальной композиции.
3. **Токены и миксины** — чем именно собирается: `assets/styles/tokens/`,
   `assets/styles/mixins.scss`.
4. **Скриншоты** — `docs/design/shots/` (онбординг 1440/900/390 и сцены в 1440).
   Обновить свои:
   ```bash
   npm run dev:local
   npm run shot -- --path /onboarding
   npm run shot -- --path /onboarding --selector "#scene-board" --name board
   npm run shot -- --url https://example.com --name ref-example
   ```
5. **Эталонные снимки e2e** — `tests/e2e/visual.spec.ts-snapshots/` (hero, board,
   tasks, analytics, focus × desktop/tablet/mobile). Проверка после правки:
   ```bash
   npm run test:visual
   ```
6. **Скилл `design-language`** — тот же язык в коротком виде; загружай его перед
   работой над экраном.

Мини-чек-лист перед сдачей экрана:

- [ ] пройдено на 1440 / 900 / 390, ничего не обрезается по горизонтали;
- [ ] отступы, радиусы, цвета и движение — только токенами и миксинами;
- [ ] состояния продуманы и привязаны к экрану: пусто (задачи — «Задач пока нет»,
      аналитика — заглушка виджета с `emptyHint`, фокус — подсказка о старте),
      загрузка (`AppSpinner`), ошибка (`role="alert"` с причиной и действием),
      успех — тост `useNotification`/`ToastContainer`, а не модалка;
- [ ] тап-зоны ≥ `--touch-target`, фокус видим, у иконок есть имена. На тач-устройствах
      проверяй по условию `@media (pointer: coarse), (max-width: 767px)`: планшет
      с пальцем (`include mobile` его не покрывает) должен получить ту же зону;
- [ ] контраст текста и иконок — WCAG AA: 4.5:1 для обычного текста, 3:1 для
      крупного и для границ контролов. Иконку на цветной подложке считает
      `contrastInk` из `utils/contrastColor.ts`;
- [ ] `prefers-reduced-motion` не ломает смысл;
- [ ] одна библиотека иконок, один индикатор загрузки, один главный акцент;
- [ ] `npm run lint:styles`, `npx html-validate`, `npm run typecheck` — без новых замечаний.
