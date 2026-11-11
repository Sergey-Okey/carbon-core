---
id: 0046
title: тосты: проброс title и state в стор, тело напоминания в локальном тосте
zone: pixel
paths:
  - stores/notifications.store.ts
  - composables/useNotification.ts
  - components/base/header/NotificationCenter.vue
  - tests/notifications.client.contract.test.mjs
forbids:
  - `components/base/ToastContainer.vue` — вид пилюли готов по тикету 0043, разметку не менять
  - `components/ai/**`, `public/sw.js`, `server/**` — панель агента (0042/0045) и пейлоад пуша (0044)
  - `assets/styles/**` — новых токенов не вводить
  - десктопное расположение тостов, `aria-live`, `role="status"`, клик-закрытие, `notif.action`, `--consent-clearance` не ломать
acceptance:
  - node --experimental-strip-types --test tests/notifications.client.contract.test.mjs
  - npm test
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope -- --ticket .tasks/0046-тосты-проброс-title-и-state-в-стор-тело-напоминания-в-локаль.md
---

## Цель

Заголовок и состояние плашки живут в сторе, а не доклеиваются постфактум:
`enqueueToast` и `toast` прокидывают `title` и `state`, а тост из `push(..., { toast: true })`
показывает заголовок и тело уведомления, а не одну строку `title || message`.

## Вход

Находка Пикселя из тикета 0043 (раздел «Наблюдения»):

- `stores/notifications.store.ts:161-171` — `enqueueToast` пересобирает тост белым
  списком (id/type/message/duration/createdAt/action) и теряет `title`/`state`;
- `stores/notifications.store.ts:232-240` — тост из `push` берёт `message: title || message`,
  поэтому локально сработавшее напоминание из `fireDueReminders` выходит на экран
  одной строкой «Напоминание»/«Пропущенное напоминание» без текста напоминания;
- из-за этого `composables/useNotification.ts` вынужден доклеивать поля постфактум
  (`decorateToast`), а `NotificationCenter.handlePushSignal` мутирует уже доставленный
  тост (`delivered.title`, `delivered.message`).

Типы `ToastNotification.title?/.state?` и `ToastOptions.title?/.state?` уже есть в
`types/notification.types.ts` (тикет 0043), `ToastContainer.vue` их рендерит.

## Ограничения

- Поведение существующих вызовов `toast('...')`, `success/info/warning/error` не меняется.
- Дедупликация `isDuplicate` и `TOAST_LIMIT`, таймеры авто-скрытия не ломаются.
- Локальный режим (`runtimeMode: local`) и облачный должны давать одинаковую плашку.
- Комментарии в коде запрещены (`node scripts/clean-repo.mjs --check`).
- Тяжёлые гейты (`npm run check`, `npm run build`, dev-сервер 3005) не запускать:
  их прогоняет Шеф одним проходом; порт сейчас занят.

## Наблюдения

Раздел заполняет исполнитель. Сюда пишется всё, что заметил вне `paths`:
проблему, риск, чужую зону. Правок вне `paths` не делает — это валит
`npm run agents:scope`.
