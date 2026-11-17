# Аспект 03: именование

## Компоненты

PascalCase, два слова и больше: `GlassCard`, `PageLoadingOverlay`, `ThemeToggleButton`. Односложное имя (`Button`, `Card`, `Modal`) не описывает назначение и запрещено.

Базовые контролы лежат в `components/ui/primitives/` и получают префикс `App`: `AppButton`, `AppInput`, `AppCheckbox`, `AppSwitch`, `AppBadge`, `AppSpinner`. Специализированные контролы называют по назначению (`ThemeToggleButton`), но правило двух слов действует и на них.

**Префикс `Base`, о котором просят внешние конвенции, в проекте не применяется.** Канон — `App*`, он уже в дереве и на нём держится автоподключение Nuxt. Переименование в `Base*` — отдельная задача владельца, не побочный эффект правки.

Имя описывает назначение, а не вид: `PrimaryButton`, а не `BlueButton`; `SubmitBar`, а не `BottomYellow`.

## Composables и утилиты

- `use` + camelCase: `useAuth`, `useCart`, `useBoardPresence`. Имя файла повторяет функцию: `composables/useAuth.ts` → `useAuth()`.
- Один файл — одна ответственность. `useApp` с двадцатью экспортами — не composable.
- Утилиты: глагол в camelCase, `formatDuration`, `clampText`. Имена `helpers`, `common`, `utils` запрещены: они ничего не сообщают.

## Страницы

Нижний регистр, слова через дефис: `about-us.vue`, `focus-session.vue`. Имя файла — адрес.

## Типы

PascalCase, без префикса `I`: `UserProfile`, `BoardMember`, `PaymentRecord`. Общие типы — в `types/`, если используются в двух и более файлах ([02-structure.md](02-structure.md)).

## Пропсы и события

Пропс — camelCase в объявлении, kebab в шаблоне: `maxLength` → `:max-length`. Событие — kebab и глагол: `update:modelValue`, `submit`, `remove`. Имя события отвечает на вопрос «что случилось», а не «что нажали».

## Константы

`UPPER_SNAKE_CASE`: `MAX_BOARD_MEMBERS`, `RATE_LIMIT_REALTIME_PER_MIN`, `PAGE_SIZE`. Живут рядом с местом применения, общие — в `utils/` или `types/`.

## Сторы и CSS

- Стор: файл `<домен>.store.ts`, функция `use<Домен>Store` — `stores/tasks.store.ts` → `useTasksStore`. Один стор — одна предметная область.
- CSS custom properties — из токенов: `--space-*`, `--radius-*`, `--color-*`. Локальные переменные компонента (`--node-pad`, `--nest-radius`) осмысленны и описаны в [06-visual.md](06-visual.md).

## Запрещено

Транслит, сокращения (`Btn`, `Mgr`, `Tmp`), имена-заглушки (`data`, `item`, `obj`, `temp`, `value2`), нумерация версий в имени файла (`CardNew`, `Form2`).
