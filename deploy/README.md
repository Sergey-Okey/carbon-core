# Deploy cof-board.com

> Текущий VPS: [настройка production-автодеплоя](PRODUCTION-AUTODEPLOY.md). Ниже архивная инструкция для прежнего сервера; её команды установки не применять на текущем VPS.

VPS: `ubuntuuser@195.209.213.16`  
App path: `/var/www/cof-board/app`  
Service: `cof-board.service`  
Webhook: `cof-board-webhook.service`

## Git deploy (основной способ)

После каждого `git push` в ветку `stable` сайт обновляется автоматически через GitHub webhook.

### Первичная настройка сервера

```bash
ssh -i privatekey-1103714.pem ubuntuuser@195.209.213.16
sudo bash /var/www/cof-board/app/deploy/setup-server-git.sh
```

### Ручной деплой с сервера

```bash
sudo bash /var/www/cof-board/app/deploy/deploy-from-git.sh
```

Лог: `/var/log/cof-board-deploy.log`

На VPS (≈2 ГБ RAM) деплой сам включает swap, на время `nuxt build` останавливает `warp-svc`,
ставит `NODE_OPTIONS=--max-old-space-size=1536` и нормализует CRLF в shell-скриптах.
Webhook тоже прогоняет скрипт через LF-нормализацию, чтобы Windows-checkout не ломал `pipefail`.

### GitHub webhook

1. Repo → Settings → Webhooks → Add webhook
2. Payload URL: `https://cof-board.com/git-deploy`
3. Content type: `application/json`
4. Secret: значение из `/var/www/cof-board/.webhook-secret` на сервере
5. Events: **Just the push event**
6. Active: yes

Пуш в ветку `stable` запускает `git pull → npm ci → npm run build → restart`.

## DNS (SpaceWeb)

| Тип | Имя | Значение |
|-----|-----|----------|
| A | `@` | `195.209.213.16` |
| A | `www` | `195.209.213.16` |

## SSL

```bash
sudo bash /var/www/cof-board/app/deploy/remote-ssl.sh
```

## SMTP (smtp.bz)

Секреты продакшена живут **только** в `/var/www/cof-board/.env` на VPS.
Шаблон без секретов: `deploy/.env.production.example`. Файл `.env.production` в git не коммитить.

В `/var/www/cof-board/.env`:

```
NUXT_SMTP_HOST=connect.smtp.bz
NUXT_SMTP_PORT=2525
NUXT_SMTP_USER=...
NUXT_SMTP_PASSWORD=...
NUXT_SMTP_FROM="Core of Life <no-reply@cof-board.com>"
# Prefer API when outbound SMTP to smtp.bz is blocked/refused on the VPS:
NUXT_SMTP_API_KEY=...
NUXT_SMTP_API_URL=https://api.smtp.bz/v1/smtp/send
```

API-ключ — в кабинете smtp.bz → «Мой профиль». Если задан `NUXT_SMTP_API_KEY`, письма идут по HTTPS.

Капча (Cloudflare Turnstile) включается только при обоих ключах:

```
NUXT_PUBLIC_TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
NUXT_TURNSTILE_SECRET_KEY=...
```

Нет хотя бы одного — капча молча выключена, и регистрация со входом идут без
проверки на бота (в логах на старте будет `[turnstile] капча выключена: не заданы …`).
Проверка после деплоя: `curl -s https://cof-board.com/api/health | grep turnstileSiteKey` —
ключ должен быть непустым. Где взять ключи — https://developers.cloudflare.com/turnstile/get-started/

После изменения `.env`: `sudo systemctl restart cof-board`

## Shared boards (совместные доски)

На старте Nitro сам создаёт таблицы `cof_shared_boards` / `cof_shared_board_members`
(плагин `server/plugins/00-ensure-schema.ts`), если `DATABASE_URL` / `NUXT_DATABASE_URL`
указывает на живой PostgreSQL. Health: `GET /api/health` → `sharedBoards: true`.

**Production DB живёт на VPS**, не на машине разработчика. На сервере уже стоит
system PostgreSQL (`127.0.0.1:5432`) и Docker Engine. Опциональный compose:
`deploy/docker-compose.postgres.yml` (не поднимайте его поверх занятого 5432).

