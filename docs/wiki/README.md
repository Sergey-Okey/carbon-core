# Вики проекта

Справочное знание о проекте: как он устроен, как запускается, где что лежит.
Правила поведения агента — не здесь, а в [../rules/](../rules/README.md).

## Что читать

Содержимое `repowiki/` — сгенерированный снимок исходников, а не гарантия
актуальности текущей ветки. Для запуска используйте
[корневой README](../../README.md), для версий — `package-lock.json`, для
маршрутов и конфигурации — текущие `nuxt.config.ts` и `server/api/`.
При расхождениях приоритет у исходников; машинный снимок нужно перегенерировать.

| Документ | О чём | Когда открывать |
|---|---|---|
| [repowiki/content/Architecture Overview.md](repowiki/content/Architecture%20Overview.md) | общая архитектура: слои, потоки данных, маршруты | первый заход в незнакомую часть проекта |
| [repowiki/content/Getting Started.md](repowiki/content/Getting%20Started.md) | локальный запуск, база, окружение | историческая справка; актуальные команды — в корневом README |
| [repowiki/content/Frontend%20Architecture/Frontend%20Architecture.md](repowiki/content/Frontend%20Architecture/Frontend%20Architecture.md) | app shell, роутинг, сторы, поверхности | правка фронтенда вне знакомой зоны |
| [mobile.md](mobile.md) | мобильный клиент COF (Expo/React Native) и ссылка на его вики | задача про мобильную версию |
| [nuxt-dev-rules/README.md](nuxt-dev-rules/README.md) | исторический свод правил Nuxt (state, async, performance, БД) | нужен аспект, которого ещё нет в каноне |

## Как пополнять

- Новый разбор архитектуры или гайд — новый файл в `docs/wiki/`, строка в таблице выше.
- Машинный срез из кода (wiki, DESIGN.md) перегенерируется скилами из
  [../skills/README.md](../skills/README.md), руками не правится. Карточки модулей
  (`repowiki/knowledge/`) не хранятся в репозитории — их собирает плагин Repo Wiki
  по запросу, когда нужна карта «файл → модуль».
- Правило, а не описание — в канон [../rules/](../rules/README.md), не сюда.
