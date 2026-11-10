---
id: 0026
title: уведомления: плашка снизу, тосты, сид правил, VAPID
zone: pixel
paths:
  - components/base/AnalyticsConsent.vue
  - components/base/ToastContainer.vue
  - components/base/header/NotificationCenter.vue
  - components/settings/SettingsPanel.vue
  - stores/notifications.store.ts
  - composables/useNotification.ts
  - server/api/notifications/rules.put.ts
  - server/utils/notificationsStorage.ts
  - server/utils/notificationPolicy.ts
  - deploy/.env.production.example
  - tests/notifications.contract.test.mjs
  - tests/notifications.client.contract.test.mjs
  - tests/notifications.scheduler.contract.test.mjs
  - .tasks/0026-уведомления-плашка-снизу-тосты-сид-правил-vapid.md
forbids:
  - assets/styles/mixins.scss: `position` в миксине glass не трогать
  - серверные лимиты, CSP, origin-guard и middleware
  - редизайн настроек (отдельная задача, ещё не согласована)
  - чужие компоненты и UI-библиотеки
acceptance:
  - node --experimental-strip-types --test tests/notifications*.test.mjs
  - npm run typecheck
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope
---

## Цель

Плашка cookie прижата к нижнему краю на всех брейкпоинтах, вверху остаётся только
стек уведомлений и только на мобильном; у включённых уведомлений есть четыре
активных правила, поэтому планировщик выдаёт напоминания, а не молчит.

## Вход

Причина плашки доказана на проде: у `.consent__panel` вычисленный `position:
relative`, прямоугольник 9037-9221 px при высоте документа 9221. Корень - порядок
объявлений: `position: fixed` стоит в AnalyticsConsent.vue:151, а `@include glass`
(mixins.scss:14 задаёт `position: relative`) подключён строкой ниже, в одном правиле
побеждает последнее объявление.

Push не работает: `GET /api/push/vapid` на проде отвечал `503 Push channel is not
configured`, переменных `NUXT_PUSH_VAPID_*` не было ни в `.env`, ни в
`deploy/.env.production.example`. `public/sw.js` при этом отдаётся как
`text/javascript`, то есть nginx не при чём. Ключи сгенерированы и установлены в
прод `/var/www/cof-board/.env`, сервис перезапущен: `/api/push/vapid` вернул
публичный ключ, `/api/health` — 200. Деплой-скрипт `.env` только читает, при
выкатке ключи не теряются. В коде от этой задачи зависит только документация
переменных.

Автоматических напоминаний неоткуда взяться: планировщик
(server/plugins/40-notification-scheduler.ts:57) читает `listDueRules()`, а
`PUT /api/notifications/rules` не вызывает ни один клиентский код. Таблица правил
пуста у всех. Серверные эмиты только социальные: приглашение доски, запрос и
принятие дружбы.

Правила из owner: план дня 09:00 ежедневно, проверка привычек 20:00 ежедневно,
фокус-сессия 14:00 по будням, обзор недели 18:00 в воскресенье. `upsertNotificationRules`
идемпотентна по `(user_id, kind, at_time)` и чужие правила не удаляет, поэтому
повторный сид безопасен.

## Ограничения

- `@include glass` не править: `position: relative` нужен всем стеклянным
  поверхностям внутри себя. Правка только в потребителе - порядок объявлений.
- Тихие часы, дедуп и бюджет push не ослаблять: сид правил обязан работать с
  ними, а не в обход.
- Локальный и демо-режимы не должны дёргать `/api/notifications/rules`: там
  серверная лента недоступна намеренно.
- Повторный сид не плодит правила и не перезаписывает пользовательское время.
- a11y плашки и тостов (роли, `aria-live`) не трогать.
- Только токены и миксины проекта, без новых значений и хардкода px.

## Наблюдения

Раздел заполняет исполнитель. Сюда пишется всё, что заметил вне `paths`:
проблему, риск, чужую зону. Правок вне `paths` не делает - это валит
`npm run agents:scope`.

- Порт 3005 был занят уже запущенным dev-сервером этого проекта (`/api/health`
  отвечал runtime `local`). Чужой процесс не убивал, `npm run build` рядом не
  гонял; живые замеры сняты с этого же сервера через HMR (`.build-temp/
  probe-0026.mjs`, `probe-0026-noconsent.mjs`).
- `workStart`/`workEnd` в `stores/settings.store.ts` не существуют: поля живут
  только в типе `WorkspaceSnapshot` (`server/utils/aiPrompt.ts:144`), клиент их
  никогда не заполнял. Сид использует дефолты тикета (09:00/20:00/14:00/18:00).
  Если рабочая расписка появится в сторе настроек - сид стоит перенасадить на неё.
- В `tests/notifications.client.contract.test.mjs` были три доbaseline-овые
  ошибки `no-regex-spaces` (строки 112/116/146 в HEAD). Не чинил: чужие
  допущения, гейты их не валяют. Новая ошибка от этой задачи исправлена.
- `ToastContainer.vue`: тост закрывается по `@click` без клавиатурной
  альтернативы (варнинги `click-events-have-key-events` /
  `no-static-element-interactions` шли с HEAD) - a11y-сюжет для отдельного
  тикета, здесь не трогал, чтобы не менять роли и обработчики сверх брифа.
- Прод-канала push после установки ключей отвечает; документация
  `NUXT_PUSH_VAPID_*` добавлена в `deploy/.env.production.example` (внутри
  `paths` этого тикета). `.env` владельческий - не тронут.
- Находка Цербера №1 закрыта этим же тикетом: `notificationsEnabled` живёт
  только в локальном сторе (`stores/settings.store.ts:27`, дефолт `true`), а
  планировщик фильтрует по колонке `cof_notification_rules.enabled`. Без
  глушения выключенные уведомления продолжали копить строки ленты. Добавлен
  `muteReminderRules()` - тот же PUT с `enabled: false` по всем четырём `kind`,
  вызывается только на успешном выключении (`SettingsPanel.vue:580,606`), после
  успеха сбрасывает `rulesSeededFor`, поэтому повторное включение расглушает.
- Долг на будущее: `upsertNotificationRules` идемпотентен по
  `(user_id, kind, at_time)`, а сид шлёт фиксированные времена. Сегодня правил
  больше никто не пишет, но с появлением редактора времени повторный сид
  добавит вторую строку того же `kind` и даст двойные напоминания.
- При 401/429 сид повторяется на каждый монтих хедера
  (`NotificationCenter.vue:438`). Петли нет: лимит ручки 12/мин
  (`server/api/notifications/rules.put.ts:30`).
- `--consent-clearance` одна на `documentElement`, а экземпляров баннера два
  (`pages/onboarding.vue:2065` и `layouts/default.vue:11`). На SPA-переходе
  новый монтируется раньше размонтирования старого, поэтому снятие значения
  защищено сверкой с последним опубликованным этим экземпляром. Хрупкое место:
  если оба опубликуют одинаковое значение, уходящий его сотрёт - сейчас
  невозможно, потому что в значение app-баннера входит высота острова.
- Не проверено живьём: облачный `PUT /api/notifications/rules` с реальной
  сессией. Локально нет поднятого Postgres и авторизованной сессии, путь правил
  подтверждён контрактами и демо-пробой (ноль запросов в демо). Факт доставки
  напоминания виден только после выката.
- Редизайн настроек в этот тикет не входил и не согласован: экран настроек
  тронут только в `toggleNotifications`.