Локальный Docker для разработки не обязателен.

## Агент на VPS: Cloudflare Workers AI


Рабочий путь — **Workers AI** (OpenAI-совместимый чат): свой пул моделей с дневным
бесплатным лимитом 10 000 neurons.

Модель выбрана замером на реальном промпте агента: `@cf/qwen/qwen3-30b-a3b-fp8` даёт
3–12 с и корректные операции во всех проверенных сценариях. Gemma 4 отвечала верно,
но 15–31 с — не укладывалась в таймаут. `@cf/openai/gpt-oss-20b` возвращает пустой
`content`, `@cf/deepseek-ai/deepseek-v4-flash-0731` недоступен на Workers Free.
Запасные по скорости: `@cf/mistralai/mistral-small-3.1-24b-instruct`,
`@cf/meta/llama-3.3-70b-instruct-fp8-fast`.

1. User API Token Cloudflare с правом Workers AI.
2. В `/var/www/cof-board/.env`:

```
AI_MODEL=@cf/qwen/qwen3-30b-a3b-fp8
AI_MODEL_PLAN=@cf/openai/gpt-oss-120b
AI_API_KEY=<Cloudflare User API Token>
AI_BASE_URL=https://api.cloudflare.com/client/v4/accounts/<account_id>/ai/v1
AI_TIMEOUT_MS=30000
AI_RATE_LIMIT_GUEST=5
AI_RATE_LIMIT_USER=20
```

3. `sudo systemctl restart cof-board`

`AI_BASE_URL` задаёт endpoint, `AI_MODEL` — модель ответов, `AI_MODEL_PLAN` — модель для длинных планов (у `gpt-oss-120b` больше контекст). `OPENAI_*` остаются запасным алиасом: server/utils/aiConfig.ts читает `AI_*`, затем `OPENAI_*`.

## Защита от нагрузки и атак

Прод теперь прикрыт с двух сторон: nginx режет флуд до Node, systemd не даёт одному
процессу выесть всю машину.

Ставится одной командой с сервера:

```bash
sudo bash /var/www/cof-board/app/deploy/harden-server.sh
```

Скрипт делает бэкап текущих конфигов в `/root/cof-backup-<таймстамп>/`, раскладывает
новые, ставит `fail2ban` (если его ещё нет) и drop-in для systemd. Перед каждым
`reload nginx` он прогоняет `nginx -t`; если конфиг не собрался — откатывает всё из
бэкапа и выходит с ошибкой, не оставляя сайт без nginx. В конце — health-check
`/api/health` до 60 секунд. Если приложение не поднялось, drop-in откатывается сам,
nginx остаётся новым.

Что внутри:

| Файл | Куда ставится | Зачем |
|---|---|---|
| `deploy/nginx/cof-board.com.conf` | `/etc/nginx/sites-available/cof-board.com` | сжатие, лимиты, таймауты, перезапись XFF, редирект www → apex, `server_tokens off`, блокировка скрытых/чувствительных путей (404) |
| `deploy/nginx/conf.d/cof-limits.conf` | `/etc/nginx/conf.d/` | зоны `limit_req`/`limit_conn`, map для SSE/WS, формат лога с таймингами |
| `deploy/nginx/conf.d/cof-cloudflare-realip.conf` | `/etc/nginx/conf.d/` | заготовка под Cloudflare, по умолчанию закомментирована |
| `deploy/nginx/snippets/cof-security-headers.conf` | `/etc/nginx/snippets/` | HSTS, nosniff, CSP и прочие заголовки — один источник для apex и www |
| `deploy/fail2ban/filter.d/cof-board.conf` | `/etc/fail2ban/filter.d/` | 429/403/401 и сканеры по скрытым путям, админ-панелям, дампам и бэкапам |
| `deploy/fail2ban/jail.local` | `/etc/fail2ban/` | джейлы `cof-board` (20 за 10 минут) и `sshd` (4 попытки) |
| `deploy/systemd/cof-board.service.d/10-hardening.conf` | `/etc/systemd/system/cof-board.service.d/` | лимиты памяти, CPU и песочница |
| `deploy/cloudflare/README.md` | никуда, это инструкция | пошаговое включение Cloudflare без потери реальных IP |

