# Cloudflare перед cof-board.com

Сейчас домен ходит напрямую на `195.209.213.16` — в заголовках ответа нет `cf-ray`,
значит Cloudflare не проксирует. План ниже переводит сайт за Cloudflare и, что важнее,
не ломает определение IP клиента: без этого шага все лимиты в приложении начнут
считать всех посетителей одним адресом Cloudflare и одна шумная сессия заблокирует вход
всем остальным.

Порядок менять нельзя: сначала DNS, потом SSL-режим, только потом лимиты и WAF.
Если включить WAF до realip — получишь баны невиновных.

---

## 1. Подготовка nginx (сделать ДО переключения DNS)

Установи edge-конфиги, если ещё не ставил:

```bash
sudo bash /var/www/cof-board/app/deploy/harden-server.sh
```

Дальше — `deploy/nginx/conf.d/cof-cloudflare-realip.conf`. По умолчанию он полностью
закомментирован и безвреден. Раскомментируй в нём `set_real_ip_from`, `real_ip_header`
и `real_ip_recursive`, потом:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Диапазоны в этом файле сняты с https://www.cloudflare.com/ips-v4 и
https://www.cloudflare.com/ips-v6. Cloudflare их периодически меняет — сверяй перед
включением:

```bash
curl -s https://www.cloudflare.com/ips-v4
curl -s https://www.cloudflare.com/ips-v6
```

Можно не копировать руками: положи ответы в файл и сгенерируй строки.

```bash
{ curl -s https://www.cloudflare.com/ips-v4; curl -s https://www.cloudflare.com/ips-v6; } \
  | sed 's/^/set_real_ip_from /; s/$/;/'
```

## 2. Переключение DNS на проксирование

В кабинете Cloudflare → DNS для `cof-board.com` и `www.cof-board.com` включи оранжевое
облако (Proxied). Записи должны вести на тот же `195.209.213.16`.

Проверка:

```bash
curl -sI https://cof-board.com | grep -i cf-ray     # cf-ray появился
dig +short cof-board.com                            # теперь IP Cloudflare, не SpaceWeb
```

Отдельно проверь, что реальный IP доехал до сервера. Это главный тест всего плана:

```bash
# подставь свой настоящий IP: он должен появиться в логе, а не 172.x.x.x Cloudflare
curl -s -o /dev/null https://cof-board.com/
sudo tail -3 /var/log/nginx/access.log
```

В первом поле лога должен быть твой IP. Если там адрес Cloudflare — realip не включился
или диапазонов не хватает.

## 3. SSL/TLS

SSL/TLS → Overview:

- режим **Full (strict)** — на сервере живой Let's Encrypt, сертификат валидный;
- **Always Use HTTPS**: On;
- **Minimum TLS Version**: TLS 1.2 (на сервере `ssl_protocols TLSv1.2 TLSv1.3`);
- **Opportunistic Encryption**: On;
- **TLS 1.3**: On.

Edge Certificates → **HSTS**: Enable, `max-age` 12 месяцев, Include subdomains, Preload.
В nginx HSTS уже отдаётся — два одинаковых заголовка браузер склеит, но если Cloudflare
вставит свой `max-age` меньше серверного, победит меньший. Поэтому ставь там то же
значение (12 месяцев), что в `deploy/nginx/snippets/cof-security-headers.conf`.

Не включай «Authenticated Origin Pulls» и «Origin Certificates», пока не убедился, что
сервер умеет клиентские сертификаты Cloudflare, — иначе Cloudflare перестанет доходить
до origin.

## 4. WAF и боты

Security → WAF → Managed Rules: включи **Cloudflare Managed Ruleset** и
**Cloudflare OWASP Core Ruleset**. Начни с OWASP в режиме **Log** на пару дней:
у SPA с JSON-POST'ами бывают ложные срабатывания, потом переключай на Block.

Security → Bots: **Bot Fight Mode** — On. Он бесплатный и не требует отдельного тарифа.
Если в Bot Fight Mode поедут собственные исходящие запросы сервера (webhook из GitHub) — добавь Cloudflare IP в исключения по пути.

Security → Settings: **Security Level** Medium, **Challenge Passage** 30 минут,
**Browser Integrity Check** On.

## 5. Rate Limiting Rules

Правила повторяют nginx-лимиты из `deploy/nginx/cof-limits.conf`: Cloudflare отсекает
флуд до origin, nginx остаётся вторым эшелоном, если трафик придёт мимо прокси.
Cloudflare считает в секундах и минутах, nginx — в r/s и r/m; значения одинаковые,
чтобы клиент получал 429 от обеих сторон, а не ровно на границе то одно, то другое.

Security → WAF → Rate limiting rules (в старом интерфейсе — Firewall → Rate Limiting).
Три правила, для всех — действие **Block** (не Challenge: API на challenge не умеет
отвечать, клиент просто зависнет):

| Правило | Условие | Лимит | Действие |
|---|---|---|---|
| `cof-root` | `http.request.uri.path eq "/"` (или весь хост без `/api`) | 20 запросов / 1 с, по IP | Block на 10 с |
| `cof-auth` | `starts_with(http.request.uri.path, "/api/auth/")` | 1 запрос / 1 с, по IP | Block на 60 с |
| `cof-webhook` | `http.request.uri.path eq "/git-deploy"` | 1 запрос / 1 мин, по IP | Block на 60 с |

Отдельное правило для статики лучше не делать: `/_nuxt/*` кэшируется на edge (см. ниже),
до origin эти запросы почти не доходят.

Если включён бесплатный план, лимит правил один и он не умеет считать по пути с такой
гибкостью — тогда оставь только `cof-auth` (это самое важное), а остальное пусть держит
nginx. Точные возможности своего плана смотри в кабинете, в этой инструкции их не угадать.

