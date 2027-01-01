# Аспект 08: безопасность и GDPR

Безопасность — режим, а не раздел. Каждая правка в `server/`, `middleware/`, auth, платежах, общих досках идёт через OWASP Top 10:2025 и GDPR.

## Ориентир: OWASP Top 10:2025

| # | Категория | Что проверять |
|---|---|---|
| A01 | Broken Access Control | проверка владения на каждой мутации, CORS, IDOR, SSRF; на общих досках — контроль на каждую запись |
| A02 | Security Misconfiguration | дефолтные аккаунты, verbose-ошибки, security headers, CSP, origin-guard, session-guard |
| A03 | Software Supply Chain Failures | зависимости, lock-файлы, CI/CD, артефакты; новая зависимость — только с согласия владельца |
| A04 | Cryptographic Failures | шифрование чувствительного, хранение паролей, TLS |
| A05 | Injection | параметризованные SQL-запросы, XSS: `v-html` с пользовательским текстом запрещён |
| A06 | Insecure Design | threat modeling, контроли по дизайну, а не по факту инцидента |
| A07 | Authentication Failures | OAuth, пароли, сессии, `session_version` |
| A08 | Data Integrity Failures | границы доверия, целостность данных и артефактов |
| A09 | Logging & Alerting Failures | логи без алертов бесполезны; мониторинг `/api/health` |
| A10 | Mishandling of Exceptional Conditions | fail-closed, необработанные ошибки, логические сбои |

## Жёсткие правила

- **IP клиента — только `server/utils/clientIp.ts`.** `getRequestIP(event, { xForwardedFor: true })` запрещён: значение подставляет клиент, вместе с ним обнуляются все лимиты. Явный режим nginx/cloudflare не доверяет публичному TCP-пиру; `CF-Connecting-IP` обрабатывает nginx realip с проверенным списком адресов Cloudflare, Nitro читает только перезаписанные `X-Real-IP`/последний XFF от приватного пира.
- **Лимиты.** Новый эндпоинт — `enforceRateLimit(event, scope, limit, windowMs)` из `server/utils/rateLimit.ts`. Дорогие операции (БД, LLM, почта) — отдельный scope. `RATE_LIMIT_REALTIME_PER_MIN` ниже ~2500 нельзя: доска опрашивается каждые 250–750 мс, курсор уходит каждые 32 мс.
- **Размер тела.** API 1 МиБ, `/api/sync` и `/api/backup*` 8 МиБ. Меняешь — правь `client_max_body_size` в `deploy/nginx/cof-board.com.conf`.
- **Origin.** Мутации `/api/**` проходят через `server/middleware/03-origin-guard.ts`. Отсутствие `Origin`/`Referer` допустимо для запросов без cookies (серверные платёжные колбэки, bearer). Cookie-аутентифицированные browser-записи требуют валидный origin/referer; явный `Origin: null` отклоняется. Production CORS не включает localhost автоматически; только веб-приложение и явно настроенные origin.
- **Сессии.** Отзыв через `session_version` в `cof_users`. Смена пароля и `POST /api/auth/logout-all` поднимают счётчик, `server/middleware/04-session-guard.ts` гасит старые куки. Проверка актуальности fail-closed; refresh/handoff не повышают версию отозванного токена. Cookie и bearer имеют подписанный срок и назначение. Только высокочастотные отправки позиции/присутствия используют кэш 60 секунд.
- **CSP.** В `nuxt.config.ts`, по умолчанию report-only; `NUXT_SECURITY_CSP_ENFORCE=1` включает блокировку. Wildcard запрещён.
- **Секреты.** Только `.env`, он не коммитится. Секрет в диффе — остановка ([10-workflow.md](10-workflow.md)).
- **Проверки на сервере.** Валидация и санитизация входа, проверка владения перед мутацией, ответ без внутренних деталей. Ответу клиента не доверяем.
- **Turnstile** проверяется на сервере (`server/utils/turnstile.ts`), письма — через `server/utils/smtp.ts`.

## GDPR

Проект обрабатывает персональные данные. Regulation 2016/679 действует с 25.05.2018.

- **Согласие** — явное affirmative action. Молчание, предзаполненный чекбокс, «продолжая пользоваться» — не согласие.
- **Аналитика** включается только после «Разрешить аналитику» в баннере или на `/privacy#analytics`. Для ключа `cof-analytics-consent` действует версия `granted-v2`. Старое разрешение требует повторного выбора. До согласия нет загрузки скрипта, запросов к `mc.yandex.ru`, установки cookie Метрики, `preconnect` и `dns-prefetch` на хост счётчика.
- **«Без аналитики» и «Отключить аналитику»** сохраняют `denied`, останавливают счётчик и удаляют доступные сайту cookie Метрики и локальные отметки воронки. Удаление уже принятых Яндексом данных не обещаем.
- **Прозрачность.** `pages/privacy.vue` описывает просмотры и события воронки. Вебвизор, карта кликов и отслеживание ссылок отключены. Исключаем URL с токенами.
- **Права субъекта.** Доступ, исправление, удаление, переносимость. Фича затрагивает эти права — проверка безопасности до правки.

## Гейт

Правка `server/`, `middleware/`, auth, платежей, общих досок, больше трёх файлов или пуш в `stable` — разработчик запускает `npm run test:security`, `npm run test:attack`, `npm run load:check` и выдаёт ЗЕЛЕНО / НЕ ЗЕЛЕНО / NOT-RUN. Нагрузка — только против `127.0.0.1:3005`.