Главное, что поменялось в поведении: `proxy_set_header X-Forwarded-For $remote_addr`
вместо `$proxy_add_x_forwarded_for`. Раньше клиент мог подставить свой левый IP в
цепочку, а приложение (`server/utils/rateLimit.ts`, `server/utils/turnstile.ts`) берёт
именно левое значение `X-Forwarded-For`. Теперь заголовок всегда перезаписывается тем,
что nginx увидел сам. `client_max_body_size` спущен с 20m до 1m, исключения — 8m на
`/api/backup` и `/api/sync`, там снапшоты и правда крупные.

Лимиты: 20 r/s на `/`, 60 r/s на `/api/`, 1 r/s на `/api/auth/`, 1 r/m на `/git-deploy`,
`limit_conn` 40 на IP. Ниже 30 соединений на IP опускать нельзя — SSE
`/api/boards/*/live` держит по долгому соединению на каждую открытую доску.

После установки проверь руками:

```bash
systemd-analyze security cof-board | tail -3
curl -sI https://cof-board.com | grep -Ei 'content-security|strict-transport|x-frame'
curl -s -o /dev/null -w '%{http_code}\n' https://cof-board.com/.env          # должно быть 404
curl -s -o /dev/null -w '%{http_code}\n' https://cof-board.com/.git/HEAD    # должно быть 404
curl -sI -H 'Accept-Encoding: gzip' https://cof-board.com/_nuxt/ | grep -Ei 'content-encoding|vary'
sudo fail2ban-regex /var/log/nginx/access.log /etc/fail2ban/filter.d/cof-board.conf
sudo fail2ban-client status cof-board
```

Последняя проверка — сжатие ассетов. Если `content-encoding` пуст, смотри
`gzip off;` в `location ^~ /_nuxt/`: он там однажды уже стоял, и страница
отдавала 962 КиБ несжатого кода. Симптом — Performance 26/100 на мобильном
профиле Lighthouse при живом `gzip on;` в server-блоке.

Известное расхождение закрыто 2026-10-12: раньше на проде `location ^~ /_nuxt/`
отдавал ассеты прямо с диска (`alias`), а в файле из репозитория тот же путь шёл
через `proxy_pass` на Node. Теперь вариант с диска зафиксирован в репозитории
вместе с сжатием, лимитами и security-сниппетом, и конфиг из репозитория
установлен на сервер целиком: `cof-board.com.conf`, `conf.d/cof-limits.conf`,
`conf.d/cof-cloudflare-realip.conf`, `snippets/cof-security-headers.conf`.

Порядок установки — с бэкапом и проверкой синтаксиса, без reload при ошибке:

```bash
sudo cp -a /etc/nginx/sites-available/cof-board.com /root/nginx-backup-$(date +%F)/
sudo install -m 644 cof-board.com.conf /etc/nginx/sites-available/cof-board.com
sudo install -m 644 conf.d/*.conf /etc/nginx/conf.d/
sudo install -m 644 snippets/*.conf /etc/nginx/snippets/
sudo nginx -t && sudo systemctl reload nginx
```

После установки в консоли браузера не должно быть CSP-нарушений. Внешние хосты
в политике — только Turnstile (`challenges.cloudflare.com`); новые сторонние
источники добавляй в CSP осознанно, вместе с этим README.

И открой доску в двух вкладках: SSE должен жить дольше 90 секунд. Если стрим рвётся —
смотри `proxy_read_timeout` в `location ^~ /api/boards/`, там стоит час.

Откат:

```bash
sudo cp -a /root/cof-backup-<таймстамп>/etc/nginx/. /etc/nginx/
sudo nginx -t && sudo systemctl reload nginx
sudo rm -f /etc/systemd/system/cof-board.service.d/10-hardening.conf
sudo systemctl daemon-reload && sudo systemctl restart cof-board
```

