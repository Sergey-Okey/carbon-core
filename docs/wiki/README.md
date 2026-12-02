# Вики проекта

Справочное знание о проекте: как он устроен, как запускается, где что лежит.
Правила поведения агента — не здесь, а в [../rules/](../rules/README.md).

## Что читать

| Документ | О чём | Когда открывать |
|---|---|---|
| [repowiki/content/Architecture Overview.md](repowiki/content/Architecture%20Overview.md) | общая архитектура: слои, потоки данных, маршруты | первый заход в незнакомую часть проекта |
| [repowiki/content/Getting Started.md](repowiki/content/Getting%20Started.md) | локальный запуск, база, окружение | поднять проект с нуля |
| [repowiki/content/Frontend%20Architecture/Frontend%20Architecture.md](repowiki/content/Frontend%20Architecture/Frontend%20Architecture.md) | app shell, роутинг, сторы, поверхности | правка фронтенда вне знакомой зоны |
| [repowiki/knowledge/_index.yaml](repowiki/knowledge/_index.yaml) | модульная карта: 11 модулей с `scope` (какие файлы входят) | ищешь, в каком модуле живёт файл |
| [mobile.md](mobile.md) | мобильный клиент COF (Expo/React Native) и ссылка на его вики | задача про мобильную версию |
| [nuxt-dev-rules/README.md](nuxt-dev-rules/README.md) | исторический свод правил Nuxt (state, async, performance, БД) | нужен аспект, которого ещё нет в каноне |

## Модульная карта (`repowiki/knowledge`)

Каждый модуль — папка с `_module.yaml` (границы и `scope`), `overview.md`,
`architecture_design.md`, `coding_conventions.md`, `tech_stack.md`:

- Carbon Core — Nuxt Full-Stack Application (корень)
- Nuxt App Shell & Routing Entry
- H3_Nitro Server API Surface (+ Sync & Health API Endpoints)
- Shared Application State & Composable Services
- Shared Types & Utility Library
- Application Test Suite (Unit, Contract & Visual E2E)
- Build, Deploy & Agent Tooling Scripts
- Production Deployment & Server Hardening
- Project Documentation & Agent Playbooks
- Carbon Core Design System — SCSS Tokens, Mixins & Glass Surfaces
- Logging System, npm Dependency Management, Runtime Config + `.env`, Error Pages

## Как пополнять

- Новый разбор архитектуры или гайд — новый файл в `docs/wiki/`, строка в таблице выше.
- Машинный срез из кода (wiki, DESIGN.md) перегенерируется скилами из
  [../skills/README.md](../skills/README.md), руками не правится.
- Правило, а не описание — в канон [../rules/](../rules/README.md), не сюда.
