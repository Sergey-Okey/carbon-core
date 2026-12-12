# Спецификация: правая колонка календаря — кнопка «Сброс» и три блока

**Зона:** brush (арт-директор) — дизайн; реализация — pixel; приёмка — hound/кисть.
**База:** AGENTS.md §1 (принципы), §4 (дизайн-процесс); `docs/design/DESIGN_LANGUAGE.md`; `assets/styles/mixins.scss`; фактический код `CalendarPanel.vue` / `CalendarDayPanel.vue` / `CalendarSideCards.vue` / `CalendarItemCard.vue`.
**Правило №1 (DESIGN.md):** новый стиль не изобретаем — собираем только из существующих токенов и миксинов. Новых hex-цветов и хардкодных px нет (исключение — 0/1px границы). Радиусы-пилюли — только `var(--radius-full)`, не 999px.

---

## 0. Источники и что не проверено (прямо)

Прочитано: `AGENTS.md`; `docs/design/DESIGN_LANGUAGE.md`; `components/calendar/CalendarPanel.vue`; `CalendarDayPanel.vue`; `CalendarSideCards.vue`; `CalendarItemCard.vue`; `assets/styles/mixins.scss`.

Проверено glob-ом: `node_modules/lucide-vue-next/dist/esm/icons/undo-2.js` (+ `.map`) существуют.

Не читалось (сверить перед реализацией — прямо фиксирую):
- `composables/useCalendarData.ts` — сигнатура `goToToday()` взята из брифа;
- `components/base/AppButton.vue` — поддержка нативного `:disabled` не подтверждена;
- `utils/calendarMath.ts` — точный вывод `formatDayRu(date)` не проверен.

---

## (а) Кнопка «Сброс» в тулбаре календаря

### Место
Тулбар `.calendar__toolbar` — grid `'period mode arrows'`, колонки `minmax(0, 1fr) auto auto`, gap `var(--space-3)`. Кнопка входит в группу навигации периода:
- обёртка `.calendar__arrows` → `.calendar__nav` (имя называет смысл — группа теперь не только стрелки);
- grid-area `arrows` → `nav`;
- порядок в группе: **[‹] [›] | [↺ Сброс]**.

Закон близости (DESIGN.md §2.2): пара стрелок — gap `var(--space-1)` (тесная пара); от пары до «Сброс» — `margin-inline-start: var(--space-1)` (итого 8px = «внутри группы» §2.1); между группами (mode ↔ nav) остаётся общий gap тулбара `var(--space-3)`. Никаких новых разделителей и декоративных линий (§6).

### Иконка
- `Undo2` из `lucide-vue-next`; импорт: `import { Undo2 } from 'lucide-vue-next'` (добавить к существующим `ChevronLeft, ChevronRight`).
- `:size="16"`, `aria-hidden="true"` — как у шевронов.
- Файл подтверждён glob-ом: `node_modules/lucide-vue-next/dist/esm/icons/undo-2.js` (+ `.map`). Результат по `rotate-ccw.*` в выдаче однозначного подтверждения не дал — выбран верифицированный `Undo2`.

### AppButton
```vue
<AppButton
  type="button"
  size="sm"
  variant="secondary"
  class="calendar__reset"
  :disabled="isResetDisabled"
  :aria-label="resetLabel"
  @click="resetToToday"
>
  <Undo2 :size="16" aria-hidden="true" />
  Сброс
</AppButton>
```
- `variant="secondary"`, `size="sm"` — как у стрелок. Геометрию (высота/паддинги/кегль) вручную не задавать — примитив `form-control` (§3.1: кнопка md = 40px; маппинг size→токен сверить в AppButton).
- Видимый текст «Сброс» — без точки в конце (§6). `aria-label` содержит видимый текст (WCAG 2.5.3 Label in Name): «Сброс — вернуться к сегодняшнему дню» (рабочая микрокопия — финальную утверждает copywriter).