Cloudflare перед сайтом включается по шагам из `deploy/cloudflare/README.md`. Коротко:
переключить DNS на проксирование, поставить Full (strict), раскомментировать
`deploy/nginx/conf.d/cof-cloudflare-realip.conf` и добавить в `.env` строку
`TRUSTED_PROXY=cloudflare` с последующим `sudo systemctl restart cof-board`. Без realip
`$remote_addr` станет адресом Cloudflare, и лимиты nginx начнут считать всех посетителей
одним IP. Приложение определяет клиента из `X-Real-IP` или последнего хопа `X-Forwarded-For` (`server/utils/clientIp.ts`), и только для локального/приватного пира. Сырой `CF-Connecting-IP` не используется Nitro: Cloudflare realip и очистка заголовков в nginx обязательны. Не пропускай в
инструкции раздел «Как не сломать определение IP».

## Журналирование и доступ к PostgreSQL

`deploy/postgres/harden-postgres.sh` — идемпотентный скрипт для прода. Он убирает из
`pg_hba.conf` три недостижимые строки `cof cof ... md5` (их перекрывают общие правила
`scram-sha-256`, стоящие выше) и включает управляемое логирование в `postgresql.conf`:
`log_connections`, `log_disconnections`, `log_line_prefix` с `%h`,
`log_statement = 'ddl'`, `log_min_duration_statement = 1000`.

`log_statement = 'all'` не ставится намеренно: доска шлёт мелкие запросы (курсор —
примерно каждые 32 мс, поллинг — 250–750 мс), и на 2 ГБ RAM журнал съел бы диск за сутки.

Применение (нужен root, каталог кластера скрипт находит сам, версия не захардкожена):

```bash
sudo bash deploy/postgres/harden-postgres.sh
```

Применяется только `reload` (SIGHUP) — `restart` разорвал бы живые соединения
`cof-board`. Перед reload скрипт проверяет `pg_hba_file_rules` на строки с ошибками,
после — `show log_connections` и `curl -fsS http://127.0.0.1:3000/api/health`
(в ответе `database.reachable: true`). Если приложение перестало видеть базу, оба
конфига откатываются из `/root/cof-pg-backup-<таймстамп>/`, делается reload и скрипт
выходит с кодом 1.

Проверить:

```bash
sudo -u postgres psql -c "show log_connections; show log_statement; show log_min_duration_statement;"
sudo journalctl -u postgresql -n 50 --no-pager | grep -i 'connection authorized'
sudo grep -i 'duration:' /var/log/postgresql/postgresql-16-main.log | tail
```

Откат (бэкап и готовые команды скрипт печатает в отчёте, они же лежат в
`ROLLBACK.txt` внутри бэкапа):

```bash
sudo cp -a /root/cof-pg-backup-<таймстамп>/postgresql.conf /etc/postgresql/16/main/postgresql.conf
sudo cp -a /root/cof-pg-backup-<таймстамп>/pg_hba.conf /etc/postgresql/16/main/pg_hba.conf
sudo pg_ctlcluster 16 main reload
```

Подробности: `deploy/postgres/README.md`.

## Резервные копии базы

База `cof` живёт в единственном экземпляре на том же VPS, что и приложение: 10 аккаунтов,
11 снапшотов, 11 МБ. Один `DROP TABLE`, один кривой апдейт, один мёртвый диск — и данные
уезжают вместе с машиной. Дамп раз в сутки закрывает первые два случая. От смерти VPS
спасает только копия на другом хосте, поэтому выгрузка наружу — не украшение, а вторая
половина задачи.

Пароль базы скриптам не нужен: всё идёт через `sudo -u postgres` по unix-сокету, секретов
в файлах нет. Хеши паролей ролей попадают в `globals-*.sql`, поэтому он, как и сам дамп,
лежит под 600 и владельцем root.

### Установка

```bash
sudo bash /var/www/cof-board/app/deploy/install-db-backup.sh
```

Скрипт идемпотентный. Дампер уезжает в `/usr/local/bin/cof-db-backup` (750, root:root), а не
в дерево приложения: `git reset --hard` при деплое не должен трогать резервное копирование.
Дальше ставится `/etc/cron.d/cof-db-backup`, создаётся `/etc/default/cof-db-backup` (если
файла ещё нет), сразу снимается первый дамп и печатается отчёт: путь, размер, права,
результат `pg_restore --list`, содержимое каталога, свободное место, состояние cron.
Предыдущие версии поставленных файлов сохраняются в `/root/cof-backup-<таймстамп>/`.

