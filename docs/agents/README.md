# Агентская команда COF

## Источники истины

- `docs/agents/registry.json` — роли, зоны, навыки, инструменты и рубрики.
- `docs/agents/bodies/<id>.md` — инструкции ролей.
- `AGENTS.md` — принципы, процесс, остановки и состав команды.
- `docs/skills/` — проектные skills и карта доступных внешних skills.

Карточки собираются существующим генератором проекта. Не редактируй `.zcode/agents` вручную.

## Состав

Команда содержит 15 ролей. Четыре роли объединены, чтобы убрать дублирование: `vitrazh` → `brush`, `quality` → `hound`, `trainer` → `hr`; `revizor` исключён, его проверяемые критерии включены в рубрики Шефа и HR.

## Рабочая модель

1. Шеф выбирает одного владельца задачи.
2. Кисть формирует UX/UI-решение для заметных изменений интерфейса.
3. Пиксель реализует согласованную спецификацию.
4. Ищейка независимо проверяет результат и выдаёт вердикт.
5. Специалисты backend/security/data/ops подключаются только при затрагивании их зоны.

## Установка в DeepSeek Harness

Пресеты ролей распространяются как bundle `tools/dsh-carbon-core-agents/`:

```bash
npm run agents:dsh:presets       # пересобрать docs/agents/dsh/presets.patch.yml из registry.json
npm run agents:dsh:bundle        # перенести патч в bundle
npm run agents:dsh:bundle:check  # проверить, что bundle не разошёлся с реестром
```

Установка и обновление: **Plugins → Add plugin** → каталог `tools/dsh-carbon-core-agents`. Профильный `cordis.patch.yml` руками не правь: bundle и профильный патч объявляют одни и те же `preset-<id>`, дубль ломает загрузку деклараций. По той же причине `agents:dsh:presets:write` для этого профиля не используется. Bundle ссылается на каталог в рабочей копии, поэтому при переносе проекта его нужно переустановить.

## Проверка карточек

```bash
npm run agents:cards
npm run agents:cards:write
npm run agents:cards:check
```
