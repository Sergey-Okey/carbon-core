---
version: 1.1
name: Core of Life
description: >-
  Дизайн-система carbon-core: тёмная графитовая база, стеклянные поверхности,
  тонкие границы, единый акцент через color-mix и строгая сетка 4px.
colors:
  background: '#121212'
  surface: '#1e1e1e'
  surface-2: '#252525'
  surface-3: '#2c2c2c'
  border: '#2a2a2a'
  on-background: '#d6d6d6'
  on-surface: '#d6d6d6'
  on-surface-variant: '#adadad'
  muted: '#9a9a9a'
  inverse-ink: '#121212'
  primary: '#d6d6d6'
  on-primary: '#121212'
  on-error: '#121212'
  success: '#4caf7f'
  warning: '#f59e0b'
  error: '#ff4d4d'
  bronze: '#c08a52'
  silver: '#b0b0b0'
  gold: '#c9b06a'
  platinum: '#c8c6c2'
  accent-blue: '#2563EB'
  accent-green: '#16A34A'
  accent-orange: '#EA580C'
  accent-purple: '#7C3AED'
  accent-red: '#DC2626'
  accent-teal: '#0D9488'
  light-background: '#f5f5f5'
  light-surface: '#ffffff'
  light-surface-2: '#f0f0f0'
  light-surface-3: '#e8e8e8'
  light-border: '#4d4d4d'
  light-on-background: '#2b2b2b'
  light-on-surface: '#2b2b2b'
  light-on-surface-variant: '#4a4a4a'
  light-muted: '#5c5c5c'
  light-inverse-ink: '#f5f5f5'
  light-primary: '#2b2b2b'
  light-on-primary: '#f5f5f5'
  light-on-error: '#f5f5f5'
  light-success: '#00703c'
  light-warning: '#8a5a00'
  light-error: '#cc0000'
  light-bronze: '#9a6230'
  light-silver: '#8e8e8e'
  light-gold: '#b88700'
  light-platinum: '#9f9f9f'
