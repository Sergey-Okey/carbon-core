# Design quality gate

## Автоматический слой

- Контракт вложенных скруглений: при равном inset проверять формулу `R_inner = max(0, R_outer − padding − stroke)`. Тесты сверяют токены, миксины и реальные потребители; в UI проверять внешнюю границу, фактическое расстояние и радиус вложенного контура в обеих темах. Нулевой радиус допустим только когда inset не меньше внешнего радиуса. Не применять к независимым кругам/капсулам.

- `npm run design:generate` — JSON и standalone HTML из реального SCSS.
- `npm run design:check` — сравнивает generated artifacts с текущими токенами и проверяет raw style debt (Vue `<style>`, SCSS/CSS каталоги app/components/pages/layouts/assets/styles). Отрицательные и дробные значения, logical property, `calc()`, литеральные размеры шрифта, line-height/weight и transition/animation time учитываются. Проверка не эквивалентна полному CSS type checker: не разрешает значения произвольных локальных custom properties, не анализирует TS/inline-стили, динамическую геометрию или визуальные дефекты.
- `npm run design:prune` — только уменьшение исходного долга; не допускает добавления новых fingerprint. Baseline фиксирует путь, style block, selector/at-rule, property, value и число совпадений, а не номера строк. Значения из baseline — старый долг, не whitelist на новые применения.
- Новое обоснованное исключение: записать точный компонент/property/value, причину (responsive/оптика/hairline/граф/physics), альтернативы, срок/владельца и доказательство; отдельно ревью изменения baseline. Не обмануть guard перестановкой стилей / заменой raw на локальную переменную без семантики.
- `npm test` включает тесты design guard; `npm run lint`, typecheck, unit/build остаются обязательными в зоне изменения. Никаких автоматических обновлений expected snapshots ради зелёного теста.

При миграции от 27.12: 205 исходных → 157 оставшихся деклараций, 0 новых. Остаток включает отрицательный margin у visually-hidden, hairline календаря, оптические поправки, fluid typography, stagger/loading/physics и ещё не нормализованные значения. Это не число подтверждённых багов. Не добавлять псевдотокен к каждой цифре: поэтапно выделять роли и удалять baseline.

## Ручная карточка evidence (заполнить в PR/локальном отчёте)

```
Surface / сценарий:
Главное действие / audience / visual hierarchy:
Применённые токены/компоненты и причина изменений:
Reference observations (2–3):
Viewports: 320, 390, landscape 844×390, tablet 900, desktop 1440:
Theme: dark/light; custom accent; reduced-motion/reduced-transparency:
States: normal, loading, empty, error, partial, success, permission:
Keyboard / focus return / touch / 200% zoom / overflow:
Ссылка на реальный проверенный экран (если доступен):
Automation results / uncovered risk:
Итог автора и независимого принимающего:
```

Проверить минимум: одинаковый alignment по соседним baseline; группировка и ритм; размер иконки и tap target отдельно; длинный текст; нет видимых scrollbars при доступной прокрутке; контраст в обеих темах; фокус не закрывается sticky/header; responsive safe areas; симметричный enter/exit; scroll/reopen; анимации реально отключаются. Native физические iPhone/Android остаются отдельным gate, web viewport не заменяет устройство. Статическое совпадение токенов не гарантирует красивую композицию, работающий жест или отсутствие регрессии.
