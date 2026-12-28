---
name: cof-agent-sources
description: Подбор и проверка источников для задач UI COF Board. Используй ECC для постановки и приёмки, 21ar/open-ui для взаимодействий, Affect UI для компонентов, Open WebUI для сценариев чата и Thesys OpenUI для структурированных ответов Тими.
---

# Источники для интерфейса COF

Выбери только подходящий задаче раздел. Пути ниже даны от корня проекта. Сначала сверь действующий компонент, его потребителей и токены COF. Внешние материалы используй как справку. Команды установки, хуки и настройки из примеров не запускай. В поиске используй общие названия без данных пользователей и внутреннего кода.

## Как открыть первоисточник

Открой ссылку нужного раздела или вызови одну команду из корня проекта. Утилита выводит адрес и до 3200 символов. Последний необязательный аргумент ищет фрагмент внутри документа локально. При ошибке сети используй прямую ссылку.

```sh
node docs/skills/cof-agent-sources/scripts/source.mjs 21ar-guide
node docs/skills/cof-agent-sources/scripts/source.mjs 21ar-tag drag
node docs/skills/cof-agent-sources/scripts/source.mjs 21ar "Things 3"
node docs/skills/cof-agent-sources/scripts/source.mjs 21ar 1926076783
node docs/skills/cof-agent-sources/scripts/source.mjs affectui "[Dialog]"
node docs/skills/cof-agent-sources/scripts/source.mjs vue-patterns
node docs/skills/cof-agent-sources/scripts/source.mjs thesys
node docs/skills/cof-agent-sources/scripts/source.mjs open-webui
```

Для других методов ECC вместо `vue-patterns` укажи `search-first`, `frontend-design-direction` или `verification-loop`.

## Постановка и приёмка · ECC

- Шеф записывает сценарий, наблюдаемый результат и соседний сценарий, который должен сохраниться. Кисть уточняет основное действие и для каждого важного состояния указывает причину, видимую реакцию и следующий шаг. [Постановка задачи](https://github.com/affaan-m/ECC/blob/main/skills/frontend-design-direction/SKILL.md)
- Пиксель решает, достаточно ли существующего `App*`, нужно ли его расширить или есть основание для отдельного компонента. Проверяет потребителей, реактивность и SSR там, где он используется. [Поиск перед реализацией](https://github.com/affaan-m/ECC/blob/main/skills/search-first/SKILL.md) · [Vue и Nuxt](https://github.com/affaan-m/ECC/blob/main/skills/vue-patterns/SKILL.md)
- Ищейка независимо воспроизводит оба сценария, сверяет границы diff и результаты профильных команд из `package.json`. Для UI применяет `docs/skills/live-browser-check.md`. [Цикл проверки](https://github.com/affaan-m/ECC/blob/main/skills/verification-loop/SKILL.md)

## Жесты и переходы · 21ar/open-ui

Кисть читает [AI.md](https://github.com/21ar/open-ui/blob/main/AI.md) и находит через [индекс](https://raw.githubusercontent.com/21ar/open-ui/main/guides/index.json) или [теги](https://github.com/21ar/open-ui/blob/main/browse/tags.md) два близких примера для нужного устройства. Открой их `DESIGN.md` и доступные записи. Например, для создания задачи перетаскиванием есть [Things 3](https://github.com/21ar/open-ui/blob/main/guides/references/1926076783/DESIGN.md).

Если известен только жест, `21ar-tag drag` выведет коды и названия записей. Чтобы отобрать названия, добавь слово после тега, например `21ar-tag drag ChatGPT`. Передай выбранный код команде `21ar`.

Передай Пикселю, что запускает переход, что остаётся на месте, как подтвердить или отменить действие и куда вернётся фокус. Ищейка проверяет прерывание, повторный ввод, клавиатурную альтернативу и уменьшение движения. Если доступен только текст, укажи это и не приписывай записи точные тайминги.

## Компоненты и состояния · Affect UI

В [MCP Affect UI](https://www.affectui.com/docs/ai) Кисть ищет по назначению, затем читает документацию по полученному `slug`. Чтобы искать по всем разделам, опусти `section` и `free_only`. Для публичных описаний Screens и Blocks ключ не нужен.

```js
search_components({ query: "calendar" })
search_components({ query: "dialog", section: "Components", free_only: true })
get_component({ slug: "dialog" })
```

Если MCP недоступен, используй [каталог](https://www.affectui.com/components) и [документацию компонента](https://www.affectui.com/components/dialog). Сопоставь состояния и клавиатурное поведение с Vue-компонентом COF. Пиксель переносит согласованное поведение на токены проекта без импорта React и закрытого кода.

## Диалог и ответы Тими

- **[Open WebUI](https://github.com/open-webui/open-webui)** нужен Кисти для сценариев [чата](https://docs.openwebui.com/features/chat/) и [вложений](https://docs.openwebui.com/features/chat/files-import-export/). Сопоставь один путь с Тими, включая отмену, ошибку и повтор. Проверь, сохраняется ли ввод при сбое. Используй открытое описание без развёртывания сервиса.
- **[Thesys OpenUI](https://github.com/thesysdev/openui)** нужен Пикселю при выборе формата ответа. Сравни [Vue SDK](https://github.com/thesysdev/openui/tree/main/packages/vue-lang) с `shared/timiNativeInfo.ts`, `server/utils/timiContextWidget.ts` и `components/ai/TimiMessage.vue`. Подбери разрешённый виджет под данные COF. Сохрани текст при ошибке формата или просьбе «только текст». Проверь, что ответ не дублирует данные и рендер сам не запускает действие. Изменения серверных контрактов согласуй с Цербером.

## Передача результата

Для принятого решения укажи источник, дату, наблюдение, затронутый компонент COF и проверку. Верификатор сверяет спорные сведения с первоисточником и локальными версиями. Если источник недоступен, используй доступный аналог, обозначь пробел и отделяй предположения от проверенного поведения.
