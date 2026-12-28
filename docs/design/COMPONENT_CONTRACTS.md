# Контракты интерфейса COF

## Семейства, а не единый размер на всё

| Роль | Общий компонент / источник | Принцип и обязательные состояния |
|---|---|---|
| Основное, вторичное, destructive действие | `components/ui/primitives/AppButton.vue` | Вариант и size; одно главное действие; disabled/loading не сдвигают layout; доступное имя; destructive отличается смыслом, не только цветом |
| Icon button / закрытие | AppButton icon, `--control-icon-size`, `--touch-target` | Одинаковая геометрия в одной группе, отдельная зона касания от glyph, общий крестик; filled icons из принятого набора в контексте native |
| Поле, select, date, time | `AppInput`, `AppFormField`, `AppSelect`, `AppDatePicker`, `AppTimePicker`, `form-control` | Label и error связан с полем (`formFieldContext.ts`: AppInput наследует состояние только при совпадении id, другие контролы получают slot props); focus/invalid/disabled, keyboard; popover не обрезается viewport/safe-area |
| Сегменты и переключатели | `AppSegmentedControl`, `AppSwitch`, `AppCheckbox` | Одно выбранное состояние, keyboard/ARIA, hit target, не только цвет; не клонировать switch для одного экрана |
| Modal/dialog, popover | `AppModal`, picker helpers, ui-surface-motion/ui-scrim-motion | Enter/exit, Escape, focus trap только modal, restore, клики не проходят в фон, safe-area, scrollport по краю поверхности |
| Уведомления/профиль | `NotificationCenter`, `HeaderUserMenu` | Общая анимация top surface; уведомление краткое, иконка и действия, карточка содержимого не стекло поверх стекла; удалить/undo по возможности, читаемая история |
| Карточка/состояние данных | `CardShell`, `GlassCard`, `EmptyState`, `Skeleton`, `ConfirmDialog` | Loading сохраняет геометрию, empty — действие, error — retry; partial/permission/success на уровне поверхности, не заставлять CardShell показывать нерелевантное состояние |
| Доска/этапы | `BoardNodeCard`, `BranchNode`, `MilestoneNode` | Общие padding, radius, status; граф, связи, viewport и точки привязки — отдельная геометрия; клавиатурная альтернатива drag |
| Тими composer/chat/widgets | `components/ai/` | Один ввод, общие карточки данных, компактные варианты, actions выровнены по пузырю; loading/error/partial, честные action receipts; избранная физика orb/voice и sound не меняются глобально |
| Аналитика/календарь | `components/analytics/`, `components/calendar/` | Общие shells, подписи с достаточным контрастом, легенды и данные доступны не только цветом; compact/full variants, график не обязывать к сетке отступов |
| Публичные страницы | `pages/index.vue`, общие landing components | Более выразительная композиция, ясное обещание, CTA, proof, честная цена и условия; не переносить hero в рабочий UI |

## Вложенные контуры

Оболочки и вложенные цветные поверхности используют единый расчёт: `R_inner = max(0, R_outer − padding − outer_border_width)`. Миксины `nest-shell` и `nest-item` связаны общими переменными; `nest-geometry` — вариант для внутренних scrollport и раздельных секций. Учитывать смену ширины, высоты и отступов, не менять цвета, физику Тими или утверждённую форму navbar. Самостоятельные glyph-контролы и круглые статусы не подчиняются радиусу родителя.

## Материалы и иерархия

Chrome/header/nav: один функциональный стеклянный слой. Panel: матовый backdrop, мягкая пигментация и край. Вложенное content: обычная поверхность или semantically tinted row, без второго blur. Проверяем fallback при отсутствии blur и при reduced transparency. Сильное размытие не означает чёрную заливку или непрозрачность всей панели. Native `GlassSurface`/material policy и web CSS разные реализации, согласуются ролями, не числом intensity. Принятый navbar не переделываем без отдельной задачи.

## Canonical state card (на каждый новый/изменённый surface)

| Состояние | Триггер | Видимая реакция | Следующее безопасное действие |
|---|---|---|---|
| Loading | Запрос начат | стабильный размер, статус/прогресс | дождаться/отменить, если можно |
| Empty | подтверждён пустой результат | объяснение без фиктивных данных | создать/добавить/сменить фильтр |
| Error | запрос/валидация не прошли | конкретная ошибка, не ложно success | повторить/исправить/сохранить черновик |
| Partial | загружена часть или sync pending | пометка, сохранён доступный контент | повторять только недостающее |
| Success | результат реально подтверждён | короткое подтверждение | продолжить/undo, если поддерживается |
| Permission | нет роли/подписки | ограничение видно до опасного действия | запросить доступ/вернуться, не bypass |

Уточнить default/hover/focus/active/disabled по применимости. Для неприменимого состояния указать причину. Отсутствие доступа к устройству — «не проверено», а не N/A.

## Header action menus and guided coachmarks

- The five primary web navigation destinations are Board/Timi, Tasks, Calendar, Sharing, and Analytics. Settings is a secondary destination accessed from the profile menu. Preserve the existing settings route/state and theme/access controls. Do not change the native tab bar as part of this web contract.
- Profile and notification panels are anchored to the header action island, share the semantic glass material, safe-area placement, panel radius and reversible reveal/close transition. Inner action rows use the normal UI surface; do not stack another blur or add a black backing. A notification retains category/importance, meaningful title, concise body/time, accessible actions and a filled delete glyph distinct from close.
- Use one owner of mobile scroll locking and layer policy; switch header panels without releasing another overlay's lock. Restore focus after Escape, closing and modal interactions; never obscure an active confirmation. Content can scroll to the edges of the actual panel, without visible scrollbars.
- Coachmarks (platform course) must target stable semantic hooks, leave the actual control clear and clickable, keep the surrounding interface recognizable (subtle blur), and render one title/action with step progress. Never mark a step complete merely because the user clicked: verify the observable UI outcome. Skipping and recovery must be available even when the target or keyboard changes the viewport. Course is enabled for the approved release and can be paused with the explicit public runtime feature flag.