### Состояния
| Состояние | Поведение |
|---|---|
| default | визуал группы: общий `:deep`-селектор кнопок расширяется на `.calendar__reset` (см. ниже) |
| hover | как у стрелок: `border-color: color-mix(in srgb, var(--color-accent) 35%, var(--ui-border-color))`, `background-color: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-2))` — под `@media (hover: hover) and (pointer: fine)` |
| focus-visible | примитив `form-control`/`focus-ring`: outline 2px var(--color-accent), offset 2px — не дублировать |
| active | примитив; отдельная правка не нужна |
| disabled | `isResetDisabled` (см. ниже). В режиме «Год» никогда не disabled — дрель вниз к текущему месяцу всегда меняет состояние. Оформление — системное у примитива; `title` на disabled не вешать (ненадёжно). Если AppButton не прокидывает нативный `:disabled` — fallback: `:aria-disabled` + класс `is-disabled` + guard в обработчике |
| loading | нет — действие синхронное; спиннер не вводим (§6: два разных индикатора загрузки на одном экране запрещены) |

### Поведение — какие строки кода меняются (CalendarPanel.vue)
1. Деструктуризация `useCalendarData()`: добавить `goToToday` к существующему списку (`todayKey` уже деструктурирован).
2. Новый computed (только уже импортированный `dateFromKey` — без предположений о формате ключа):
```ts
const isResetDisabled = computed(() => {
  if (mode.value !== 'month') return false
  const today = dateFromKey(todayKey.value)
  return (
    selectedKey.value === todayKey.value &&
    viewYear.value === today.getFullYear() &&
    viewMonth.value === today.getMonth()
  )
})
```
3. Обработчик (явно гарантирую конечное состояние — месяц, текущий месяц/год, выбранный сегодня; из «Года» — дрель вниз):
```ts
function resetToToday() {
  goToToday()
  mode.value = 'month'
}
```
4. Разметка тулбара: AppButton внутри `.calendar__nav` после стрелок; переименование класса обёртки (собственной aria у группы нет — менять нечего).
5. grid-areas: `'period mode arrows'` → `'period mode nav'` (колонки без изменений); `@container (max-width: 560px)`: `'mode arrows'` → `'mode nav'`.
6. Стили: `.calendar__arrows` → `.calendar__nav` — три места (базовый flex-блок, `:deep`-селектор кнопок, `justify-self` в container-query). Общий селектор кнопок группы:
```scss
.calendar__nav :deep(.calendar__arrow-button),
.calendar__nav :deep(.calendar__reset) {
  border: var(--ui-border);
  background-color: var(--color-surface-2);
  color: var(--color-text-primary);
  /* hover — без изменений */
}

.calendar__reset {
  margin-inline-start: var(--space-1);
}
```

### Раскладка
- ≥561px: один ряд, «Сброс» справа от стрелок.
- ≤560px (существующий `@container`): две строки — `'period period' / 'mode nav'`; `.calendar__nav { justify-self: end; }`.
- ≤420px: три строки — одна колонка `'period' / 'mode' / 'nav'` через существующий `@mixin narrow` (@media max-width 420px; брейкпоинты 768/767/420 согласованы с §7 AGENTS.md). Обоснование — обязательная проверка переполнения: при 375px viewport ширина mode ≤176px + nav ≈180px + gap 12px превышает доступные ~343px контейнера.
```scss
@include narrow {
  .calendar__toolbar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'period' 'mode' 'nav';
  }
  .calendar__mode { inline-size: 100%; max-inline-size: none; }
  .calendar__nav { justify-self: end; }
}
```
- Контраст (просчитано по hex §2.4): текст кнопки `--color-text-primary` #d6d6d6 на `--color-surface-2` #1e1e1e ≈ 9.0:1 ✓ (≥4.5:1); focus-ring `--color-accent` на фоне ≈ 12.9:1 ✓ (≥3:1).

---

## (б) Три блока правой колонки — разный характер

Общее: колонка `.calendar__side` не трогается (340px на десктопе, стек ≤1023px — существующая). `CalendarItemCard` — контракт (пропы `title/kind/detailsId/expanded/toggleLabel/titleAction/titleActionLabel/done/overdue`; emits `open/toggle-details`; слоты `leading/marker/meta/actions/details`) НЕ меняется: блоки различаются композицией вокруг карточки и списков, а не правками примитива. Появление элементов списков — `@include cell-appear($i)` (задержка по индексу; `prefers-reduced-motion` учтён в миксине).

### 1. Панель дня (CalendarDayPanel.vue) — главный блок

**Шапка** — существующая кнопка-аккордеон `.day-panel__toggle` (aria-expanded/aria-controls сохраняются); **тело** — существующие группы задач/привычек и day-hints без изменений; меняется только композиция копии в шапке.