typography:
  display:
    fontFamily: Inter
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: -0.035em
  heading-1:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  heading-2:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  heading-3:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0px
  body:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  caption:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: 0px
  label:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1
    letterSpacing: 0px
  label-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0px
  action-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0px
  eyebrow:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0.08em
  field-label:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: 0px
  control-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0px
  stat-timer:
    fontFamily: Space Grotesk
    fontSize: 14px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: 0px
  stat-timer-lg:
    fontFamily: Space Grotesk
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.04em
rounded:
  xs: 10px
  sm: 14px
  md: 20px
  lg: 28px
  xl: 36px
  full: 999px
  agent: 44px
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-5: 20px
  space-6: 24px
  space-7: 28px
  space-8: 32px
  space-9: 36px
  space-10: 40px
  space-11: 44px
  space-12: 48px
  space-14: 56px
  space-16: 64px
  control-height-sm: 40px
  control-height-md: 48px
  control-height-lg: 48px
  control-icon-size: 36px
  touch-target: 44px
  panel-padding: 20px
  panel-gap: 16px
  island-item: 48px
  island-gap: 8px
  island-pad-block: 8px
  island-pad-inline: 12px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.label-md}'
    rounded: '{rounded.full}'
    height: '{spacing.control-height-md}'
    padding: '{spacing.space-4}'
  button-primary-touch:
    height: '{spacing.touch-target}'
  button-primary-large:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.action-lg}'
    rounded: '{rounded.full}'
    height: '{spacing.control-height-lg}'
    padding: '{spacing.space-6}'
  button-secondary:
    backgroundColor: transparent
    textColor: '{colors.on-surface-variant}'
    typography: '{typography.label-md}'
    rounded: '{rounded.full}'
    height: '{spacing.control-height-md}'
    padding: '{spacing.space-3}'
  button-danger:
    backgroundColor: '{colors.error}'
    textColor: '{colors.on-error}'
    typography: '{typography.label-md}'
    rounded: '{rounded.full}'
    height: '{spacing.control-height-md}'
    padding: '{spacing.space-4}'
  button-ghost:
    backgroundColor: transparent
    textColor: '{colors.on-surface-variant}'
    rounded: '{rounded.full}'
    height: '{spacing.control-icon-size}'
    width: '{spacing.control-icon-size}'
  button-link:
    backgroundColor: transparent
    textColor: '{colors.on-background}'
    typography: '{typography.body}'
  badge-neutral:
    backgroundColor: '{colors.surface-2}'
    textColor: '{colors.on-surface-variant}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    height: '{spacing.space-5}'
    padding: '{spacing.space-2}'
  badge-accent:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
  badge-success:
    textColor: '{colors.success}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
  badge-warning:
    textColor: '{colors.warning}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
  badge-error:
    textColor: '{colors.error}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
  badge-eyebrow:
    textColor: '{colors.on-surface-variant}'
    typography: '{typography.eyebrow}'
  input:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    typography: '{typography.body}'
    rounded: '{rounded.md}'
    height: '{spacing.control-height-md}'
    padding: '{spacing.space-4}'
  input-focus:
    backgroundColor: '{colors.surface-2}'
    textColor: '{colors.on-surface}'
  input-invalid:
    textColor: '{colors.error}'
    rounded: '{rounded.md}'
  input-large:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    typography: '{typography.control-lg}'
    rounded: '{rounded.md}'
    height: '{spacing.control-height-lg}'
    padding: '{spacing.space-5}'
  input-small:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    typography: '{typography.caption}'
    rounded: '{rounded.md}'
    height: '{spacing.control-height-sm}'
    padding: '{spacing.space-3}'
  field-label:
    textColor: '{colors.on-background}'
    typography: '{typography.field-label}'
  field-hint:
    textColor: '{colors.muted}'
    typography: '{typography.caption}'
  field-error:
    textColor: '{colors.error}'
    typography: '{typography.body}'
  card-glass:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    padding: '{spacing.panel-padding}'
  card-task:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    padding: '{spacing.space-5}'
  card-task-compact:
    rounded: '{rounded.lg}'
    padding: '{spacing.space-4}'
    height: '{spacing.space-14}'
  card-agent:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.agent}'
  card-nested:
    rounded: '{rounded.xl}'
  modal:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    padding: '{spacing.space-6}'
  modal-header:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    height: '{spacing.space-14}'
    padding: '{spacing.panel-padding}'
  tooltip:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-background}'
    typography: '{typography.caption}'
    rounded: '{rounded.md}'
    padding: '{spacing.space-2}'
  navigation-desktop:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.full}'
    height: '{spacing.control-icon-size}'
    width: '{spacing.control-icon-size}'
  navigation-mobile:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    height: '{spacing.touch-target}'
  island:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.full}'
    height: '{spacing.island-item}'
    width: '{spacing.island-item}'
    padding: '{spacing.island-pad-block}'
  island-stack:
    padding: '{spacing.island-pad-inline}'
  header:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.on-surface}'
    rounded: '{rounded.lg}'
    height: '{spacing.space-11}'
    padding: '{spacing.space-2}'
  spinner:
    rounded: '{rounded.sm}'
    size: '{spacing.space-3}'
  timer-digits:
    textColor: '{colors.on-background}'
    typography: '{typography.stat-timer}'
  timer-digits-large:
    textColor: '{colors.on-background}'
    typography: '{typography.stat-timer-lg}'
  page-title:
    textColor: '{colors.on-background}'
    typography: '{typography.display}'
  section-title:
    textColor: '{colors.on-background}'
    typography: '{typography.heading-1}'
  panel-title:
    textColor: '{colors.on-background}'
    typography: '{typography.heading-2}'
  card-title:
    textColor: '{colors.on-background}'
    typography: '{typography.heading-3}'
  text-body-lg:
    textColor: '{colors.on-surface}'
    typography: '{typography.body-lg}'
  text-meta:
    textColor: '{colors.muted}'
    typography: '{typography.body}'
  divider:
    backgroundColor: '{colors.border}'
  surface-top-chip:
    backgroundColor: '{colors.surface-3}'
    textColor: '{colors.on-surface-variant}'
    rounded: '{rounded.full}'
  inverse-chip:
    backgroundColor: '{colors.inverse-ink}'
    textColor: '{colors.on-background}'
  reward-bronze:
    textColor: '{colors.bronze}'
  reward-silver:
    textColor: '{colors.silver}'
  reward-gold:
    textColor: '{colors.gold}'
  reward-platinum:
    textColor: '{colors.platinum}'
  accent-blue:
    backgroundColor: '{colors.accent-blue}'
  accent-green:
    backgroundColor: '{colors.accent-green}'
  accent-orange:
    backgroundColor: '{colors.accent-orange}'
  accent-purple:
    backgroundColor: '{colors.accent-purple}'
  accent-red:
    backgroundColor: '{colors.accent-red}'
  accent-teal:
    backgroundColor: '{colors.accent-teal}'
  light-theme-surface:
    backgroundColor: '{colors.light-background}'
    textColor: '{colors.light-on-background}'
  light-card:
    backgroundColor: '{colors.light-surface}'
    textColor: '{colors.light-on-surface}'
    rounded: '{rounded.lg}'
    padding: '{spacing.panel-padding}'
  light-surface-raised:
    backgroundColor: '{colors.light-surface-2}'
    textColor: '{colors.light-on-surface-variant}'
  light-surface-top:
    backgroundColor: '{colors.light-surface-3}'
    textColor: '{colors.light-on-surface-variant}'
  light-field-hint:
    textColor: '{colors.light-muted}'
    typography: '{typography.caption}'
  light-input:
    backgroundColor: '{colors.light-surface}'
    textColor: '{colors.light-on-surface}'
    rounded: '{rounded.md}'
    height: '{spacing.control-height-md}'
    padding: '{spacing.space-4}'
  light-primary-action:
    backgroundColor: '{colors.light-primary}'
    textColor: '{colors.light-on-primary}'
    rounded: '{rounded.full}'
    height: '{spacing.control-height-md}'
  light-button-danger:
    backgroundColor: '{colors.light-error}'
    textColor: '{colors.light-on-error}'
    rounded: '{rounded.full}'
  light-status-success:
    textColor: '{colors.light-success}'
  light-status-warning:
    textColor: '{colors.light-warning}'
  light-status-error:
    textColor: '{colors.light-error}'
  light-divider:
    backgroundColor: '{colors.light-border}'
  light-inverse-chip:
    backgroundColor: '{colors.light-inverse-ink}'
    textColor: '{colors.light-on-background}'
  light-reward-bronze:
    textColor: '{colors.light-bronze}'
  light-reward-silver:
    textColor: '{colors.light-silver}'
  light-reward-gold:
    textColor: '{colors.light-gold}'
  light-reward-platinum:
    textColor: '{colors.light-platinum}'
