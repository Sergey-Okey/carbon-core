# Сопоставление COF ↔ ECC

Источник: локально проверенный ECC v2.2.3, [снимок 88e768f](https://github.com/affaan-m/ECC/tree/88e768f5966094ce7ee163d205ce61c0a566ae31/skills). ECC — правила и методы, не Vue/RN runtime. Внешние примеры адаптируются к COF, не копируются буквально. Open UI (21ar/open-ui) — каталог паттернов, не готовая зависимость. WCAG и платформенные требования имеют приоритет.

| ECC / измерение | До | Изменение системы | Проверка / остаток |
|---|---|---|---|
| `design-system`: source of truth | SCSS уже существует, Markdown/YAML численно расходятся | SCSS единственный числовой источник; генерируемый JSON с контекстом, превью и gate | `npm run design:check` |
| Цвет | Две темы и UI aliases; специальные роли Timi/admin | Сохраняем палитру; отделяем semantic roles от бренда и user accent | Контраст на реальном composited backdrop; custom accent light/dark |
| Типографика | Inter, шкала 10–32, display fluid; Cyrillic subset проблема | Явная иерархия; шрифты и role-specific текст определяются в foundations | Cyrillic/Latin, 200% zoom, длинный русский текст |
| Ритм | 4 px шкала, отдельные raw-размеры | Семантика вместо совпадений чисел, debt gate | AST проверка, визуальный QA |
| Компоненты | Общие примитивы есть, локальные реализации повторяют роли | Матрица variant/slots/states; миграция без изменения одобренной геометрии | Shared behavior tests; не каждый экран визуально проверен |
| Responsive | Mobile mixin и tokens, отдельные JS/viewport правила | Контракт safe-area, tablet, coarse landscape, клавиатура | Реальные 320/390/844×390/900/1440, не статический скриншот |
| Dark mode | Полный theme token слой | Сгенерированный snapshot отражает обе темы, каталог переключает тему | Проверка actual theme и custom accent отдельно |
| Motion | Общие времена плюс локальные значения | Одинаковые роли делят duration/easing, enter/exit явно; physics отдельна | Interrupt, reduced motion, clipping и keyboard |
| Accessibility | Фокус, формы, keyboard и ARIA частично унифицированы | Contract AA + touch 44/wcag minimum 24, семантика, recovery | Axe/keyboard/screen reader; без ложного заявления WCAG certification |
| Density / polish | COF намеренно плотный, стекло | Продуктовый tone (daily workspace) отличается от editorial landing, сценарий диктует плотность | Ручная оценка ритма, текстового fit, состояния |
| `frontend-design-direction` | Эвристики есть, не обязателен контракт шести состояний | [COMPONENT_CONTRACTS.md](COMPONENT_CONTRACTS.md), критерии и карточка evidence | На UI каждый тикет, untested не N/A |
| `frontend-a11y` | Общие компоненты/ARIA; возможны пропуски связки ошибок | Явный контракт label/description/invalid, focus restore, keyboard alternative | Новые тесты поведения, не только regex |
| `liquid-glass-design` | Web CSS blur + Native policy, не SwiftUI | Слои chrome/panel/content, fallback opaque, reduce transparency, no nested blur; механизмы web/iOS различаются | Реальный backdrop и физ. устройство; RN intensity не CSS px |
| `frontend-patterns`, `nuxt4-patterns` | Vue/Nuxt, общие mixins | Не внедряем React/Tailwind, composables только при общей логике | Typecheck, no new dependency |

## 10-мерный рубрикатор

Рубрика ECC: цвет, типографика, отступы, компоненты, адаптив, тёмная тема, motion, доступность, плотность и polish. По каждому измерению `0..10` можно выставить только после сопоставимого визуального прохода; сейчас автоматический кодовый инвентарь — не подтверждение оценки всей фактической UI. Принимающий заполняет оценку, конкретный экран, обе темы, viewport, ссылку на доказательство, отклонение и корректирующее действие. Если физического устройства нет, писать «не проверено», а не оценивать на глаз по исходникам.