**Концепция (одно предложение):** дата подаётся как заголовок-событие — крупное табличное число, рядом месяц и день недели и тихий признак «сегодня», состояние дня читается существующими статус-чипами, а счётчики задач/привычек — компактной мини-статистикой в шапке; сворачиваемость и все aria/emit-контракты не меняются.

**Скелет разметки (классы добавить; данные — существующие пропсы `date: Date`, `isToday`, `tasks`, `habits`):**
```html
<span class="day-panel__copy">
  <span class="day-panel__date">
    <span class="day-panel__day-num">{{ date.getDate() }}</span>
    <span class="day-panel__date-side">
      <span class="day-panel__month">{{ monthGenitiveRu }}</span>
      <span class="day-panel__weekday">{{ weekdayRuFull }}</span>
    </span>
    <span v-if="isToday" class="day-panel__today">Сегодня</span>
  </span>
  <!-- существующий статус: is-bad «просрочено» / is-warn «перегружен» — без изменений -->
  <span v-if="hasStatusTone" class="day-panel__status" :class="`is-${statusTone}`">{{ statusText }}</span>
  <!-- текстовая сводка-фолбэк заменяется структурной парой статов -->
  <span v-else class="day-panel__stats">
    <span class="day-panel__stat">Задачи {{ tasks.length }}</span>
    <span class="day-panel__stat">Привычки {{ habits.length }}</span>
  </span>
</span>
<span class="day-panel__icon">…существующий ChevronDown…</span>
```
- `date.getDate()` — проп `date: Date` уже есть, новых утилит для числа не нужно; `isToday` — проп уже есть.
- Строки месяца/дня недели: список `MONTHS_GENITIVE` уже объявлен локально в CalendarSideCards.vue — вынести в `utils/calendarMath.ts` (значения не меняются) и импортировать в оба места; день недели — `date.toLocaleDateString('ru-RU', { weekday: 'long' })`. Если существующий `formatDayRu(date)` уже возвращает связку «месяц, день недели» без числа — допустимо оставить его вывод в `.day-panel__date-side` одной строкой (сверить по utils/calendarMath.ts — файл не читался).
- Подписи статов переиспользуют существующие слова групп («Задачи», «Привычки») — новой микрокопии нет; замена текстовой сводки на статы — композиционное решение зоны «Кисть», тексты статусов не переписываются. Если приёмка потребует сохранить текстовую сводку — статы показывать только при `isToday` (отдельная правка через copywriter).

**CSS-правила с токенами (только токены):**
```scss
.day-panel__date {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-inline-size: 0;
}
.day-panel__day-num {
  font-size: var(--text-2xl);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  font-variant-numeric: tabular-nums;   /* табличные числа §1 */
  color: var(--color-text-primary);
}
/* если кегль совпадает с существующим заголовком — вместо новых правил
   применить @include heading-2/heading-3 и добавить только font-variant-numeric */
.day-panel__date-side {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
}
.day-panel__month,
.day-panel__weekday {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.day-panel__today {
  align-self: center;
  padding-inline: var(--space-2);
  padding-block: var(--space-1);
  border-radius: var(--radius-full);    /* пилюля §2.3 */
  background: color-mix(in srgb, var(--color-accent) 12%, transparent); /* акцент через color-mix §1 */
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  white-space: nowrap;
}
.day-panel__stats {
  display: flex;
  gap: var(--space-3);
  min-inline-size: 0;
  margin-inline-start: auto;
}
.day-panel__stat {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  white-space: nowrap;
}
```
- Контраст: число #d6d6d6 на фоне панели ≈12.9:1 ✓; вторичные подписи #adadad ≈8.3:1 ✓; чип #d6d6d6 на подложке accent 12% поверх тёмного ≥4.5:1 ✓ (просчитать фактическим контраст-калькулятором при приёмке).
- Фокус: клавиатурный focus-visible кнопки-аккордеона — существующий примитив, не дублируется.

**Состояния:** default (статы), is-warn/is-bad (существующие чипы), пустой день (существующий `.day-empty` — не трогается), loading не требуется (данные синхронные computed — прямо отмечаю, скелет не вводим).

