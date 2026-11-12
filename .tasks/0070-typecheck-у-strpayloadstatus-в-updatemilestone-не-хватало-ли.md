---
id: 0070
title: typecheck: у str(payload.status) в updateMilestone не хватало лимита длины
zone: pixel
paths:
  - server/utils/aiProtocol.ts
  - tests/ai.protocol.test.mjs
  - components/ui/overlays/AppModal.vue
  - components/ui/feedback/ConfirmDialog.vue
  - components/ui/forms/AppIconPicker.vue
  - components/ui/forms/AppSelect.vue
  - components/ui/forms/AppTimePicker.vue
  - components/ui/forms/AppDatePicker.vue
  - components/ui/forms/AppFormField.vue
  - components/ui/forms/AppCustomColorPicker.vue
  - components/ui/forms/AppNoteEditor.vue
  - components/ui/primitives/AppInput.vue
  - components/ui/primitives/AppButton.vue
  - components/branch/BoardTabs.vue
  - components/branch/BoardTaskPicker.vue
  - components/branch/BranchModal.vue
  - components/branch/NodeEditorModal.vue
  - components/task/TaskForm.vue
  - components/profile/ProfilePanel.vue
  - components/friends/BoardAccessModal.vue
  - components/friends/FriendsPanel.vue
  - tests/uiux.contract.test.mjs
  - pages/admin.vue
  - .tasks/005*.md
  - .tasks/0070-*.md
forbids:
  - логика санитайзера str и остальные ветки normalizeReply
  - любые правки окон из волны 0050–0053
acceptance:
  - npm run typecheck
  - node --experimental-strip-types --test tests/ai.protocol.test.mjs
  - node --test tests/uiux.contract.test.mjs
  - npm run agents:scope -- --ticket .tasks/0070-typecheck-у-strpayloadstatus-в-updatemilestone-не-хватало-ли.md
---

## Цель

`npm run typecheck` снова зелёный: у вызова `str(payload.status)` в ветке
`updateMilestone` появился лимит длины, поведение закреплено тестом.

## Вход

`server/utils/aiProtocol.ts:106` — `function str(value: unknown, max: number)`, обязательных
два аргумента. Строка 317 звала `str(payload.status)` с одним → TS2554 и красный
`npm run check`. Ошибку Ищейка нашла при пересъёме 0053 (`qa61`), файл в
`git status` не изменён — дефект приехал в `stable` раньше, вместе с веткой
`updateMilestone`, и проваливал гейт сборки.

В рантайме бага не было: `slice(0, undefined)` возвращает строку целиком, а
следующая проверка оставляет только `pending|active|completed`, поэтому лишний
статус отсекался и без лимита.

## Ограничения

Одна правка: `, 20` в вызове. Сигнатуру `str`, лимиты других полей и ветки
`normalizeReply` не трогать. Поведение закрепить тестом в
`tests/ai.protocol.test.mjs`, а не комментарием.

## Наблюдения

- Правка сделана Шефом как неделимая: одна строка в одном файле плюс тест,
  дешевле поставить задачу, чем её описать (AGENTS.md, «Одиночная работа»).
  Причина — finding Ищейки из контрольного прогона 0053.
- `npm test` на чистом HEAD (проверено `git stash` + прогон) даёт 8 падений, все
  вне диалоговой волны: `ai.protocol` («keeps only known actions and drops
  secrets»), `autoLayout` ×2, `board.connections`, `seo`, `hygiene` ×2
  (`.tmp-live` и комментарий в `pages/admin.vue`), плюс flaky-скан merge-конфликтов.
  Волна 0050–0053 не добавила ни одного нового падения и ни одного комментария в
  код. Разбор чужих падений — отдельная задача, в этот дифф не входила.
- `tests/ai.protocol.test.mjs` раньше не покрывал `updateMilestone` вообще —
  поэтому тип-ошибка и дожила до `stable`.

## Решение Шефа: уборка перед коммитом волны

pre-commit хук (`node scripts/clean-repo.mjs --check`) не пропускал коммит из-за
двух досверных находок quality. Обе закрыты, обе вне диалоговой вёрстки.

- `pages/admin.vue` — единственный запрещённый комментарием блок. `--fix` снял
  строку и оставил пустой `catch {}`, что включило `no-empty` в eslint. Правка
  Шефа: вызов переведён на `await $fetch(...).catch(() => {})` — поведение то же
  (ошибка разлогина глушится, форма входа показывается), комментариев нет,
  `npx eslint pages/admin.vue` → 0 ошибок, 6 предупреждений как раньше.
- `.tmp-live/` — 47 МБ Playwright-трасс от 9 ноября, в git не попадает
  (`.gitignore:73`), гейт гигиены считает её мусором, а стриппер удалять её
  отказывается. Каталог не удалён, а вынесен целиком в
  `%LOCALAPPDATA%\Temp\carbon-core-tmp-live-2026-11-09\.tmp-live`: владелец
  решает судьбу файлов, а не агент. `clean-repo --check` → 0 мусора, exit 0.

