---
id: 0034
title: "Тими: рост лимита токенов, когда reasoning съел пустой ответ"
zone: pixel
paths:
  - server/utils/aiProvider.ts
  - server/api/ai/act.post.ts
  - tests/ai.provider.contract.test.mjs
  - .tasks/0034-тими-рост-лимита-токенов-когда-reasoning-съел-пустой-ответ.md
forbids:
  - auth, платежи, лимиты и политику доставки — не меняем
  - формат ответа модели и набор действий — без изменений
  - смена основной и резервной модели
acceptance:
  - node --experimental-strip-types --test tests/ai.provider.contract.test.mjs tests/ai.protocol.test.mjs
  - npm run typecheck
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope
---

## Цель

Если «думающая» модель потратила лимит на рассуждение и вернула пустой ответ,
Тими повторяет запрос с удвоенным лимитом, а не показывает ошибку.

## Вход

Владелец: «DeepSeek стоит? Она работает?» — проверка показала 200, но при
маленьком `max_tokens` у `deepseek-flash` приходит пустой `content` и заполненный
`reasoning_content`, то есть ответ не сломан — модели просто не хватило бюджета.

## Ограничения

- Повышение бюджета не больше 8000 токенов и не больше двух таких повторов.
- Обычный лимит поднят с 1600 до 2400, план остаётся 4000.
- Ошибки авторизации и формата не повторяются.

## Наблюдения

- `AiProviderError` получил флаг `retryWithMoreTokens`, который выставляется
  только при `finish_reason: 'length'` и пустом `content`.
- Повтор с удвоенным лимитом идёт без общей паузы, затем обычная цепочка
  резервной модели.