| Что | Где | Зачем |
|---|---|---|
| дампер | `/usr/local/bin/cof-db-backup` | `pg_dump --format=custom --compress=9`, проверка, выгрузка, ротация |
| расписание | `/etc/cron.d/cof-db-backup` | `20 3 * * * root /usr/local/bin/cof-db-backup` плюс `MAILTO=""` |
| настройки | `/etc/default/cof-db-backup` | каталог, срок хранения, пороги, команда выгрузки |
| копии | `/var/backups/cof/cof-<таймстамп>.dump` | сама база, 600, root |
| роли | `/var/backups/cof/globals-<таймстамп>.sql` | роль `cof` и хеш её пароля |
| лог | `/var/log/cof-db-backup.log` | таймстампы, размер дампа, результат проверки, выгрузка |

Внутри дампера: `flock` (два запуска не наложатся), проверка свободного места до дампа
(меньше `BACKUP_MIN_FREE_MB`, по умолчанию 500 МБ — не начинаем и ругаемся), проверка
целостности сразу после дампа (проверка TOC через `pg_restore --list` и полного чтения
архива через `pg_restore --exit-on-error --file=/dev/null`, без подключения к БД; при ошибке
новый файл удаляется, код 1). Эта проверка не заменяет восстановление в изолированную
тестовую БД и сравнение контрольной суммы после внешнего переноса.
Ротация по возрасту (`BACKUP_KEEP_DAYS`, 14 дней) и потолок объёма каталога
(`BACKUP_MAX_TOTAL_MB`, 2048 МБ) запускаются только после полного локального комплекта
и успешной настроенной выгрузки. При сбое старые точки восстановления сохраняются;
необходимо устранить причину до следующего запуска и проверить свободное место.
Битый или недописанный дамп удаляет также `trap`, если `pg_dump` умер посередине.

Коды выхода: `0` — всё хорошо, `1` — бэкап неполный (нет места, упал `pg_dump`, не прошла
проверка, не снялись роли), `2` — дамп снят и проверен, но выгрузка наружу не прошла.
Локальная копия при коде 2 остаётся на месте.

### Как проверить, что работает

```bash
sudo /usr/local/bin/cof-db-backup          # прогнать руками
sudo tail -30 /var/log/cof-db-backup.log   # таймстампы, размер дампа, результат проверки
sudo ls -lh /var/backups/cof               # дамп и globals: 600, владелец root
sudo cat /etc/cron.d/cof-db-backup         # строка 20 3 * * * root /usr/local/bin/cof-db-backup
sudo systemctl is-active cron              # расписанию нужно, чтобы cron был жив
```

Второй запуск в тот же момент ничего не делает: дампер упирается в `flock` и пишет в лог,
что бэкап уже идёт.

Проверить дамп заранее, не трогая прод, — залить его в отдельную базу:

```bash
sudo -u postgres createdb -O cof cof_restore_check
sudo -u postgres pg_restore --no-owner --no-privileges --role=cof -d cof_restore_check /var/backups/cof/cof-<таймстамп>.dump
sudo -u postgres psql -d cof_restore_check -c 'select count(*) from cof_users'
sudo -u postgres dropdb cof_restore_check
```

### Выгрузка наружу

Пока строка пуста, копия лежит на том же диске, что и база. Настраивается одной строкой в
`/etc/default/cof-db-backup`. Дампер передаёт команде два аргумента: `$1` — свежий дамп,
`$2` — файл с ролями. Команда идёт через `bash -c`, ненулевой код возврата значит, что
выгрузка не прошла: дампер выйдет с кодом 2 и оставит локальную копию на месте.

```bash
# rclone: S3, Backblaze B2, Яндекс.Диск, Google Drive (сначала rclone config)
BACKUP_UPLOAD_CMD='rclone copy "$1" cof-backups:db/ && rclone copy "$2" cof-backups:db/'

# scp на другую машину (ключ root без пароля, каталог на той стороне уже есть)
BACKUP_UPLOAD_CMD='scp -q "$1" "$2" backup@203.0.113.10:/srv/cof-db/'
```

После правки — `sudo /usr/local/bin/cof-db-backup` и `sudo tail -30 /var/log/cof-db-backup.log`:
в логе должно появиться «Выгрузка прошла». Проверь и с той стороны, что файл в хранилище
действительно появился.

