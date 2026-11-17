# Аспект 06: типографика, цвет, форма, адаптив

Описательная часть дизайна — [DESIGN_LANGUAGE.md](../design/DESIGN_LANGUAGE.md). Расходится с кодом — прав код, описание чинится в том же коммите.

## Типографика

Шкала из `assets/styles/tokens/_typography.scss`: `--text-*`, `--heading-*`, `--body-*`, `--caption-*`, `--weight-*`, `--leading-*`. Размеров вне шкалы нет.

- Не больше двух начертаний на страницу.
- Межстрочный: текст 1.4–1.6, заголовки 1.1–1.3.
- Ширина строки 45–75 символов. Длинный текст не центрируется.
- Заголовки не ломаются через `word-break: break-all` и `overflow-wrap: anywhere`.

## Цвет

Только токены `_colors.scss`: `--color-bg`, `--color-surface-1…3`, `--color-border`, `--color-text-primary|secondary|muted|inverse`, `--color-accent`, `--color-success|warning|error`, алиасы `--bg`, `--surface`, `--text`, `--dim`, `--accent`, ранги `--bronze|silver|gold|platinum`.

Новые hex запрещены: ловит `stylelint.config.mjs`. Контраст — [07-accessibility.md](07-accessibility.md): 4.5:1 для текста, 3:1 для крупного текста и элементов UI.

## Радиусы

`--radius-sm` 8, `--radius-md` 16, `--radius-lg` 24, `--radius-full` 999. Однотипные элементы — один радиус.

Вложенная оболочка: `@include nest-shell($radius, $pad)` выставляет `--nest-radius`, `--nest-pad`, `--radius-nested` и сам padding. Внутренние чипы — `nest-item`. Формула: `inner = max(0, outer − pad)`. Хардкод внутреннего радиуса только при точном равенстве разницы.

`border-radius: 999px` запрещён: есть `var(--radius-full)`.

## Состояния

У каждого интерактивного элемента: `default`, `hover`, `focus`, `active`, `disabled`, при необходимости `loading` и `error`. Состояние не передаётся одним лишь цветом.

Фокус виден и контрастен. `outline: none` без равноценной замены — дефект.

## Движение

Только `--duration-fast|normal|slow|emphasized`, `--ease-standard|emphasized`, `--transition-standard|emphasized`. `transition: all` и `will-change: all` запрещены: перечисляй свойства.

## Переполнение

- Одна строка — `@include text-ellipsis`.
- Несколько — `@include text-clamp(n)`.
- Сжимаемый `flex`/`grid`-ребёнок — всегда `min-width: 0`.

## Карточки

`GlassCard` задаёт паддинг. Второй паддинг внутри запрещён: ставь `no-padding` и используй `--node-pad`. Паддинг карточки одинаков со всех сторон; снимать ради «выравнивания» нельзя. Иконка и заголовок — на одной контентной кромке. Абсолютные `top`/`right` вразрез с токеном паддинга запрещены. Высокая карточка: `flex: 1` плюс `margin-top: auto` у нижнего блока.

## Адаптив

Сначала мобильная версия, потом расширение. Миксины `desktop`, `tablet`, `mobile`, `narrow` из `assets/styles/mixins.scss`.

Проверка обязательна на трёх ширинах: desktop ≥ 1100, tablet 768–1100, mobile ≤ 767. Область нажатия на мобильном — `--touch-target` (44×44), минимум по WCAG — 24×24.

Выравнивание: один принцип на страницу, обычно по левому краю.

## Иерархия поверхности

Крупнее и важнее блок — больше воздуха вокруг ([05-spacing.md](05-spacing.md)). Главный заголовок страницы отстоит дальше, чем заголовок раздела, тот — дальше, чем заголовок карточки.

## Закон и запреты

Разрешено: токены, миксины, существующие компоненты. Запрещено: UI-библиотеки ([01-stack.md](01-stack.md)), хардкод px в `padding`/`gap`/`margin`/`radius`, новые токены без запроса владельца, вторая chart-библиотека, `transition: all`.
