---
id: 0049
title: "Bearer-сессия для мобильного приложения и вход по email/паролю"
zone: pixel
paths:
  - server/utils/oauth.ts
  - server/api/auth/mobile-login.post.ts
  - tests/session.revocation.contract.test.mjs
  - .tasks/0049-bearer-сессия-для-мобильного-приложения-и-вход-по-email-паролю.md
forbids:
  - ослабление проверки пароля и Turnstile
  - смена формата cookie для веба
  - выдача токена без проверки аккаунта
acceptance:
  - node --experimental-strip-types --test tests/session.revocation.contract.test.mjs tests/security.contract.test.mjs
  - npm run typecheck
  - node scripts/clean-repo.mjs --check
  - npm run agents:scope
---

## Цель

Мобильное приложение входит по email и паролю и получает подписанный токен,
который сервер принимает как обычную сессию через `Authorization: Bearer`.

## Вход

Владелец: «Теперь нужно перенести наш проект на приложение» — iOS-клиенту нужен
вход без cookie-банки браузера.

Факты до правки:

- `readOAuthSession` читал только cookie `cof_auth_session`;
- веб-вход ставил cookie и не отдавал токен мобильному клиенту.

## Ограничения

- Подпись сессии та же, что у cookie, и проверяется тем же секретом.
- Turnstile и лимит попыток остаются обязательными.
- Веб-вход и cookie не меняются.

## Наблюдения

- `sessionTokenFor` собирает тот же подписанный токен, что кладётся в cookie.
- `readOAuthSession` сначала смотрит `Authorization: Bearer`, затем cookie.
- `POST /api/auth/mobile-login` проверяет пароль, версию сессии и возвращает
  `{ user, subscription, session }`.
