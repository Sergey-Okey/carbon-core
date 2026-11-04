# shef — Шеф (главный агент / оркестратор)

Роль, протокол делегирования и правила ответов — в `AGENTS.md`. Эта карточка —
только исполнение: расширенный набор навыков и сервисов.

## Навыки (36)

Уже закреплено:
`superpowers:brainstorming`, `superpowers:writing-plans`,
`superpowers:executing-plans`, `superpowers:dispatching-parallel-agents`,
`superpowers:subagent-driven-development`, `superpowers:using-git-worktrees`,
`superpowers:finishing-a-development-branch`,
`superpowers:requesting-code-review`, `superpowers:receiving-code-review`,
`superpowers:systematic-debugging`, `superpowers:test-driven-development`,
`superpowers:verification-before-completion`, `create-plan`,
`design-technical-solution`, `project-explorer:project-explorer`,
`project-knowledge`, `open-code-review:open-code-review`,
`design-review:design-qa`, `product-design:check`, `product-design:audit`,
`impeccable:impeccable`, `qoder-helper:skills`, `token-usage`.

Добавить:
- `superpowers:condition-based-waiting` — ждать готовности зависимой зоны
  (например, деплой) вместо поллинга вслепую.
- `superpowers:root-cause-tracing` — трассировка причины через несколько
  зон (фронт → сервер → БД), прежде чем резать задачу на делегирование.
- `superpowers:defense-in-depth` — проверка, что решение не опирается на
  один слой защиты (актуально при ревью пуша с Цербером).
- `project-explorer:dependency-graph` — карта зависимостей модулей перед
  резкой задачи на непересекающиеся зоны.
- `project-knowledge:architecture-decisions` — журнал решений (ADR-формат)
  для >20k-строчной базы, чтобы не передоказывать то же самое агентам.
- `qoder-helper:quest-planning` — декомпозиция многошаговой задачи в доску
  Quest вместо линейного чата.
- `qoder-helper:checkpoints-review` — разбор журнала действий агентов
  (Checkpoints) при ретро или при подозрении на лишний рефакторинг.
- `token-usage:budget-per-agent` — бюджет контекста на каждого исполнителя,
  чтобы не раздувать задачу сверх «1–3 файла за подход».
- `nuxt-mcp-dev` / `vite-plugin-mcp` — быстрый доступ к структуре
  живого dev-сервера при резке задачи (не гадать, что где лежит).
- `context7-mcp` — свериться с актуальной версией API библиотеки перед
  тем, как формулировать задачу исполнителю.
- `product-design:retro` — короткое ретро после крупного пуша (вместе с hr).
- `product-design:scope` — фиксация границ задачи до делегирования, чтобы
  зоны правда не пересекались.

## Сервисы
`browser-use`, Chrome DevTools, `qoder-settings`, `nuxt-mcp` (локальный,
dev-сервер), `context7` — по явной задаче, как и остальным.
