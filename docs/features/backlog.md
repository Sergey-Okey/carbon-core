# Бэклог продукта: идеи и технические задания

**Источник:** список идей владельца от 13.12.2026 (сессия с Тими).
**Статус:** ТЗ написаны по всем пунктам; реализация не начата. Оценки сложности
сверены с фактическим кодом, а не взяты из исходного списка.
**Порядок работ решает владелец; ниже — рекомендация лида.**

## Сводная тряжка

| ТЗ | Суть | Данные | Сложность (по коду) |
|---|---|---|---|
| [card-activity-fade.md](card-activity-fade.md) | Угасание карточки по давности | `Task.updatedAt`, `Milestone.updatedAt` — уже есть | Быстро |
| [task-author-mark.md](task-author-mark.md) | Метка «создано Тими/вручную» | Новое поле `createdBy`; отсутствие = «вручную» | Средне |
| [horizon-move-fact.md](horizon-move-fact.md) | Факт многократного переноса | Новое поле `moveCount` на задаче | Быстро/средне |
| [timi-context-from-card.md](timi-context-from-card.md) | Диалог Тими из карточки | Без новых полей: контекст в act-запросе | Быстро, рекомендуемый первый шаг |
| [timi-stale-initiative.md](timi-stale-initiative.md) | Тими инициирует при застое | Данные есть; правила частоты/тишины | Средне |
| [day-plan-integration.md](day-plan-integration.md) | План дня подтягивает задачи целей | Расширение выборки календаря | Средне |
| [timi-review-mechanics.md](timi-review-mechanics.md) | Ревью разбивки по пунктам | Клиентская фильтрация actions | Средне |
| [analytics-stale-boards.md](analytics-stale-boards.md) | Рейтинг заброшенных досок | Данные есть (`updatedAt`) | Быстро/средне |
| [analytics-yesterday-today.md](analytics-yesterday-today.md) | Сравнение «вчера/сегодня» | Данные есть (журналы, привычки) | Быстро |
| [calendar-cross-board.md](calendar-cross-board.md) | Календарь всех досок в одном дне | Расширение слоя данных календаря | Средне |
| [push-timi-question.md](push-timi-question.md) | Пуш с закрытым вопросом и кнопкой | Пейлоад + `actions` в sw.js | Комплексно |
| [goal-evolution-timeline.md](goal-evolution-timeline.md) | История формулировки цели/задачи | Новая история-запись на узле | Комплексно |
| [timi-fork-nodes.md](timi-fork-nodes.md) | Развилка Тими как узел доски | Новый тип узла + action-тип | Комплексно |
| [timi-archive-resurface.md](timi-archive-resurface.md) | Тими поднимает задачи из архива | `archivedAt` есть; промпт + лимит | Средне |
| [task-if-then-prompt.md](task-if-then-prompt.md) | If-then формулировка задач | Без новых полей: шаблон описания | Быстро |
| [timi-tone-adaptation.md](timi-tone-adaptation.md) | Тон и время под активность | Локальный профиль активности | Средне |
| [timi-prompt-principles.md](timi-prompt-principles.md) | Психопринципы в промпт Тими | Только правка промпта | Быстро |

## Рекомендованный порядок

1. **timi-context-from-card** — фундамент для трёх других Тими-фич (инициатива,
   ревью, развилки) строятся на «Тими с контекстом узла».
2. **card-activity-fade** — самое дешёвое видимое улучшение, данные на месте.
3. **timi-review-mechanics** → **analytics-yesterday-today** → **horizon-move-fact**.
4. Комплексные — после закрепления первых трёх групп.

## Общие ограничения для всех ТЗ

- Контракт синка: серверный `parseSyncPayload` принимает только известные поля;
  любое новое поле задачи/этапа требует обновления белого списка сервера и
  ревью Цербера (auth/server зона).
- `docs/rules/09-copy.md` действует на все новые тексты; микрокопия Тими —
  зона `copywriter`, финальную редактуру проходит перед релизом.
- Ничего не показываем как «упрёк»: заброшенность, переносы и стагнация
  подаются как факты (см. horizons и tone).
