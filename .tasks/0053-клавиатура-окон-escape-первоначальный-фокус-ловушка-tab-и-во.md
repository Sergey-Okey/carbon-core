---
id: 0053
title: клавиатура окон: Escape, первоначальный фокус, ловушка Tab и возврат, поповер иконок в границах
zone: pixel
paths:
  - components/ui/overlays/AppModal.vue
  - components/ui/feedback/ConfirmDialog.vue
  - components/ui/forms/AppIconPicker.vue
  - components/branch/BoardTabs.vue
  - tests/uiux.contract.test.mjs
  - components/ui/primitives/AppInput.vue
  - components/ui/primitives/AppButton.vue
  - components/ui/forms/AppFormField.vue
  - components/ui/forms/AppSelect.vue
  - components/ui/forms/AppDatePicker.vue
  - components/ui/forms/AppTimePicker.vue
  - components/ui/forms/AppCustomColorPicker.vue
  - components/ui/forms/AppNoteEditor.vue
  - components/branch/BoardTaskPicker.vue
  - components/task/TaskForm.vue
  - components/branch/BranchModal.vue
  - components/branch/NodeEditorModal.vue
  - components/profile/ProfilePanel.vue
  - components/friends/BoardAccessModal.vue
  - components/friends/FriendsPanel.vue
  - .tasks/0050-*.md
  - .tasks/0051-*.md
  - .tasks/0052-*.md
forbids:
  - сервер, stores и логика валидации и отправки форм
  - новые токены, hex-цвета и литеральные px в padding, radius, gap и высоте
  - сохранение и удаление черновика: подтверждение «есть несохранённый ввод» не заводим
  - состав полей, названия UI-строк и тексты подтверждений
acceptance:
  - node --test tests/uiux.contract.test.mjs
  - npm run typecheck
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope -- --ticket .tasks/0053-клавиатура-окон-escape-первоначальный-фокус-ловушка-tab-и-во.md
---

## Цель

Окно ведёт себя как модалка, которую обещает `aria-modal="true"`: Escape закрывает
его, фокус при открытии уходит в окно, Tab ходит по кольцу внутри, после закрытия
возвращается на вызвавший элемент.

## Вход

Находки Ищейки (`.build-temp/qa60.txt`, прогоны `qa60b/c/d/e.json`): Escape не
закрывает ни одно окно — обработчика нет, а `@keydown.stop` на панели
(`components/ui/overlays/AppModal.vue:20`) глушит клавиатуру вверх; при открытии
`document.activeElement` остаётся на кнопке за окном (ConfirmDialog, «Изменить
доску», «Новая ветка»); ловушки фокуса нет.

Вердикт Кисти: Escape обязателен во всех диалогах (снимать `aria-modal` — платить
доступностью за баг);Escape = тот же путь, что крестик; первый Escape закрывает
открытый подслой (палитра, календарь, список), следующий — окно; начальный фокус —
на панель/заголовок окна, не на контрол, и никогда на поле в мобильном листе
(клавиатура съедает половину 92dvh); первое поле допустимо только на десктопе там,
где ввод и есть задача окна; кольцевая ловушка и возврат фокуса — часть контракта
`aria-modal`.

Поповер списка иконок: набор конечен и мал — это компактная сетка, переносящаяся в
границах панели, без прокрутки и без выхода за нижний край вьюпорта (в базовом
прогоне низ поповера был на 862px при вьюпорте 800px). Заведомо длинные списки —
внутренняя прокрутка в границах, никогда наружу.

## Ограничения

Вложенность «свой цвет» поверх «Новой доски»: ловушка передаётся верхнему окну,
после его закрытия фокус возвращается в родителя, а не наружный триггер.
Телепортированные поповеры (`allow-overflow` у BoardTabs) должны считаться
«внутри» своего диалога. `@keydown.stop` на панели оставить: без него Escape
дойдёт до обработчиков страницы под окном (`components/branch/BranchFlow.vue:1129`,
`components/friends/FriendsPanel.vue:620`) и закроет то, что под модалкой.
Внутренние поповеры уже сами обрабатывают Escape (`AppSelect`, `AppIconPicker`,
`AppTimePicker`, `BoardTaskPicker`) — проверь, что окно при этом не закрывается
вместе с ними, а не дублируй логику.