### Как восстановить

Сначала останавливаем приложение: оно пишет в ту самую базу, которую мы переливаем.

```bash
sudo systemctl stop cof-board
```

База на месте, надо вернуть данные (обычный случай — «дропнул таблицу», кривой апдейт):

```bash
sudo -u postgres pg_restore --clean --if-exists --no-owner --no-privileges --role=cof -d cof /var/backups/cof/cof-<таймстамп>.dump
sudo systemctl start cof-board
curl -s http://127.0.0.1:3000/api/health
```

`--clean --if-exists` сначала удаляет те объекты, что есть в дампе (чего нет — пропускает),
и создаёт их заново. `--role=cof` нужен, потому что дамп снят с `--no-owner`: без него
таблицы достанутся роли `postgres`, и приложение под ролью `cof` в них не заглянет.

Чистый сервер — сначала роли из globals, потом база, потом данные:

```bash
sudo -u postgres psql -d postgres -f /var/backups/cof/globals-<таймстамп>.sql
sudo -u postgres createdb -O cof cof
sudo -u postgres pg_restore --no-owner --no-privileges --role=cof -d cof /var/backups/cof/cof-<таймстамп>.dump
sudo systemctl start cof-board
```

В globals лежит `CREATE ROLE cof` вместе с хешем пароля, так что `.env` с `DATABASE_URL`
менять не придётся. Ошибки вида «role already exists» при заливке globals на живом
сервере — норма: роли уже есть, `psql` идёт дальше.

Чего ждать не надо: что приложение восстановит данные само. На старте плагин
`server/plugins/00-ensure-schema.ts` (`ensureSchema`) создаёт недостающие таблицы, но
только схему. Строки возвращает дамп и только дамп.

### Откат установки

```bash
sudo bash /var/www/cof-board/app/deploy/install-db-backup.sh --uninstall
```

Снимает `/etc/cron.d/cof-db-backup` и `/usr/local/bin/cof-db-backup`. Копии в
`/var/backups/cof` не трогает: удали их руками, если решил, что бэкапы больше не нужны.
`/etc/default/cof-db-backup` и лог тоже остаются — мешать они не будут.

Менял `deploy/backup-db.sh` в репозитории — после `git pull` прогони установщик снова:
он переставит копию в `/usr/local/bin`, а предыдущая уедет в `/root/cof-backup-<таймстамп>/`.


### Выгрузка на Google Drive

Настроено и проверено на сервере: локальные копии живут 14 дней, каждая новая пара
файлов (дамп + роли) уезжает на Диск, в облаке копии старше 60 дней удаляются.

Что стоит на сервере:

- `rclone` из apt и remote `gdrive` в `/root/.config/rclone/rclone.conf` (права 600, только root).
- Папка на Диске: `cof-db-backups`.
- Команда выгрузки в `/etc/default/cof-db-backup`:

```bash
BACKUP_UPLOAD_CMD='rclone copy "$1" gdrive:cof-db-backups/ && rclone copy "$2" gdrive:cof-db-backups/ && (rclone delete --min-age 60d --rmdirs=false gdrive:cof-db-backups/ || true)'
```

Уборка обёрнута в `( ... || true)` намеренно: сбой чистки не должен помечать удачный
бэкап провалом. За сам бэкап отвечают только две команды `rclone copy`.

Проверка, что копии доезжают:

```bash
sudo rclone lsf --format "sp" gdrive:cof-db-backups/   # размер и имя каждого файла
sudo tail -n 20 /var/log/cof-db-backup.log            # должно быть «Выгрузка прошла»
sudo /usr/local/bin/cof-db-backup                     # прогон руками, код возврата 0
```

Две ловушки, на которых легко потерять время:

- **CRLF в файле настроек.** Если править `/etc/default/cof-db-backup` с Windows, в конец
  значения попадёт `\r`, rclone получит путь с невидимым символом, в логе появится
  `directory not found`, а бэкап пометится проваленным — хотя дамп снят и лежит локально.
  Скрипт теперь вычищает `\r` при чтении настроек, но проверять полезно:
  `file /etc/default/cof-db-backup` не должен показывать `CRLF`.