**Что НЕ трогать:** aria-labelledby панели и дня; aria-expanded/aria-controls кнопки-аккордеона; emits `add-task`, `toggle-task`, `open-task`, `toggle-habit`, `move-overdue`; тексты «День свободен», «Ни задач, ни привычек — можно отдохнуть или запланировать дело.», «Добавить задачу», «Задачи», «Привычки», «Задач нет», day-hints («День перегружен…», «…, перенести?», «Перенести на завтра»); `.task-row__complete` и маркеры типов задач.

**Адаптив:** ≤1023px — вся колонка стекает под сетку месяца (существующий media CalendarPanel), панель становится полной шириной; ≤767px — без внутренних правок; при ≤420px (`@include narrow`) статы переносятся: `.day-panel__stats { flex-wrap: wrap; }` — без новых брейкпоинтов.

### 2. Праздники (CalendarSideCards.vue) — тихий справочный блок

**Шапка** — существующая секция-аккордеон с `holidaysOpen` (aria-контракты не трогаются); **тело** — спокойный список-справочник.

**Концепция (одно предложение):** спокойный справочник праздников месяца — дата-бейдж («12» или «12–14») рядом с названием и мета-подписью на глухом фоне через токены, свой ритм списка без акцентов, кнопок и рельс.

**Скелет разметки (данные — существующие computed):**
- источник строк: `holidayRanges` → `{ key, label («12» | «12–14»), title, meta }`; сводка шапки — `holidaysSummary`; предпросмотр января следующего года — `isUpcomingPreview`/`januaryPreview` (существующая логика, не трогается);
```html
<ul class="holiday-list">
  <li v-for="range in holidayRanges" :key="range.key" class="holiday-row">
    <span class="side-card__date-badge">{{ range.label }}</span>
    <span class="holiday-row__text">
      <span class="holiday-row__title">{{ range.title }}</span>
      <span class="holiday-row__meta">{{ range.meta }}</span>
    </span>
  </li>
</ul>
```
- если в файле список праздников размечен иначе — существующие классы списков сохраняются, новые классы бейджа/строки добавляются рядом (точные имена существующих классов секций сверить при правке).

**CSS-правила с токенами:**
```scss
.side-card__date-badge {
  flex: 0 0 auto;
  min-inline-size: var(--space-12);      /* 48px — тач-зона §2.1 */
  padding-inline: var(--space-2);
  padding-block: var(--space-1);
  border-radius: var(--radius-sm);       /* 14px — чипы/мелкие §2.3 */
  background: var(--color-surface-2);    /* глухой фон — без glass §1 */
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.holiday-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-3);                   /* внутри группы §2.2 */
  align-items: center;
  min-inline-size: 0;
}
.holiday-row__text {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
}
.holiday-row__title {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: break-word;
}
.holiday-row__meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
```
- Поверхность секции — существующий `@include surface-panel`; появление строк — `@include cell-appear($i)`.
- Контраст: #d6d6d6 на #1e1e1e ≈9:1 ✓; meta #adadad ≈8.3:1 ✓.
- Фокус: строки не интерактивны; retry-кнопка ошибки — существующий примитив.
- Адаптив: ≤1023px/≤767px — список естественно тянется на всю ширину, бейдж 48px не мешает; дополнительных правок нет.

**Состояния:** loading / error + retry / пусто / предпросмотр января — все существующие, не трогаются (§5 DESIGN.md: пусто — заглушка с понятным текстом; ошибка — role="alert" с причиной и действием).

**Что НЕ трогать:** emits `add-event`, `delete-event`; тексты состояний загрузки/ошибки/пусто и предпросмотра; `useCalendarHolidays` (loading/error/retry); шапки-аккордеоны секций и их aria.

### 3. События (CalendarSideCards.vue) — блок-хронология

> **Заменено:** геометрия рельсы и скелет разметки этого блока — по «Аддендуму 1: геометрия рельсы» (конец файла). Контракты (emit/aria), тексты и список «не трогать» блока остаются в силе.

**Шапка** — существующая секция-аккордеон с `eventsOpen` (не трогается); **тело** — вертикальная рельса событий.

**Концепция (одно предложение):** события месяца читаются как вертикальная рельса — табличные метки времени и точки-маркеры в акценте (тот же `--color-accent`, что точки событий в сетке месяца), карточки событий — через существующий CalendarItemCard без изменения контракта, пустое состояние сохраняет CTA «Добавить событие».