---

# Design System: Core of Life

Эта спецификация описывает намерение, примеры и мотивацию. Текущие числа и responsive/theme contexts проверять по [сгенерированным токенам](design-tokens.json) и SCSS; YAML выше — краткое описание, не второй runtime источник. [Карта системы](README.md).

## 1. Visual Theme & Atmosphere

Core of Life выглядит как спокойный рабочий инструмент, собранный из графита и матового стекла. По умолчанию включена тёмная тема: почти чёрный фон #121212 («графитовая ночь»), поверхности чуть светлее — от #1e1e1e до #2c2c2c, и одна тонкая граница на всё: белая линия прозрачностью 8% в тёмной теме и чёрная прозрачностью 12% в светлой. Светлая тема — это тот же инструмент при дневном свете: фон #f5f5f5, белые карточки #ffffff, тёмный текст #2b2b2b. Ощущение — тихая плотность: много информации, но без визуального шума, каждый следующий слой отличается на пару шагов яркости, а не на контрастную плашку.

Стекло — главный материал поверхностей. Панели, шапка и навигация используют размытие фона (blur 20px с насыщением 1.35), а модальные окна — более плотное размытие 30px с насыщением 1.8. Тени почти не используются: иерархия строится тонкими границами, разницей поверхностей и прозрачностью. Акцент один на экран и меняется пользователем: по умолчанию это светлый графит #d6d6d6 в тёмной теме и #2b2b2b в светлой, плюс палитра из шести цветов. Из этого акцента через color-mix собираются hover-подсветки, обводки фокуса и фоновые заливки — новых hex-цветов в интерфейсе не появляется. Числа, таймеры и счётчики набраны табличными цифрами, поэтому не «прыгают» при обновлении.

