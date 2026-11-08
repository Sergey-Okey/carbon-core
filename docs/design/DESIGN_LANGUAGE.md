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
| `--radius-lg` | 24px | крупные карточки и панели |
| `--radius-agent` | 44px | карточка разговора агента на телефоне; единственный радиус вне общей шкалы, запрошен владельцем явно (тикет 0005) |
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
| `--text-2xs` … `--text-3xl` | 0.625, 0.75, 0.875, 1, 1.125, 1.25, 1.5, 2 rem |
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
| `TheNavbar` | навигация: на десктопе остров слева, на телефоне — нижний бар в вид хедера | тикет #0002: стеклянная подложка с размытием, светлая кромка сверху, скруглённые верхние углы, низ вплотную к кромке экрана; активный таб — акцентная иконка с точкой; тикет #0006: на время диалога Тими бар плавно уезжает вниз и не ловит фокус, возвращается свайпом вверх по карточке |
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
раздела, `HeaderQuickActions`: таймер фокуса, кнопка AI, уведомления, профиль),
дальше — `main` с панелями и виджетами. На телефоне навигация — нижний бар
в вид хедера: стеклянная подложка с размытием, светлая кромка сверху,
скруглённые верхние углы.

### Доска

`components/branch/BranchFlow.vue` на Vue Flow: узлы `BranchNode` и `MilestoneNode`,
связи-кривые, нижний тулбар `BoardControls`, навигация — `TheNavbar`.
Присутствие участников рисует `BoardPresenceLayer` (курсоры живых людей).
Панели и модалки доски — в `components/branch/`: `BoardControls`, `BoardTabs`,
`BoardTaskPicker`, `BoardContextMenu`, `NodeEditorModal`, `BranchModal`.

