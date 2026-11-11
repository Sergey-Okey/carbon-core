---
id: 0045
title: motion панели агента: появление и живой отклик
zone: pixel
paths:
  - components/ai/TimiPanel.vue
  - components/ai/TimiHub.vue
  - tests/timi.contract.test.mjs
forbids:
  - геометрию `is-compact`, `is-keyboard-open`, `inset-block-end`, `block-size` не менять (тикет 0042 и замеры клавиатуры)
  - `composables/useTimi.ts`, `server/**` — логика диалога не меняется
  - `components/base/ToastContainer.vue` — тосты правит тикет 0043
  - новые UI-библиотеки и новые токены
acceptance:
  - node --experimental-strip-types --test tests/timi.contract.test.mjs
  - npm run check
  - npm run lint
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope -- --ticket .tasks/0045-motion-панели-агента-появление-и-живой-отклик.md
---

## Цель

Панель агента и её ответы появляются с плавным motion: пилюля въезжает и
раскрывается без рывков, новые сообщения ленты подхватываются тем же движением,
на десктопе и мобилке поведение одинаково предсказуемо.

## Вход

Прямая просьба владельца: «Сделай анимации моушен панели агента и при появлении
также». Панель уже живёт на `transition: inset-block-end, block-size`
(`TimiPanel.vue:354`) и на `@vueuse/motion` в других местах проекта; лента —
`TimiHub.vue`, сообщения — `TimiMessage.vue` (вне paths, трогать нельзя).

## Ограничения

- Движение только на токенах `--duration-*`, `--ease-*`, `--transition-*`;
  `transition: all` и `will-change: all` запрещены (stylelint).
- `prefers-reduced-motion` обязан глушить анимацию.
- Не ломать: свайп-жесты панели, `aria-live` статус-строки, появление плашки
  отчёта (тикет 0042), клавиатурную геометрию (`is-keyboard-open`).
- Анимация не должна дёргать ленту при каждом HMR-обновлении и при переключении
  чатов.

## Наблюдения

Раздел заполняет исполнитель. Сюда пишется всё, что заметил вне `paths`:
проблему, риск, чужую зону. Правок вне `paths` не делает - это валит
`npm run agents:scope`.

- Rise+fade сообщений честно лег на контейнер (`TransitionGroup` в
  `TimiHub.vue`), `TimiMessage.vue` не тронут — фолбэк владельцу не требуется.
- Enter-шторма нет ни при переключении чатов (watch на `activeChatId` глушит
  имя перехода до перерисовки), ни при HMR/монтировании хабa: `TransitionGroup`
  без `appear` не анимирует первичный рендер, а состояние `useTimi` живёт в
  модуле — при хот-Reload лента приходит уже отрисованной.
- `tests/timi.hub.contract.test.mjs` (зона Ищейки) содержит regex-проверки по
  `TimiHub.vue`: после правок прогнан как есть, 25/25 зелёные, конфликтов нет.
- В рабочем дереве лежат чужие незакоммиченные изменения (пуш-уведомления
  0043/0044: `ToastContainer.vue`, `NotificationCenter.vue`, `useNotification.ts`,
  `sw.js`, `server/utils/*`, тесты нотификаций; плашка 0042 в `TimiPanel.vue`
  и его asserts в `timi.contract.test.mjs`). `agents:scope` по этому тикету
  перечисляет их как выход за paths — это не мои правки, не трогал.
- Живой WAAPI-чек не снят: порт 3005 из сессии не отвечает (curl exit 7),
  поднимать dev-сервер запрещено. Появление панели и rise пузыря проверены
  только по исходным правилам и контрактам; финальная живая съёмка за владельцем.
