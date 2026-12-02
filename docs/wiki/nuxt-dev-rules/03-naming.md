# Аспект 03: именование

Имя описывает назначение, а не вид. Не `BlueButton`, а `PrimaryButton`. Не `data`, а `taskList`. Читающий по имени понимает, что это делает.

## Компоненты

- PascalCase, два и более слов: `LoginForm`, `BaseButton`, `TaskCard`. Однословные имена запрещены — они не описывают назначение.
- Базовые элементы интерфейса получают префикс `Base`: `BaseButton`, `BaseInput`.
- Специализированные называют по назначению (`TaskCard`, `LoginForm`), правило двух слов действует и на них.

## Композаблы и утилиты

- Композаблы: camelCase с приставкой `use` — `useAuth`, `useForm`. Имя файла повторяет функцию: `useAuth.ts` → `useAuth()`.
- Утилиты: глагол в camelCase — `formatDuration`, `clampText`. Имена-заглушки `helpers`, `common`, `utils` запрещены: они ничего не сообщают.

## Страницы

Нижний регистр, слова через дефис: `about-us.vue`, `focus-session.vue`. Имя файла — адрес.

## Типы и интерфейсы

PascalCase, без префикса `I`: `UserProfile`, `BoardMember`. Имя — существительное, описывающее сущность.

## Пропсы и события

- Пропс: camelCase в объявлении, kebab-case в шаблоне — `maxLength` → `:max-length`.
- Событие: kebab-case и глагол — `submit`, `remove`. Имя события отвечает на вопрос «что случилось», а не «что нажали». Исключение — соглашение `v-model`: `update:modelValue` пишется в camelCase, это фиксированный контракт, а не нарушение правила.

## Константы

`UPPER_SNAKE_CASE`: `MAX_RETRY_COUNT`, `PAGE_SIZE`. Живут рядом с местом применения, общие — в `utils/`.

## Сторы

Файл — по домену, функция — `use` + домен: `tasks.store.ts` → `useTasksStore`.

## Запрещено

Транслит, сокращения (`Btn`, `Mgr`, `Tmp`), имена-заглушки (`data`, `item`, `obj`, `temp`, `value2`), нумерация версий в имени (`CardNew`, `Form2`).