На телефоне (<768px) секция «Доска» вместо холста веток рендерит хаб «Тими»
(`components/ai/TimiHub.vue`, состояние в `composables/useTimi.ts` — только
в памяти устройства, черновой режим без сервера и агентского мозга). Холст
хаба следует теме (раунд 7, тикет #0011: правило «всегда тёмный» тикета #0004
отменено владельцем): в светлой теме холст белый (`--color-bg`), точки сетки
и чернила тёмные (`--color-text-primary`), в тёмной — наоборот; точечная
сетка (radial-gradient на замесе токенов) растянута на весь вьюпорт — слой
`position: fixed`, включая зону верхней планки (тикет #0009). Fixed-слой сам
красится `--timi-canvas` — без светлых полей вокруг секции в светлой теме.
Верхняя планка остаётся штатным матовым стеклом TheHeader (`--glass-surface`
+ `--glass-filter`): гейт `timi-wave-live` из раунда 5 отменён в раунде 7 —
точки под планкой размываются её стеклом, это запрос владельца; TheHeader
при этом не правится вовсе. Заголовок по центру сверху — не «Тими», а фраза
дня: десять дословных строк владельца в `useTimi.ts`, и это призывы написать
агенту, а не мотивационные цитаты (раунд 9, тикет #0013); выбор
детерминированный — день года по модулю десяти, в полночь фраза меняется
(таймер в хабе), без хранилища. Диалог начат — заголовок-призыв убирается
вместе с небом, лента получает всё место; очистка чата возвращает и то, и
другое (раунд 12, тикет #0016). В пустом чате вся площадь холста — мерцающее
волнообразное звёздное небо (раунд 9; dot-matrix волна в две точки шириной
убрана): canvas 2D, rAF, звёзды со случайными координатами по всей площади,
число от площади холста (клампы 60…320), у каждой своя фаза и скорость
мерцания; по небу идёт зыбь яркости из двух случайных волн (раунд 11,
тикет #0015: направление, частота, скорость и фаза каждой сеются
`Math.random` при каждом заходе в пустой чат, направление медленно дрейфует
синусоидой) — скидывается не шум, а волна света по всей площади, рисунок
не повторяется от цикла к циклу. Цвет звёзд — акцент
пользователя, но подмешан красным по дисциплине: `useTimi` за последние
семь дней считает дни с закрытыми привычками (вес 0.6) и дни с любым
закрытием (вес 0.4), процент подмеса — `(1 − оценка) · 45`, максимум 45%.
Подмес живёт только в хабе: локальная `--timi-accent` у секции (color-mix
`--color-accent` и `--color-error`) и та же формула в JS для canvas;
глобальный акцентный токен и `utils/accentColors.ts` не тронуты. Вкладка
скрыта — кадр стоит, `prefers-reduced-motion` заменяет движение статичным
кадром. Переписка начата — небо исчезает,
и лента диалога (`role="log"`, `aria-live="polite`) ложится на холст темы:
сообщения агента — стекло слева, сообщения человека — то же стекло справа,
потолок 85% ширины ленты (раунд 14, тикет #0018, вернул стороны после
эксперимента раунда 13 с полной шириной; миксин `glass` на локальной
поверхности `--glass-surface`, замешанной от поверхности темы — в светлой
теме светлое): роли различает
сторона ленты и подпись, а не заливка, поверхность у обеих одна; лента
вытянута из бокового паддинга layout'а отрицательными полями и держит
3px сама — пузыри в 3px от края экрана по явной цифре владельца (раунд 15,
тикет #0019; число вне шкалы токенов, stylelint даёт warning);
ответы агента
подписаны именем «Тими» над пузырём (раунд 14; `meta-text`, приглушённая
краска, отступ `--space-1`), сообщения человека — без подписи (раунд 12, тикет
#0016); «печатает» — анимация точек, ошибка — `--color-error` плюс
иконка (два канала, не только цвет).

Чатов несколько (раунд 9, тикет #0013): список живёт только в памяти модуля
`useTimi` — ни персиста, ни сервера; перезагрузка возвращает один пустой чат.
Когда чатов два и больше, под заголовком появляется лента пилюль
(`aria-label="Чаты Тими"`, горизонтальный скролл без полос): неактивная пилюля
— прозрачное стекло `--radius-full` с обрезанным заголовком (первое сообщение
пользователя или «Новый чат»), активная — чуть плотнее замеса и с крестиком
удаления (`aria-label="Удалить чат"`, Lucide X) справа; крестик виден только
на активном чате — минимализм по запросу владельца. «Плюс» на карточке
заводит новый чат, прежний остаётся в ленте; удаление активного открывает
соседний, удаление последнего заменяется свежим пустым. Переключение чата
сбрасывает композер: чужой черновик не переезжает, пустой чат снова 40dvh.

Внизу — плавающая карточка разговора (`TimiPanel.vue`): высота 40dvh в
пустом чате (dvh, чтобы клавиатура не съедала), в диалоге сужается вдвое —
до 20dvh (тикет #0008), в край без боковых отступов (`inset-inline: 0`),
радиус — собственный токен `--radius-agent` (44px, запрос владельца).
Карточка прижата к вьюпорту (`position: fixed`): предки до самой полосы
резерва закрывают низ `overflow: hidden`, поэтому спуск к кромке экрана из
потока невозможен. Зазор снизу в обычном состоянии — 3px над видимой
полосой навбара: `calc(var(--board-tabbar-height) + 3px)` (раунд 15,
тикет #0019: путь был 20px → 8px → вплотную к резерву → 3px, финальная
цифра — слово владельца). Карточка в этой формуле знает высоту таббара —
исключение из правила «не дублировать резерв»: она fixed и вне потока,
резерв нужен скроллу ленты, а не ей; холст по-прежнему таббар не знает.
Когда главное меню скрыто, карточка плавно опускается к
нижнему краю экрана (зазор `--space-2`) и поднимается обратно вместе с меню
(`inset-block-end` на токенах движения). Фон карточки — матовое стекло:
полупрозрачная поверхность `--glass-surface` (внутри хаба замешана от
поверхности темы — в светлой теме светлая) и размытие стандартным токеном
`--glass-filter` через `backdrop-filter`, сквозь которое просвечивает
точечный холст темы; миксин `glass` при этом не включается целиком — он ставит
`position: relative`, а карточка остаётся `fixed`, поэтому из миксина
взяты только overflow hidden, поверхность и backdrop-filter (префикс
`-webkit-` до стандартного свойства). Градиент — замесы акцента
пользователя через color-mix без новых hex — живёт на псевдоэлементе
`::before` и размыт `blur(50px)` в мягкий диффузный ореол. Замесы считают
от локальной `--timi-accent` (карточка стоит внутри секции хаба, токен
наследуется): красный по дисциплине подмешивается и в ореол, и в иконку
отправки, а вне хаба — откат на чистый `--color-accent` (раунд 9). Раунд 7
(тикет #0011): по референсу владельца градиент насыщенный — светлая
периwinkle-кромка сверху и по краям, глубокий центр: доля акцента в центре
38%, в кромке 70% на чернилах темы (в тёмной теме кромка светлее центра,
в светлой — насыщеннее пастельного центра); вуаль центра плотная, холст
лишь слегка просвечивает. Чернила карточки (тема разговора, плейсхолдер,
ввод) держат контраст ≥4.5:1 в обеих темах; акцент меняется в настройках —
карточка перекрашивается следом. Раунд 8 (тикет #0012): градиент живой —
непрерывно медленно движется в пустом чате, при вводе и в диалоге, в обеих
темах. Два compositor-слоя: `::before` остаётся базовым ореолом и «дышит»
(scale 1 → 1.05 → 1 плюс микро-translate 0.5%, период 16s), `::after` —
второй световой слой из тех же замесов `--card-mid`/`--card-rim-soft` без
новых цветов, встречный орбитальный дрейф (translate3d ±4%, rotate ±2.5deg)
и пульс opacity 0.65 → 1 → 0.65, период 22s. Периоды разные и некруглые —
цикл не читается повтором; длительности — локальные переменные компонента
`--card-breath-duration`/`--card-drift-duration` по прецеденту
`--card-halo-blur`, не глобальные токены (`--duration-*` слишком коротки для
ambient). Keyframes содержат только transform/opacity — статичный
`blur(50px)` не пересчитывается каждый кадр, браузер сам не рисует скрытую
вкладку (JS-пауза не нужна, в отличие от rAF-звёздного неба холста). Псевдослои
вынесены за кромку отрицательным inset (-12%), чтобы дрейф не оголял край
под `overflow: hidden`; pointer-events: none и z-index: -1 у обоих — тапы и
свайпы проходят сквозь них. Фон `::before` рисуется в размере панели по
центру выноса — статичный кадр совпадает с раундом 7, кромка остаётся у
краёв. Амплитуды ограничены (translate ≤6%, scale ≤1.06, opacity не ниже
0.65), блик `::after` смещён выше середины — зона под словом статуса,
плейсхолдером и вводом не уходит в светлое пятно, контраст чернил ≥4.5:1 в
любой фазе цикла в обеих темах. При `prefers-reduced-motion: reduce` обоим
слоям `animation: none` — статичный кадр (нынешний вид), без движения
совсем. Верхний ряд: слева круглый «плюс» — новый
чат, по центру тема разговора с точечной дорожкой, справа «очистить чат».
Раунд 7: до первого сообщения пользователя заголовок пуст (слово статуса
не показывается, typing читается по бегущей дорожке), после — обрезанное
первое сообщение пользователя как тема; ошибка видима всегда. В пустом чате
«плюс» (при пустом черновике) и «очистить» честно `disabled` — приглушение
по образцу AppButton (opacity 0.45, cursor not-allowed) плюс `aria-disabled`,
чтобы «не нажимается» читалось как «нечего очищать», а не как поломка.
Круглые кнопки — не меньше `--touch-target`, ряд остаётся сверху во всех
состояниях. Тело карточки под верхним рядом — само поле ввода (тикет #0008,
пилюли-инпута больше нет): прозрачная textarea одной строкой прижата к низу
тела, матовое стекло и ореол просвечивают, чернила `--timi-ink`; шрифт набора
и подсказки — один общий размер проекта 16px (`--text-md`; 32px-запрос
тикета #0010 отменён владельцем в раунде 10, тикет #0014; 16px — ровно
порог авто-зума мобильных браузеров), с отступом слева `--space-2`, чтобы
hint не прилипал к кромке стекла;
обводки фокуса у поля нет (запрос владельца, раунд 7) — фокус доступен через
aria-label и кромку карточки; тап по пустому месту тела возвращает фокус
полю (click после свайпа глушится, чтобы жест не открывал клавиатуру).
Круглая кнопка отправки — справа, выровнена по нижней кромке поля, 48px
(`--space-12`, запрос владельца раунд 9; касательный минимум
`--touch-target` перекрыт), иконка ArrowUp 20px, цвет — `--timi-accent`. На карточке, кнопках и поле `touch-action: manipulation` —
тап без задержки double-tap zoom на устройстве (раунд 7). Поток высоты:
пустой чат — карточка раскрыта на 40dvh; первое же событие ввода сужает её
до 20dvh и она становится компактным композером, сообщения в ленте держат
её узкой; новый чат и очистка возвращают 40dvh. Переход высоты и спуск за
меню анимированы токенами движения (`block-size` перечислен в транзишене
явно, не `transition: all`), при `prefers-reduced-motion` — мгновенно.
Свайп по любой точке карточки (градиент, верхний ряд, поле): вверх —
возвращает спрятанное меню, вниз — прячет снова (порог — токен `--space-12`,
горизонтальный свайп не перехватывается; уступаем только собственной
прокрутке textarea, когда текст выше видимой области). Отправка — Enter и
кнопкой. Цифр и чипов
на холсте и в карточке нет: чипы-подсказки и dot-matrix цифра задач дня
из тикетов 0002–0004 убраны совсем. Демо-ответ Тими печатается постепенно —
`setInterval` по словам в `useTimi`, статус `typing` держится до конца
потока; при `prefers-reduced-motion` реплика встаёт целиком сразу.

Главное меню на телефоне — нижние табы на всю ширину у нижней кромки,
в вид хедера: стеклянная подложка `--glass-surface` с размытием
`--glass-filter` из миксина `glass`, светлая кромка по верхнему краю
(`border-block-start: var(--ui-border)`), скруглённые верхние углы
`--radius-lg`; низ вплотную к кромке экрана, место под home-indicator
(`env(safe-area-inset-bottom)` входит в высоту бара). Строка касаний —
`--board-tabbar-height`. Активный таб — акцентная иконка с точкой под ней (два
признака, не только цвет); неактивные — вторичный текст без заливки.
В пустом чате меню видно изначально, но свайп вниз прячет его и там тоже
(раунд 11, тикет #0015 — прежний запрет тикета #0006 снят владельцем);
когда диалог начат — уезжает
вниз само (transform и opacity на токенах движения) и после транзишена
переключается в `visibility: hidden`, чтобы не ловить фокус и тапы; свайп
вверх по карточке Тими возвращает его в любом состоянии чата (состояние —
`mobileMenuHidden` в `ui.store`, не персистируется; очистка чата до нуля
возвращает меню).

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
| `board` | `LazyBranchFlow` (одинаково на десктопе и телефоне) |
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