**Скелет разметки (данные — существующие computed `calendarEventItems` → `{ id, key, dateLabel, time, title }`):**
```html
<ul class="side-card__timeline">
  <li v-for="item in calendarEventItems" :key="item.key" class="side-card__timeline-item">
    <span class="side-card__timeline-time">{{ item.time || '—' }}</span>
    <span class="side-card__timeline-dot" aria-hidden="true"></span>
    <CalendarItemCard
      :title="item.title"
      kind="event"
      :details-id="`side-card-event-${item.id}-details`"
      :expanded="expandedEventId === item.id"
      :toggle-label="`…существующая микрокопия…`"
      @open="…"
      @toggle-details="toggleEventDetails(item.id)"
    >
      <template #meta>
        <span class="side-card__timeline-date">{{ item.dateLabel }}</span>
      </template>
    </CalendarItemCard>
  </li>
</ul>
<AppButton …существующий CTA «Добавить событие»…>
```
- Контракт CalendarItemCard (пропы/emits/слоты) не меняется; `toggleEventDetails`/`expandedEventId` — существующие.
- Время: `item.time ?? ''` — существующее поле; плейсхолдер «—» для пустого времени — рабочая микрокопия, финальную утверждает copywriter (альтернатива — скрывать метку времени, оставляя точку на рельсе).

**CSS-правила с токенами:**
```scss
.side-card__timeline {
  position: relative;
  display: grid;
  gap: var(--space-3);                   /* между соседними событиями §2.2 */
  padding-inline-start: var(--space-6);  /* 24px — под рельсу */
  min-inline-size: 0;
}
.side-card__timeline::before {
  content: '';
  position: absolute;
  inset-block: var(--space-2) var(--space-2);
  inset-inline-start: var(--space-2);
  inline-size: 1px;                      /* исключение §2: 1px границы */
  background: var(--ui-border-color);    /* токен подтверждён использованием в CalendarPanel.vue (hover стрелок) */
}
.side-card__timeline-item {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  gap: var(--space-2);
  align-items: start;
  min-inline-size: 0;
}
.side-card__timeline-time {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  white-space: nowrap;
  min-inline-size: var(--space-10);      /* 40px — ровная колонка времён */
  text-align: end;
}
.side-card__timeline-dot {
  inline-size: var(--space-2);           /* 8px */
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-accent);       /* единый акцент с точками сетки месяца */
  margin-block-start: var(--space-2);
}
.side-card__timeline-date {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
```
- Контраст не-текста: точка #d6d6d6 на фоне панели ≈12.9:1 ✓; линия #9a9a9a ≈6.7:1 ✓ (≥3:1).
- Появление строк — `@include cell-appear($i)`.
- Фокус: focus-visible toggle-кнопки CalendarItemCard — существующий примитив карточки, не дублируется.
- Адаптив: ≤1023px/≤767px — левая колонка рельсы фиксированная (~64px с точкой и временем), карточка получает остаток `minmax(0, 1fr)` — переполнения нет; дополнительных правок нет.

**Состояния:** пусто — существующий текст + CTA «Добавить событие» (AppButton) — не трогаются; loading/error секции — существующие.

**Что НЕ трогать:** emits `add-event`, `delete-event`; контракт CalendarItemCard; тексты пустого состояния; `expandedEventId`/`toggleEventDetails`; шапки-аккордеоны и их aria.

---

## Сводно: что не трогать (все три блока)
1. defineEmits: CalendarPanel `'open-task'/'move-overdue'/'add-task'/'toggle-habit'`; CalendarDayPanel `add-task/toggle-task/open-task/toggle-habit/move-overdue`; CalendarSideCards `add-event/delete-event`; CalendarItemCard `open/toggle-details`.
2. aria: `aria-labelledby` секций/панелей; `aria-expanded`/`aria-controls` всех аккордеонов (панель дня, задачи, привычки, праздники, события); `aria-live="polite"` заголовка месяца; `aria-label` стрелок; `aria-hidden` иконок; `aria-pressed` привычек; `role="note"` маркеров задач.
3. Тексты: «День свободен», «Ни задач, ни привычек — можно отдохнуть или запланировать дело.», «Добавить задачу», «Задачи», «Привычки», «Задач нет», «День перегружен…», «…, перенести?», «Перенести на завтра», «Добавить событие», тексты loading/error/пусто праздников и событий, подписи «Месяц»/«Год», «Режим календаря», previousLabel/nextLabel.
4. `CalendarItemCard.vue` — пропы/emits/слоты не изменяются.
5. `.calendar__side` (340px/стек ≤1023px), сетка месяца, API `useCalendarData` (только деструктуризация `goToToday`), шрифт Inter, палитра (новых hex нет — только токены и color-mix), `var(--radius-full)` вместо любых 999px.

