---
id: 0057
title: "Тими рисует план на доске: createBoardPlan с деревом этапов, задач и связей"
zone: pixel
paths:
  - server/utils/aiProtocol.ts
  - server/utils/aiPrompt.ts
  - composables/useTimi.ts
  - tests/timi.contract.test.mjs
  - .tasks/0057-тими-рисует-план-на-доске-createboardplan-с-деревом-этапов-задач-и-связей.md
forbids:
  - удаление и переименование досок без прямой просьбы
  - чужие доски и общие доски — не трогаем
  - формат ответа модели и лимиты — не ломаем
acceptance:
  - node --experimental-strip-types --test tests/timi.contract.test.mjs tests/ai.protocol.test.mjs tests/autolayout.flow.contract.test.mjs
  - npm run typecheck
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope
---

## Цель

Тими по просьбе «составь план» сам рисует на доске дерево: создаёт новую доску
(или использует активную), этапы, связи родитель→этап, привязывает задачи и
сразу раскладывает всё автолейаутом.

## Вход

Владелец: «Не сделано самое большое: раскладка доски, соединение этапов и
древовидный план, чтобы Тими сам рисовал план на доске и вёл к цели. Делай».

Факты до правки:

- createBoard/createBranch/createMilestone/createTask создавали узлы по
  отдельности, но не соединяли их в дерево и не раскладывали;
- план из промпта собирался десятками действий и мог расползтись по ветками.

## Ограничения

- Максимум 12 этапов и 6 задач на этап в одном плане.
- Новая доска — только когда в payload есть name (или через createBoard).
- Данные задач и этапов не выдумываются: только из payload плана.

## Наблюдения

- Новое действие `createBoardPlan` с нормализацией stages/parent.
- Клиент создаёт board/branch, этапы через `addMilestoneWithoutEdge`,
  соединяет `connectNodes`, привязывает задачи и раскладывает `applyNetworkLayout`,
  затем сохраняет позиции и порты через `replaceEdges`.
- Первый этап помечается `active`, чтобы был следующий шаг к цели.
