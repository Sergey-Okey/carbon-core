---
id: 0023
title: ядро уведомлений: серверная лента, расписание, web push и доставка
zone: krot
paths:
  - server/utils/ensureSchema.ts
  - server/utils/notificationsStorage.ts
  - server/utils/notificationPolicy.ts
  - server/utils/pushSender.ts
  - server/api/notifications/**
  - server/api/push/**
  - server/api/friends/**
  - server/api/boards/**
  - server/plugins/**
  - public/sw.js
  - plugins/push.client.ts
  - types/notification.types.ts
  - stores/notifications.store.ts
  - composables/useNotification.ts
  - components/base/ToastContainer.vue
  - components/base/header/NotificationCenter.vue
  - components/settings/SettingsPanel.vue
  - tests/notifications.*.test.mjs
  - package.json
  - package-lock.json
  - .env.example
  - nuxt.config.ts
forbids:
  - server/utils/clientIp.ts и любой разбор IP из заголовков
  - интервалы realtime в composables/useSharedBoardSync.ts (250/750/32 мс) и RATE_LIMIT_REALTIME_PER_MIN
  - deploy/nginx/** без явной задачи Цербера
  - новые UI-библиотеки и хардкод px в вёрстке
  - VAPID-приватный ключ где-либо кроме .env
  - содержимое задач и привычек в payload пуша
acceptance:
  - npm run typecheck
  - node --experimental-strip-types --test tests/notifications.contract.test.mjs
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope
---

## Цель

Одна серверная точка входа для любых уведомлений: событие попадает в `emitNotification`,
оттуда в ленту пользователя и, если политика разрешает, в пуш. Лента живёт в Postgres и
одинакова на всех устройствах, панель колокольчика остаётся тем же интерфейсом и только
меняет источник данных.

## Вход

Уже есть: `stores/notifications.store.ts` (тосты и входящие, дедуп 5 с, лимиты 4/50,
персист в localStorage), `composables/useNotification.ts`,
`components/base/header/NotificationCenter.vue`, `components/base/ToastContainer.vue`,
звук и вибрация в `composables/useFeedback.ts`, рубильник `settings.notificationsEnabled`.

Нет вообще: service worker, Web Push, серверная таблица уведомлений, планировщик,
поля напоминания у задач и привычек.

Решения владельца: события первой версии — расписание привычек и фокуса, социальные
(друзья и общие доски), подсказки по аналитике; лента на сервере; пуш через web-push;
агент молчит, пока не случился реальный факт, фоновых прогонов модели нет.

Решения Шефа: зависимость `web-push@4.0.0` (ESM-only, свежий мажор после трёх лет в 3.x),
service worker пишем руками, `@vite-pwa/nuxt` не берём.

## Факты verifier (проверено 2026-11-09)

- API: `generateVAPIDKeys()`, `setVapidDetails(subject, publicKey, privateKey)`,
  `sendNotification(subscription, payload, options)`. `subject` не должен быть
  `https://localhost` — Safari отвечает BadJwtToken, для разработки берётся mailto.
- Библиотека не чистит протухшие подписки: при `statusCode` 404 или 410 удаление
  строки обязан делает приложение.
- Браузеры принимают только зашифрованный payload (RFC 8291, `aes128gcm`), пустой payload
  разрешён, гарантированный потолок 4096 байт (RFC 8030).
- iOS и iPadOS: пуш только у приложения, добавленного на домашний экран, `display:
  standalone` в `public/site.webmanifest` уже есть.
- `/api/boards/:id/live` это настоящий SSE с именованными кадрами и heartbeat 15 с,
  свой лимит 30 запросов в минуту на сессию.

## Архитектура

1. `server/utils/notificationsStorage.ts` — таблицы и доступ:
   - `cof_notifications`: id, user_id, kind, title, body, action_kind, action_id,
     dedupe_key, priority, read_at, push_sent_at, created_at. Индекс по user_id и
     created_at DESC, уникальный partial индекс по user_id и dedupe_key.
   - `cof_push_subscriptions`: id, user_id, endpoint уникально, p256dh, auth,
     created_at, last_error_at.
   - `cof_notification_rules`: id, user_id, kind, at_time, weekday_mask, last_fired_at,
     dedupe_key, enabled. Нужна потому, что приложение local-first: без копии расписания
     на сервере пуш при закрытой вкладке физически невозможен.
2. `server/utils/notificationPolicy.ts` — четыре правила: дедуп по ключу на сутки,
   бюджет в час и в сутки по приоритету, тихие часы 23:00-07:00 локального времени
   пользователя с утреним дайджестом, склейка повторяющихся kind. Пороги из env.
   Критический приоритет идёт мимо тихих часов и бюджета.
3. `server/utils/pushSender.ts` — только сигнал: заголовок «COF Board» и счётчик,
   текст события в пуш не кладётся, клиент по клику тянет ленту с сервера.
4. `emitNotification(event)` — единственная дверь. Ничего не пишет в ленту в обход неё.
5. Планировщик в `server/plugins/`: один проход в минуту, снимает созревшие правила,
   помечает снятым на сутки. Один процесс по systemd, гонок нет.
6. API: `GET /api/notifications`, `POST /api/notifications/read`, `DELETE`,
   `PUT /api/notifications/rules`, `POST /api/push/subscribe` и `/unsubscribe`.
   Мутации под существующим origin-guard, каждая под своим scope в `enforceRateLimit`,
   старт ручки — `requireCloudRuntime()`.
7. Клиент: `useNotification` остаётся фасадом, `inbox` получает ленту с сервера и держит
   локальный кэш; подписку на пуш запрашиваем только после явного действия в настройках.

## Ограничения

Не трогать частоту опроса доски: она упирается в `RATE_LIMIT_REALTIME_PER_MIN`, любое
изменение согласуется с Цербером. Лимит тела, CSP и origin-guard остаются как есть, новый
хост наружу не добавляем: пуш уходит с сервера, входящих соединений от push-сервисов нет.
В локальном режиме (`runtimeMode` local) облачные ручки отдают 503, пуш недоступен и не
должен падать в ошибке интерфейса.

Вёрстка: мобильный брейкпоинт этого тикета — тосты и панель уведомлений прижаты к краям
экрана, скругление `--radius-agent` только по нижним углам, отступы `--space-3` по бокам
уходят. Судьбу `.sheet-handle` при прижиме к верхней кромке решает Кисть до кода,
вложенные радиусы списка считаются по формуле `inner = outer - pad`.

## Наблюдения

- krot: комментариев в новом коде нет (гейт `tests/hygiene.contract.test.mjs`); причина
  решений — только в тикете и отчёте. `node scripts/clean-repo.mjs --check` падает из-за
  уже лежащего в дереве комментария в `components/ai/TimiPanel.vue` — файл вне зоны Крота.
- krot: `weekday_mask` — бит EXTRACT(DOW), воскресенье = 0, 127 = все дни; `at_time` —
  `HH:MM` локального времени правила (`timezone` из `cof_notification_rules`, NULL = UTC).
  Созревание правила считается в SQL `listDueRules`, планировщику остаётся один проход
  в минуту + `markRuleFired`.
- krot: в перечне API слоя нет письменных setters для `cof_notifications.push_sent_at` и
  `cof_push_subscriptions.last_error_at` (кроме сброса при повторной подписке) — автору
  `pushSender.ts` нужен будет либо свой запрос, либо заказ Кроту на две функции.
- krot: дедуп по уникальному partial-индексу глобален для пары (user, dedupe_key); окно
  «сутки» из правила 2 обеспечивает ключ с датой внутри (например `kind:YYYY-MM-DD`),
  политика (`notificationPolicy.ts`) обязана зашивать период в сам `dedupe_key`.
- krot: живой БД-прогон не делался (`COF_LOCAL_DB=1` не поднимал, dev-порт занят другой
  сессией); проверка — статические контракты, typecheck и разбор синтаксиса DDL.