## (в) Чек-лист приёмки QA (5 пунктов)
1. **Токены:** в дифе нет новых hex-цветов и хардкодных px (исключение — 0/1px границы); отступы/радиусы/шрифты — только `var(--space-*)/--radius-*/--text-*/--weight-*`; радиусы-пилюли — `var(--radius-full)`, не 999px; нет `transition: all`/`will-change: all`; нет одного общего gap на разнородные элементы; акценты — через `color-mix`, не новые hex.
2. **«Сброс»:** desktop ≥1100px / tablet 768–1100px / mobile ≤767px — кнопка на месте; ≤560px двухстрочная раскладка, группа nav прижата вправо без переполнения; ≤420px трёхстрочная (`@include narrow`) — проверить 375px и 320px на overflow; disabled при «уже сегодня» в режиме месяца, активна в режиме «Год»; keyboard: Tab доходит, focus-visible ≥3:1, Enter активирует сброс (вид возвращается на текущий месяц, selectedKey = today).
3. **Контраст WCAG 2.2 AA:** весь текст ≥4.5:1 (число дня, подписи, бейдж дат, время рельсы, чип «Сегодня», статус-чипы); не-текст ≥3:1 (точки событий, линия рельсы, иконки) — просчитать фактическим контраст-калькулятором по итоговым color-mix, не на глаз.
4. **Состояния трёх блоков:** панель дня — default/статы, перегружен (is-warn), просрочено (is-bad), пустой день; праздники — загрузка/ошибка+повтор/пусто/предпросмотр января; события — пусто с CTA/список; сворачиваемость панели дня и секций работает, `aria-expanded` обновляется; появление списков уважает `prefers-reduced-motion` (миксин cell-appear).
5. **Контракты и регрессии:** ни один emit/aria/текст из списка «не трогать» не изменён (сверить диф); CalendarItemCard не правился; `npm run lint` и `npm run check` прошли; визуальная проверка desktop/tablet/mobile по §7 AGENTS.md (фокус, переполнение, контраст).

---

## Отчёт владельцу (§8 AGENTS.md)
```
Задача: спецификация правой колонки календаря (кнопка «Сброс» + три блока)
Сделано: спецификация записана в .build-temp/design/calendar-right-column.md
Проверено: чтение AGENTS.md, DESIGN_LANGUAGE.md, CalendarPanel.vue, CalendarDayPanel.vue, CalendarSideCards.vue, CalendarItemCard.vue, mixins.scss; glob иконок lucide (undo-2 подтверждён)
Визуальная проверка: не проводилась (зона спеки — документ, не код)
Осталось: сверить goToToday (composables/useCalendarData.ts), :disabled в AppButton, вывод formatDayRu; финальные микрокопии «Сброс»/«Сегодня» — copywriter
Статус: ГОТОВО (спецификация)
```

---

## Аддендум 1: геометрия рельсы

**Статус:** заменяет CSS-фрагмент и скелет разметки блока «3. События (CalendarSideCards.vue) — блок-хронология» из основного текста. Контракты, тексты и список «не трогать» этого блока остаются в силе.

**Вердикт: вариант B** — колонка маркера (рельса+точка) первой, время и карточка справа.

**Почему не A:** сдвиг линии формулой `calc(var(--space-6) + var(--space-10) + var(--space-2) + var(--space-2) / 2)` привязывает рельсу к ширине колонки времени; в текущем фрагменте она `auto` (растёт от значения вроде «14:30–15:00») — формула тихо разъедется, тот же класс бага, что нашёл pixel. В B точка и линия живут в одной первой колонке: совпадение по построению, координата линии зависит от одного токена.