## 2. Color Palette & Roles

### Primary Foundation

- **Графитовая ночь (#121212)** — `--color-bg`: основной фон приложения в тёмной теме, самый нижний слой.
- **Тёмный сланец (#1e1e1e)** — `--color-surface-1`: карточки, панели, поля ввода, поверхность модальных окон.
- **Приподнятый сланец (#252525)** — `--color-surface-2`: вторая ступень поверхности, фон полей в фокусе, нейтральные бейджи, подсказки.
- **Верхний сланец (#2c2c2c)** — `--color-surface-3`: третья ступень, мелкие чипы и подложки иконок-подсказок.
- **Пепельная линия (#2a2a2a)** — `--color-border`: базовый цвет границы в теме; видимая граница интерфейса задаётся прозрачной линией `rgba(255, 255, 255, 0.08)` в тёмной теме и `rgba(0, 0, 0, 0.12)` в светлой.
- **Дневная бумага (#f5f5f5)** — `--color-bg` в светлой теме, фон страницы.
- **Чистый лист (#ffffff)** — `--color-surface-1` в светлой теме: карточки и поля.
- **Светлый сланец (#f0f0f0)** и **светлый верхний сланец (#e8e8e8)** — `--color-surface-2` и `--color-surface-3` в светлой теме.
- **Дневная линия (#4d4d4d)** — `--color-border` в светлой теме.

### Accent & Interactive

- **Светлый графит (#d6d6d6)** — акцент по умолчанию в тёмной теме (`--color-accent`): заливка главной кнопки, активный пункт навигации, обводка фокуса.
- **Ночной графит (#2b2b2b)** — акцент по умолчанию в светлой теме.
- **Чернила на акценте** — `--color-accent-ink`: в CSS по умолчанию равен фону (#121212 в тёмной теме, #f5f5f5 в светлой). При выборе акцента скрипт считает контраст и перезаписывает токен значением #1a1a1a для светлого акцента или #f7f7f7 для тёмного.
- **Синий (#2563EB)** — пользовательский акцент «Синий».
- **Зелёный (#16A34A)** — акцент «Зелёный».
- **Оранжевый (#EA580C)** — акцент «Оранжевый».
- **Фиолетовый (#7C3AED)** — акцент «Фиолетовый».
- **Красный (#DC2626)** — акцент «Красный».
- **Бирюзовый (#0D9488)** — акцент «Бирюзовый».

### Typography & Text Hierarchy

- **Тёплый графит (#d6d6d6)** — `--color-text-primary`: основной текст в тёмной теме. В светлой теме — **угольный (#2b2b2b)**.
- **Приглушённый графит (#adadad)** — `--color-text-secondary`: вторичный текст, подписи навигации, описание. В светлой теме — **тёмно-серый (#4a4a4a)**.
- **Пепельный (#9a9a9a)** — `--color-text-muted`: подсказки, плейсхолдеры, пустые состояния. В светлой теме — **серый камень (#5c5c5c)**.
- **Инверсия (#121212)** — `--color-text-inverse`: текст на инверсной поверхности; в светлой теме #f5f5f5.

### Functional States

- **Нефрит (#4caf7f)** — `--color-success` в тёмной теме: выполненная привычка, успешные бейджи.
- **Глубокий зелёный (#00703c)** — `--color-success` в светлой теме: тот же смысл, но темнее ради читаемого текста на светлом фоне.
- **Янтарь (#f59e0b)** — `--color-warning` в тёмной теме: предупреждения и приближающиеся сроки.
- **Тёмный янтарь (#8a5a00)** — `--color-warning` в светлой теме.
- **Коралловый сигнал (#ff4d4d)** — `--color-error` в тёмной теме: ошибки, просроченные задачи, опасные действия.
- **Красный сигнал (#cc0000)** — `--color-error` в светлой теме.
- **Награды:** бронза #c08a52, серебро #b0b0b0, золото #c9b06a, платина #c8c6c2 в тёмной теме; в светлой — #9a6230, #8e8e8e, #b88700, #9f9f9f. Это уровни достижений, не интерфейсные статусы.

## 3. Typography Rules

### Hierarchy & Weights

Основной шрифт — **Inter** (запасные — Segoe UI и системный sans-serif). Он несёт весь интерфейс: заголовки, кнопки, поля, описания. Для крупных публичных заголовков и таймеров используется **Space Grotesk**, в auth-сцене — **Manrope**, а рукописный **Caveat** появляется только в онбординге. Смешивать три гарнитуры на одном экране нельзя.

Иерархия строится от 14px: тело текста 14px с межстрочным 1.5 — это база плотного рабочего экрана. Заголовок первого уровня — 24px, вес 600, интерлиньяж 1.25, трекинг −0.02em; второй уровень — 20px с теми же параметрами; третий — 16px без отрицательного трекинга. Крупный заголовок экрана — `clamp(1.5rem, 3vw, 2.5rem)` с интерлиньяжем 1.05 и трекингом −0.035em, герой-заголовок публичных страниц — `clamp(2.2rem, 7vw, 4.4rem)`. Метки-«брови» — 12px, вес 600, трекинг 0.08em, капсом; бейджи — 12px весом 600; подписи полей — 16px весом 500; текст кнопок — 14px весом 500.

Крупные формы (auth, поля размера `lg`) используют высоту 56px и кегль 18px, чтобы поле читалось и попадало пальцем. На мобильном любой ввод принудительно получает 16px, чтобы Safari не зумил страницу. Таймеры и счётчики набираются табличными цифрами (`tabular-nums`), а крупные таймеры — Space Grotesk с трекингом −0.04em.

### Spacing Principles

Межбуквенный интервал отрицательный только у крупных заголовков (от −0.02em до −0.035em) — так плотные заголовки выглядят собранными. У тела текста трекинг нулевой, у капс-меток — положительный 0.08em. Межстрочный: 1.5 для читаемого текста, 1.25 для заголовков и подписей, 1 для кнопок, бейджей и таймеров. Заголовки не растягивают строку шире 45–75 символов, а короткие заголовки переносятся сбалансированно.

## 4. Component Stylings

### Buttons

Кнопки полностью круглые (`--radius-full`, 999px), без внешней тени. Главная кнопка — заливка акцентом с чернилами на нём; вторичная — прозрачная с тонкой границей и вторичным текстом; призрачная — без границы, только текст и подсветка при наведении; опасная — заливка цветом ошибки. Высота среднего размера 40px, крупного — 56px, мелкого — 36px; на тач-устройствах и мобильном средняя и мелкая кнопки поднимаются до 44px. Кнопка-иконка квадратная 36px на десктопе и 44px на тач-экране. При нажатии кнопка сжимается до 0.96, при наведении главная теряет плотность до 0.88, вторичная и призрачная получают 8% акцента в фоне. Фокус — контур 2px цветом акцента с отступом 2px. Загрузка внутри кнопки показывается крутящимся `AppSpinner`, текст при этом скрывается.

### Cards & Containers

Карточки — крупные, радиус 24px, внутренний отступ 16px по умолчанию и 20px у карточки задачи. Обычная стеклянная карточка использует размытие фона и тонкую границу; непрозрачный вариант — поверхность #1e1e1e с той же границей и без тени. Карточка задачи (TaskCard) — непрозрачная поверхность с радиусом 24px; при наведении граница подмешивает 28% акцента, выполненная привычка — 28% зелёного, просроченная — 28% красного плюс 5% красного в фоне. Перетаскиваемая карточка получает прозрачность 0.45 и лёгкое сжатие 0.98. Вложенные элементы считают радиус по правилу: внутренний радиус = внешний минус padding (миксин `nest-shell`), поэтому вложенные блоки не «спорят» углами. Модальное окно — панель #1e1e1e с радиусом 24px и тенью `--shadow-lg`, шапка с тонкой нижней границей; на мобильном форма-шит выезжает снизу с радиусом 24px только сверху.

### Navigation

На десктопе навигация — вертикальный стеклянный остров-пилюля слева, радиус 999px, кнопки 36px, активный пункт получает 12% акцента в фоне и цвет акцента. На мобильном это нижняя панель на всю ширину с радиусом 24px сверху, кнопки 44px, активный пункт окрашивается акцентом и получает точку 4px под иконкой; панель уезжает вниз при прокрутке и возвращается по тапу. Шапка — стеклянная панель с радиусом 24px на десктопе; на мобильном она фиксируется сверху без радиуса, с границей снизу. Все переходы — 300ms со стандартной кривой; активные состояния не полагаются только на цвет: положение и подчёркивание тоже меняются.

### Inputs & Forms

Поля ввода — прямоугольники с радиусом 16px, поверхностью #1e1e1e, тонкой границей и высотой 40px; крупные поля — 56px и кегль 18px. При наведении граница подмешивает 45% акцента, в фокусе поле светлеет до #252525, граница становится акцентной, появляется мягкое кольцо 2px с 40% акцента. Ошибка показывается красной границей, а в фокусе — красным кольцом; подсказка и ошибка сидят под полем, ошибка дополнительно объявляется скринридеру. Подпись поля — 16px весом 500; если подпись визуально не нужна, она скрывается только визуально, оставаясь доступной. Расстояние между полями — 16px, внутри группы «поле + подсказка» — 8–12px.

### Domain-Specific Components

- **Карточка задачи:** компактный режим уменьшает отступ до 16px, минимальную высоту до 56px и опускает кегль заголовка до 12px; описание обрезается до одной строки, разворачивается по кнопке-подсказке.
- **Таймер фокуса:** пилюля в шапке с 12% акцента в фоне, цифры Space Grotesk; раскрытая панель показывает крупный таймер и 25 «рёбер» прогресса, заполненные рёбра окрашены основным текстом.
- **Остров доски:** нижний док на мобильном, круглые кнопки 48px с вложенным радиусом, ширина ограничена шириной экрана, учитывает safe-area.
- **Бейджи-награды:** бронза, серебро, золото и платина — только цвет текста и иконки на нейтральной подложке.
- **Индикаторы загрузки:** `AppSpinner` (кружок или куб) — внутри кнопок и виджетов; `DotSphereLoader` — только при загрузке страниц. Два разных индикатора на одном экране не ставятся.

## 5. Layout Principles

### Grid & Structure

Максимальной ширины контента нет: основная область занимает всю доступную ширину, а ограничения задаются отступами и островами. Основной каркас — шапка сверху, вертикальная навигация слева на десктопе, контент справа; на мобильном шапка фиксируется сверху, навигация превращается в нижнюю панель. Сетка отступов кратна 4px: 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64 — токенов 52 и 60 нет. Контрольные высоты: 36, 40, 56px; тач-цель 44px. Размеры острова: элемент 48px, зазор 8px, внутренние отступы 8px по вертикали и 12px по горизонтали.

### Whitespace Strategy

Работает закон близости: внутри группы элементы стоят теснее в три и более раза, чем между группами. Внутри группы — 4–8px, между соседними группами — 16–24px, между секциями — 24–32px. Горизонтальные отступы страницы — `clamp(12px, 3vw, 24px)` на мобильном и 16–24px на десктопе; верхний отступ контента учитывает высоту шапки и safe-area. Панели держат внутренний отступ 16px, модальное тело — 24px, футер модального окна — 16–20px.

### Alignment & Visual Balance

Заголовки и основной текст выровнены по левому краю; герой-блоки публичных страниц могут центрироваться. Шапка держит три зоны: бренд слева, название раздела по центру, быстрые действия справа. Иерархия читается сверху вниз: крупный заголовок, затем вторичный текст 20px и ниже, служебные метки — 12px. Кнопки в футере модального окна расходятся по краям, чтобы основное действие было заметнее.

### Responsive Behavior & Touch

Точки перелома: мобильный — до 767px, десктоп — от 768px, планшет — 768–1100px, узкий экран — до 420px. Подход мобильный-первый: базовые стили рассчитаны на телефон, десктопные правила добавляются через `min-width: 768px`. На мобильном все интерактивные элементы получают минимум 44px, поля — 16px кегль, модалки становятся нижними шитами, а контент получает нижний отступ под панель навигации. Учитываются safe-area сверху и снизу. При `prefers-reduced-motion` анимации отключаются, но смысл состояний сохраняется.

## 6. Design System Notes for Stitch Generation

### Language to Use

Описывай интерфейс как «спокойный графитовый рабочий стол со стеклянными панелями»: тёмный фон, несколько близких по яркости поверхностей, тонкие светлые границы, один акцент, плотная типографика. Избегай слов «яркий», «неоновый», «градиентный», «объёмные тени» — это не про Core of Life. Радиусы крупные и мягкие у карточек и модалок, круглые у кнопок и пилюль. Числа и таймеры — табличные, моноширинные на вид.

### Color References

Фон — графитовая ночь #121212; карточки — тёмный сланец #1e1e1e; приподнятые элементы — #252525; основной текст — тёплый графит #d6d6d6; вторичный — #adadad; подсказки — #9a9a9a. Акцент по умолчанию — светлый графит #d6d6d6 с тёмными чернилами #121212; альтернативы — синий #2563EB, зелёный #16A34A, оранжевый #EA580C, фиолетовый #7C3AED, красный #DC2626, бирюзовый #0D9488. Статусы: успех #4caf7f, предупреждение #f59e0b, ошибка #ff4d4d. В светлой теме фон #f5f5f5, карточки #ffffff, текст #2b2b2b, вторичный #4a4a4a, подсказки #5c5c5c, успех #00703c, предупреждение #8a5a00, ошибка #cc0000.

### Component Prompts

1. «Собери экран списка задач в тёмной графитовой теме. Сверху — стеклянная шапка с мягким размытием фона и тонкой светлой границей, слева вертикальный навигационный остров в форме пилюли с шестью иконками. В центре — сетка карточек задач: тёмные непрозрачные панели со скруглением 24 пикселя и внутренним отступом 20 пикселей, у каждой заголовок 14 пикселей полужирным, серое описание и небольшой бейдж типа задачи. Просроченная карточка получает красную границу и еле заметный красноватый фон, выполненная привычка — зелёную границу. Кнопка создания задачи — круглая, залита светлым графитом #d6d6d6 с тёмным текстом.»

2. «Сделай модальное окно настроек: панель цвета #1e1e1e со скруглением 24 пикселя, шапка с заголовком и крестиком-иконкой, тело с полями ввода. Поля — скругление 16 пикселей, высота 40 пикселей, поверхность #1e1e1e и тонкая граница; при фокусе поле светлеет до #252525, граница становится акцентной, вокруг появляется мягкое кольцо. Подпись поля 16 пикселей, подсказка 12 пикселей серым #9a9a9a. Внизу — две круглые кнопки: главная залита акцентом, вторичная прозрачная с тонкой границей. Всё в тёмной теме, без ярких теней.»

3. «Собери мобильный экран фокуса: нижняя панель навигации во всю ширину со скруглением только сверху, активный пункт подсвечен акцентом и маленькой точкой под иконкой. Над панелью — крупный таймер моноширинного вида шрифтом Space Grotesk, под ним полоса из 25 тонких вертикальных рёбер прогресса. Запуск и сброс — две круглые кнопки высотой 44 пикселя. Фон тёмный #121212, панели стеклянные с размытием, границы тонкие светлые, отступы кратны 4 пикселям, учти безопасные зоны телефона.»