- **Где rclone ищет конфиг.** Он смотрит в `$HOME/.config/rclone`, а бэкап идёт от root,
  значит конфиг обязан лежать в `/root/.config/rclone/rclone.conf`. Конфиг, сделанный под
  другим пользователем, cron не увидит.

Если доступ отозван или протух (`invalid_grant`), авторизацию проходят заново. rclone на
сервере без браузера, поэтому нужен туннель: на своей машине открыть

```bash
ssh -N -L 53682:127.0.0.1:53682 ubuntuuser@195.209.213.16
```

затем на сервере `sudo rclone authorize "drive" --auth-no-open-browser`. Сервер напечатает
ссылку вида `http://127.0.0.1:53682/auth?state=...` — её открывают в браузере **на той же
машине, где поднят туннель**. После согласия rclone печатает токен, его вписывают в конфиг:

```bash
sudo rclone config create gdrive drive scope=drive token '<токен>'
```

Отозвать доступ к Диску можно в любой момент: https://myaccount.google.com/permissions

Что понимать про доступ: rclone получает штатный доступ к Google Drive целиком, а не только
к папке бэкапов, и токен лежит на сервере. Если это не устраивает — нужен свой OAuth-клиент
в Google Cloud с областью `drive.file`, тогда rclone видит лишь созданные им файлы.
Отдельный аккаунт или общий диск под бэкапы снижают цену ошибки.

### Retirement of unversioned workspace writes (mobile rollout)

Full snapshots without a client-acknowledged baseline cannot distinguish a
legitimate edit from an offline client's stale overwrite, even with an SQL
compare-and-swap against the row just read by the server. Never infer freshness
from the client's version, timestamp, user agent, or an earlier GET on another
request.

The default cloud write policy is **protocol 2 required**. `GET /api/sync`
continues to return the bare workspace for legacy read compatibility;
`GET /api/sync?protocol=2` returns `{ state, baseFingerprint }`. An ordinary
`POST /api/sync` (including `intent: 'reset'`) and `POST /api/backup/restore`
require the exact server-acknowledged 64-character SHA-256 `baseFingerprint`.
The existing Timi receipt protocol (`timiRequestId`, `timiBaseFingerprint`)
remains independently verified and is not an unversioned write. The signed
session identity still has to match the requested account. A missing baseline
or valid receipt protocol is rejected before mutation with HTTP 426 and
`data: { reason: 'sync-update-required', requiredProtocol: 2 }` (a malformed
proof returns 400, an outdated valid proof returns 409). Legacy reads, local
mode and the current v2 web client remain unchanged.

Staged rollout (requires release owner approval; no production setting is
changed by this source patch):

1. Ship/test the compatible mobile v2 client first against local/staging and
   verify owner-bound GET + CAS writes, reset/import/restore, offline reconnect,
   exact verified acknowledgment and conflict handling. A 426, 409, timeout
   or storage failure must retain the user's local draft, never report saved,
   never retry via a legacy snapshot, and never fetch a new baseline just to
   overwrite with the same stale snapshot.
2. If a staged server deployment must briefly support old writes, set
   `SYNC_ALLOW_LEGACY_WRITES=1` **explicitly** for that transition only. This
   re-enables the acknowledged legacy sequential-overwrite risk, including
   resets/restores; it is not a mitigation. Set a release owner/cutover date and
   tell users to update. Do not mark the risk resolved while this flag is on.
   No value other than exact `1` enables the exception; unset is safe.
3. After compatible native adoption is verified, leave the flag unset (or `0`),
   restart/redeploy all app instances using the approved release workflow, and
   verify staging/production configuration separately. Old clients retain
   read access but cannot write; local edits must be recovered from their
   retained/exported copy using the updated client and explicit reconciliation.
   Monitor aggregate 426 and storage error counts without logging snapshots or
   account identities. Validate current web/Timi/native v2 flows and stale
   legacy rejection before claiming the protection active.
4. If rollback is necessary, prefer reverting to a fixed compatible client
   while keeping the server guard. Enabling the exception or deploying an
   older unguarded server reopens the data-loss risk and requires explicit
   operator approval. Do not automatically restore historical snapshots.