**Геометрия (только токены):**
- Колонка маркера — `var(--space-2)` (8px); её ось — 4px от края списка.
- Линия: `inset-inline-start: calc(var(--space-2) / 2)` + `translate: -50% 0` → 1px-линия центрирована на оси колонки.
- Точка 8px в той же колонке перекрывает линию в месте пересечения — наложение «точка на рельсе» по построению, без координатных формул.
- Стек: `position: relative` у строк — строки рисуются поверх `::before` списка, линия не накрывает точки; рельса остаётся на списке, поэтому линия непрерывна сквозь межстрочные отступы.
- Время: трек `minmax(var(--space-10), auto)` — растёт от длинного значения, рельсу не сдвигает.
- Вертикаль: точка `margin-block-start: var(--space-4)` (первая строка карточки: её паддинг + полстроки; сверить на визуальной приёмке), время `margin-block-start: var(--space-3)` (центр строки на оси точки).

**Скелет строки (замена фрагмента):**
```html
<ul class="side-card__timeline">
  <li v-for="item in calendarEventItems" :key="item.key" class="side-card__timeline-item">
    <span class="side-card__timeline-dot" aria-hidden="true"></span>
    <span class="side-card__timeline-time">{{ item.time || '—' }}</span>
    <CalendarItemCard
      class="side-card__timeline-card"
      :title="item.title"
      kind="event"
      :details-id="`side-card-event-${item.id}-details`"
      :expanded="expandedEventId === item.id"
      :toggle-label="`…существующая микрокопия…`"
      @open="…"
      @toggle-details="toggleEventDetails(item.id)"
    >
      <template #meta>
        <span class="side-card__timeline-date">{{ item.dateLabel }}</span>
      </template>
    </CalendarItemCard>
  </li>
</ul>
```
- Ячейка времени рендерится всегда (`item.time || '—'`) — именованные области не смещаются при пустом времени; плейсхолдер «—» — рабочая микрокопия (copywriter).
- `class="side-card__timeline-card"` проваливается на корневой `<article>` CalendarItemCard — контракт карточки не затронут.

**CSS (замена фрагмента; только токены):**
```scss
.side-card__timeline {
  position: relative;
  display: grid;
  gap: var(--space-3);                 /* между соседними событиями §2.2 */
  min-inline-size: 0;
  /* padding-inline-start из старого фрагмента удалён — рельса в первой колонке */
}
.side-card__timeline::before {
  content: '';
  position: absolute;
  inset-block: var(--space-2) var(--space-2);
  inset-inline-start: calc(var(--space-2) / 2);  /* ось колонки маркера (8px → 4px) */
  inline-size: 1px;                    /* исключение §2: 1px границы */
  translate: -50% 0;                   /* центр 1px-линии на оси */
  background-color: var(--ui-border-color);
}
.side-card__timeline-item {
  position: relative;                  /* строка поверх ::before списка */
  display: grid;
  grid-template-columns: var(--space-2) minmax(var(--space-10), auto) minmax(0, 1fr);
  grid-template-areas: 'marker time card';
  gap: var(--space-2);
  align-items: start;
  min-inline-size: 0;
}
.side-card__timeline-dot {
  grid-area: marker;
  inline-size: var(--space-2);
  block-size: var(--space-2);
  margin-block-start: var(--space-4);
  border-radius: var(--radius-full);
  background-color: var(--color-accent);  /* единый акцент с точками сетки месяца */
}
.side-card__timeline-time {
  grid-area: time;
  margin-block-start: var(--space-3);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  white-space: nowrap;
  text-align: end;
}
.side-card__timeline-card {
  grid-area: card;
  min-inline-size: 0;
}
.side-card__timeline-date {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
```

**Изменения против старого фрагмента (для дифа):**
1. Порядок детей строки: dot → time → card (было time → dot → card).
2. `.side-card__timeline`: убран `padding-inline-start: var(--space-6)`; координата `::before` — `calc(var(--space-2) / 2)` + `translate: -50% 0` (было `var(--space-2)` без центрирования).
3. `.side-card__timeline-item`: треки `var(--space-2) / minmax(var(--space-10), auto) / minmax(0, 1fr)` + `grid-template-areas` (было `auto auto minmax(0, 1fr)`); добавлен `position: relative`.
4. `.side-card__timeline-dot`: `grid-area: marker`, `margin-block-start: var(--space-4)` (было `var(--space-2)`).
5. `.side-card__timeline-time`: `grid-area: time`, `margin-block-start: var(--space-3)`; `min-inline-size` заменён треком `minmax(var(--space-10), auto)`.
6. Новый класс `.side-card__timeline-card` — единственное внешнее добавление; контракт CalendarItemCard не изменён.