Не ломать: `close-on-backdrop` (в `TaskForm` стоит `false`), `closable`, motion
появления, `is-form-sheet`, `fill-body`, сетку «тело скроллится, окно не растёт»,
контракты 0050–0052. Подтверждение о несохранённом вводе не вводим: крестик и
сегодня закрывает без него, один сценарий на все способы закрыть.

## Наблюдения

- Контрактная поверхность `AppModal.vue` для grep: панель получила `ref="panelRef"`, `tabindex="-1"`
  и `@keydown.stop="handlePanelKeydown"` (стоп сохранён — Escape не доходит до `BranchFlow.vue:1129`
  и `FriendsPanel.vue:620`); функции `FOCUSABLE`, `focusableInside`, `trapTab`, `handlePanelKeydown`,
  `onMounted`/`onBeforeUnmount` с `openerEl`. Контракты: 4 новых теста, 38/38.
- Изначальная стратегия «подслой глушит Escape» не работала бы одна: у поповеров контент в
  `Teleport`, событие вообще минует панель. Поэтому два слоя защиты: `handleRootEsc` на триггере
  (глушит, когда подслой открыт) + `handleDocumentKeydown` для фокуса внутри поповера.
  `AppDatePicker` Escape не обрабатывал вовсе — добавлено, плюс `:aria-expanded` на его триггере.
- Хрупкое место в ловушке: `focusableInside` считает видимыми по `offsetWidth/offsetHeight/
  getClientRects`. Элементы внутри `overflow:hidden` панели, но вне её видимой области,
  remain tabbable — ловушка их пропускает, а браузер до них доходит. Видимый фокус панели
  не отключён намеренно (outline виден на всей ширине окна).
- Клик по фону при `close-on-backdrop="false"` возвращает фокус на панель: иначе после
  промаха по крестику keyboard-состояние «окно открыто, фокус снаружи» и Escape не работает.
- Возврат фокуса условный: `openerEl.focus()` только если фокус на момент закрытия никуда
  не ушёл из окна (иначе не перехватываем фокус у целевого действия, например у тоста).
- Поповер иконок в геометрии не правился: живой замер на текущем коде даёт сетку 3 ряда,
  низ плиток 736 px при вьюпорте 800 px и 823 px при 844 px, скролла сетки нет (140/140).
  Размер задаёт `updatePopoverPosition` через `maxHeight`/`top` — он уже прижимает поповер
  к границам вьюпорта; в 862 px из прогона Ищейки упирается старая раскладка до 0050.
- Таблица прогона: `.build-temp/0053-live.txt`, скрипт `.build-temp/0053-live.mjs`,
  JSON `.build-temp/0053-live.json`, скриншоты `0053-*.png`. 9/9 PASS.
  Мобильный поповер замерен на `/gallery`, потому что на 390 px вкладка «Доска» — TimiHub,
  BoardTabs недостижим (то же, что в наблюдениях 0051/0052).
- `node scripts/clean-repo.mjs --check` exit 1: чужие `pages/admin.vue:444` комментарий
  (есть уже в HEAD) и stale `.tmp-live` — не из этого тикета, мои файлы чистые.
  `npm run lint` красный на чужих: 0 новых замечаний в затронутых файлах (сверено
  потактивно с HEAD через eslint --stdin). `npm run agents:scope` — границы соблюдены.
- В TaskForm при открытии фокус становится на панель формы (`is-form-sheet`), первое поле
  не автофокусится: на мобильном клавиатура не съедает лист, на десктопе окно задачи
  содержит не только ввод, поэтому исключения «первое поле» не задействованы.
