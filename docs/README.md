# Документация carbon-core

Единая карта документов проекта. **Перед работой открывается этот файл**, дальше —
только нужный раздел. Одно правило живёт в одном файле: продублированное правило
через месяц расходится с собой.

| Раздел | Точка входа | Что внутри |
|---|---|---|
| Правила агентов | [rules/README.md](rules/README.md) | канон: 11 аспектов, приоритет источников, конфликты |
| Роли | [agents/README.md](agents/README.md) | реестр `registry.json`, тела карточек, ловушки, DSH |
| Дизайн | [design/DESIGN_LANGUAGE.md](design/DESIGN_LANGUAGE.md) | язык дизайна; машинный срез токенов — [design/DESIGN.md](design/DESIGN.md) |
| Скилы | [skills/README.md](skills/README.md) | что умеют агенты, где лежат пакеты, живые проверки |
| Вики | [wiki/README.md](wiki/README.md) | архитектура, onboarding, модульная карта, мобильный проект |
| Промпты | [prompts/COPYWRITER.md](prompts/COPYWRITER.md) | тексты ботов и редакционные правила |
| Дизайн-ревью | [design-reviews/](design-reviews/) | разборы экранов и UX-замечания |
| Планы и спеки | [superpowers/](superpowers/) | планы крупных работ и их проектные решения |

## Приоритет источников

1. **Код — закон.** `assets/styles/tokens/**`, `nuxt.config.ts`, `server/**` точнее любого текста.
2. **[AGENTS.md](../AGENTS.md)** — принципы, проект, роли, остановки.
3. **Файл аспекта** в [rules/](rules/README.md).
4. **[DESIGN_LANGUAGE.md](design/DESIGN_LANGUAGE.md)** и [wiki/](wiki/README.md) — описательная часть.

Расходится описание с кодом — прав код, описание чинится в том же коммите.
