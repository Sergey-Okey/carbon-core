# Скилы агентов

Скил — папка с `SKILL.md` (front matter `name` + `description`) и вспомогательными
файлами: справочниками, шаблонами, скриптами. **Все пакеты живут здесь**, в
`docs/skills/<name>/`; других мест нет — копии из `.qoder/skills`, `.zcode/skills`
и `.agents/skills` удалены при сборке документации.

Скил включается по карте ниже: агент открывает нужный `SKILL.md` сам, как требует
принцип 8 из [AGENTS.md](../../AGENTS.md). Автотриггер Bionic (`@имя`) работает
только для глобальных скилов из `~/.lmstudio/skills`; для проектного автотриггера
папку возвращают в `.agents/skills/<name>/` — но тогда это снова второе место.

## Карта

| Скил | Пакет | Когда включать | Что внутри |
|---|---|---|---|
| `motion-design` | [motion-design/SKILL.md](motion-design/SKILL.md) | анимации, переходы, микро-взаимодействия, loading states, scroll-эффекты | `director/` — хореография, эмоции, принципы Диснея; `patterns/` — вход/выход, ambient, состояние; `reference/` — тайминги, easing, чек-лист качества |
| `stitch::extract-design-md` | [stitch-extract-design-md/SKILL.md](stitch-extract-design-md/SKILL.md) | вытащить дизайн-систему из кода или живого URL в `DESIGN.md` | `references/` — Vue, React+Tailwind, Svelte, Angular, plain CSS; `scripts/extract-live-url.mjs`; `examples/DESIGN.md` |
| `taste-design` | [taste-design/SKILL.md](taste-design/SKILL.md) | написать/переписать `DESIGN.md` по стандартам Stitch: типографика, цвет, асимметрия, микро-моушн | `resources/DESIGN.md` — эталон структуры |

## Живая проверка

[live-browser-check.md](live-browser-check.md) — не скил-пакет, а протокол: UI
проверяется настоящими кликами (`tools/live-browser.mjs`), а не скриншотом.
Ширины `1280x1000`, `900x1000`, `390x844`, доказательство — видео, trace и
результаты `assert`.

## Результаты, которые скилы пишут в проект

| Файл | Кто пишет | Править руками |
|---|---|---|
| [../design/DESIGN.md](../design/DESIGN.md) | `stitch::extract-design-md` | нет, перегенерировать |
| `docs/design/shots/*.png` | `scripts/shots.mjs` | нет, эталоны для сверки |
| `.tmp-live/*` | `tools/live-browser.mjs` | нет, скретч |

## Добавить скил

1. Пакет — папка `docs/skills/<kebab-name>/SKILL.md`, имя папки = `name` из front matter.
2. `description` пишется так, чтобы было понятно без контекста проекта: по нему
   агент решает, включать скил или нет.
3. Строка в таблице выше — иначе скил не найдут.
4. Источник и хеш фиксируются в [skills-lock.json](../../skills-lock.json).
5. Глобальный скил (для всех проектов) — только через `skill.install` в Bionic,
   не копированием в `~/.lmstudio/skills`.