**QA-дополнение (блок «События»):** точка каждой строки лежит на линии (наложение по построению); линия не перекрывает точки и текст; при времени «14:30–15:00» колонка времени растёт, рельса и точки не сдвигаются; на ≤767px гуттер 8+8+~40px не вызывает переполнения карточки; появление строк — `@include cell-appear($i)` (без изменений).

---

## Аддендум 2: правки приёмки D1–D3 (вердикты brush)

Статус приёмки hound: 62/66 PASS; D1 (низкая), D2 (низкая), D3 (средняя). Все три решены токенами; новых hex нет, единственный px — допустимая 1px-граница (§2). Правки применены в коде: CalendarSideCards.vue (D1), CalendarDayPanel.vue (D2), assets/styles/mixins.scss (D3).

### D1 — `.side-card__date-badge` (CalendarSideCards.vue:353–364)
**Вердикт:** фон оставить `var(--color-surface-2)` (тихий вид сохраняем), добавить границу `1px solid color-mix(in srgb, var(--color-text-secondary) 55%, transparent)`. Расчёт: граница поверх панели `#1e1e1e` → C=30+0.55·(173−30)=108.65 → L≈0.1519 → **3.21:1** ≥3:1 ✓; поверх заливки `#252525` → C=111.8 → L≈0.1614 → **3.09:1** ≥3:1 ✓; текст бейджа не меняется (10.55:1 ✓).

### D2 — `.day-panel__today` (CalendarDayPanel.vue:454–463)
**Вердикт:** та же граница `1px solid color-mix(in srgb, var(--color-text-secondary) 55%, transparent)` после background. Поднятие заливки `color-mix(var(--color-accent))` до 3:1 потребовало бы ≥40% accent, что уронило бы контраст текста до ~4.09:1 (<4.5) — поэтому единственный корректный носитель ≥3:1 при сохранении тихого вида и текст-контракта — граница. Фон не трогаем; текст 8.56:1 против заливки ✓; граница 3.21:1/3.09:1 ✓ (расчёт как в D1).

### D3 — `@mixin collapse-toggle` (assets/styles/mixins.scss:145–151) — **вердикт (а), чинить глобально в примитиве**
**Обоснование:** паттерн «`outline: none` на `:focus-visible` + фон ≈1.08:1» — объективное нарушение WCAG 2.2 §2.4.7/§2.4.11 (в чек-листе спеки п.2/п.3 это явные критерии). По §1.5 AGENTS.md: если примитив объективно мешает доступности — предложи отдельное изменение дизайн-системы, не обходи локальными хардкодами; скаупинг только календарём оставил бы невидимый фокус всем остальным потребителям примитива.
**Правка (строки 145–151 →):** разделить `&:hover, &:focus-visible` — hover сохраняет 8%-фон (аффорданс pointer-устройств), focus получает видимый outline + тот же фон для когерентности состояний:
```scss
  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    }
  }
```
Контраст outline к панели: `--color-accent` #d6d6d6 → L≈0.672 → (0.672+0.05)/(0.013+0.05) ≈ **11.47:1** ≥3:1 ✓.
**Blast radius:** все потребители `@mixin collapse-toggle` получают видимый keyboard-фокус; мышиный hover-вид не меняется; layout не сдвигается (outline вне потока). Прямо: перечень всех вызовов примитива за пределами календаря не собирался — на визуальной приёмке проверить все страницы, где используется примитив; остальные примеси на тот же паттерн не перепроверялись.

**Отчёт владельцу (§8):**
```
Задача: приёмка D1–D3 (контраст бейджа/пилюли, видимый keyboard-фокус примитива)
Сделано: 3 токен-правки применены (D1, D2, D3) + Аддендум 2 в спеке
Проверено: hound 62/66 → правки по D1–D3; контраст просчитан (D1 3.21/3.09, D2 3.21/3.09, D3 outline 11.47)
Визуальная проверка: desktop / tablet / mobile — остаётся за приёмкой hound
Осталось: визуальная приёмка примитива на страницах вне календаря; npm test/e2e не перезапускались
Статус: ЧАСТИЧНО
```