## 6. Cache Rules

Caching → Cache Rules. Кэш отдаём только заведомо статичное:

| Правило | Условие | Настройка |
|---|---|---|
| `cof-nuxt` | `starts_with(http.request.uri.path, "/_nuxt/")` | Cache Eligible, Edge TTL 1 год, Browser TTL 1 год |
| `cof-api-bypass` | `starts_with(http.request.uri.path, "/api/")` | Bypass cache |
| `cof-sse-bypass` | `starts_with(http.request.uri.path, "/api/boards/")` | Bypass cache (правило должно стоять выше `cof-api-bypass`) |
| `cof-webhook-bypass` | `http.request.uri.path eq "/git-deploy"` | Bypass cache |

Что не кэшировать никогда: `/api/*` (сессии, sync, presence), `/git-deploy` (HMAC-подпись
пересчитывается на каждой доставке), HTML-точку входа `/` — с `ssr: false` она статичная,
но её обновление ломает совместимость со старыми бандлами, дешевле отдать из origin.

SSE `/api/boards/*/live` держит долгое соединение. На бесплатных планах Cloudflare
закрывает ответ, который не отдаёт данных дольше ~100 секунд, а доска в простое может
молчать. Точный таймаут своего плана смотри в документации Cloudflare — здесь его не
угадать. **Проверь SSE после переключения**: открой доску в двух вкладках и оставь на
5 минут. Если соединение рвётся раньше — варианты: слать keep-alive комментарии из Nitro
раз в 30 секунд (правка приложения, не nginx), держать доски на отдельном
непроксированном поддомене или отключать проксирование, если collaboration важнее
Cloudflare-защиты. Это главный риск перехода, проверять до объявления победы.

## 7. Как не сломать определение IP — самое важное

Цепочка должна сложиться из трёх звеньев.

**Звено 1. nginx видит реальный IP.** Включён `set_real_ip_from` + `real_ip_header
CF-Connecting-IP` (шаг 1). Тогда `$remote_addr` — это клиент, а `limit_req`/`limit_conn`
и `fail2ban` работают по клиенту, а не по Cloudflare.

**Звено 2. nginx не пускает подделку.** В конфиге сайта стоит
`proxy_set_header X-Forwarded-For $remote_addr;` — перезапись, а не
`$proxy_add_x_forwarded_for`. Левый адрес в цепочке XFF всегда тот, что nginx определил
сам, поэтому клиент не может подставить чужой IP и подставить кого-то под бан.

**Звено 3. Приложение читает правильный адрес.** `server/utils/clientIp.ts` доверяет
заголовкам только тогда, когда запрос пришёл от локального или приватного пира, и берёт
адрес по приоритету: `x-real-ip` → **последний** хоп `x-forwarded-for`. Сырой `CF-Connecting-IP` в Nitro намеренно не читается: подлинность источника Cloudflare и перезапись заголовка обеспечивает nginx realip. Клиентский префикс цепочки не
используется вообще, поэтому подставить чужой IP и подставить кого-то под бан нельзя —
даже если nginx когда-нибудь снова начнёт дописывать XFF вместо перезаписи.

Когда Cloudflare включён, выставь в `/var/www/cof-board/.env`:

```
TRUSTED_PROXY=cloudflare
```

и перезапусти сервис: `sudo systemctl restart cof-board`. В режиме `auto` приложение
тоже определит клиента (nginx через realip кладёт его в `X-Real-IP`); явный `cloudflare` не обходит проверку приватного пира.

Без звеньев 1–2 всё ломается так: без realip nginx отдаёт приложению адрес Cloudflare —
один на всех, и `enforceRateLimit` начинает считать всех посетителей одним клиентом.
Подставить свой IP заголовком снаружи уже нельзя: приложение смотрит на адрес пира, а из
цепочки берёт только последний хоп.

**Диагностика после включения:**

```bash
# что видит nginx
sudo tail -5 /var/log/nginx/access.log

# 20 запросов подряд на auth: ожидаем часть 429, но не всё подряд.
# Если 429 прилетает уже на 2-м запросе — лимит считается по общему IP Cloudflare.
for i in $(seq 1 20); do
  curl -s -o /dev/null -w '%{http_code} ' https://cof-board.com/api/auth/session
done; echo
```

Если после переключения вход в аккаунт начал отвечать «Too many requests» без твоих
запросов — первым делом проверяй realip, а не приложение.

## 8. Откат

Ломается что-то неочевидное (SSE, webhook, Turnstile) — верни DNS в **DNS only**
(серое облако). Тогда трафик пойдёт напрямую, как сейчас, а nginx-конфиг с
`limit_req` продолжит работать. Конфиг сайта при этом не меняется: realip-файл можно
оставить закомментированным, чтобы `$remote_addr` снова стал адресом клиента.

Если Cloudflare остаётся включённым, а откатить надо только лимиты — выключи
Rate Limiting Rules в кабинете и проверь, что origin не задушен nginx'ом
(`deploy/nginx/conf.d/cof-limits.conf`).

## Чек-лист после включения

- [ ] `curl -sI https://cof-board.com | grep -i cf-ray` — заголовок есть
- [ ] в `/var/log/nginx/access.log` первым полем стоит реальный IP клиента
- [ ] `sudo fail2ban-client status cof-board` — джейл активен, баны идут по клиентским IP
- [ ] логин/регистрация/Turnstile проходят с обычной скоростью
- [ ] SSE-доска живёт дольше 100 секунд в двух вкладках
- [ ] `git push` в `stable` доходит до `/git-deploy` и деплой стартует
- [ ] `/_nuxt/*` отдаётся с `cf-cache-status: HIT` при повторной загрузке
- [ ] `curl -s https://cof-board.com/api/health` отвечает, `status` не сломан
