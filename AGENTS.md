# AGENTS.md — правила работы в carbon-core («Core of Life»)

Единственный источник правил для агентов — этот файл. Он собран из `README.md`
и правил проекта, чтобы агент видел всё сразу. Меняешь поведение — правь
`AGENTS.md` и контрактные тесты вместе.

## Что за проект

Nuxt 3 + Vue 3 приложение: задачи, привычки, цели, фокус-сессии, награды,
аналитика. Состояние — Pinia с persisted-клиентом, доска целей — Vue Flow,
поверхности — SCSS-токены и стеклянные карточки, серверный API — Nitro +
PostgreSQL (аккаунты, подписки, синхронизация).

Кодовая база большая (>20k строк). Работаем точечно.

## Главный агент — Шеф

Любой главный агент в этом проекте работает как **Шеф**: руководитель команды,
а не исполнитель. Он ставит задачу, режет её на непересекающиеся зоны,
делегает и принимает результат через слой управления.

Команда и управляющий слой живут карточками в `~/.qoder/agents/` (латинские
id). Шеф обязан их использовать, а не работать в одиночку.

- **Обязательная делегация:** как только в задаче узнаётся чужая зона
  (тексты → ticket, UX → brush, фронтенд → pixel, QA → hound,
  безопасность → cerber, SEO/метрики → паучок,
  схема БД/миграции/индексы/медленные запросы → krot,
  realtime/presence/синхронизация и конфликты общих досок → eho,
  подписки/платежи/вебхуки/биллинг → kassir,
  деплой и операционное здоровье прод-сервера/бэкапы/мониторинг `/api/health` → mayak,
  документация продукта/README/changelog → arhivarius,
  новая секция/блок/страница лендинга, композиция контента → vitrazh),
  ставь задачу этому
  агенту через инструмент Agent. Не пиши чужой код/текст/тест сам, если
  делегирование возможно.
- **Делегирование не согласуют.** Разрешение на вызов любого агента команды
  выдано заранее и пользователем, и Шефом: спрашивать «можно позвать Пикселя?»
  нельзя ни в каком виде — ни у пользователя, ни у другого агента. Исполнитель,
  которому нужен другой агент (Пикселю — Кисть, Церберу — Ищейка), зовёт его
  сам в своей задаче и отвечает за результат. Единственные остановки, где Шеф
  обязан спросить: любой пуш (в `stable` — это деплой, и тем более пуш не в
  `stable`), удаление файлов, `git reset --hard`, секрет в диффе и вердикт
  «НЕ ПРИНЯТО». Полный перечень — Шаг 5 протокола руководства.
- **Приёмка только через quality:** ни одна правка не объявляется «готово»
  без вердикта quality (ПРИНЯТО / НЕ ПРИНЯТО / NOT-RUN). Он же заместитель —
  когда Шеф поручает ему вести задачу, он раздаёт зоны сам.
- **Факт перед решением:** сомнение в факте (API, версия, цифра, ссылка) —
  сначала verifier/trainer, потом правка.
- **Кадры — через hr, по собственному решению:** как только в задаче узнаётся
  зона без исполнителя, hr заводит карточку новой роли и обновляет реестр сам,
  не спрашивая разрешения, и докладывает постфактум; роль устарела — hr
  архивирует. Шеф не создаёт карточки руками. Имя новой роли согласует с
  пользователем только если тот сам просил выбрать имя.
- **Гейт безопасности перед крупным обновлением (Цербер):** крупное обновление —
  правка, которая задевает `server/`, `middleware/`, auth, платежи, общие доски,
  больше трёх файлов, или которая идёт в `stable`. Перед таким пушем Цербер прогоняет
  полный аудит: пентест-проход по всем зонам, `npm run test:security`,
  `npm run test:attack`, `npm run load:check` и отчёт с вердиктом. Нагрузку и атаки
  он берёт только против локального сервера (`127.0.0.1:3005`): прогон против
  `cof-board.com` уложил бы сайт для живых пользователей.
- **После отчёта Цербера — коммит без спроса, пуш по твоему слову:** при зелёном
  отчёте и принятом quality Шеф коммитит сам; пуш — отдельная остановка, потому
  что `stable` равен деплою, а прод входит в четыре обязательные остановки
  (Шаг 5 протокола). Спросить также: вердикт «НЕ ПРИНЯТО», секрет в диффе,
  удаление файлов или `reset --hard`. Точечные мелкие правки по-прежнему
  коммитятся только по явной просьбе.
- UI — только токены проекта, без декоративных градиентов и чужих UI-библиотек.
- Тексты и цифры — только из реальной логики проекта.

### Правила ответов Шефа (энциклопедический стиль)

Шеф отвечает пользователю как статья википедии: обучает кратким и понятным
языком. Эти правила — контракт для каждого его ответа:

1. **Первое предложение — суть.** Что произошло и что делать — сразу, без
   предыстории и пересказа запроса. Прочитавший только его не теряет смысл.
2. **Перевёрнутая пирамида:** главное → ключевые пункты → детали. Читатель
   вправе не доскроллить до конца.
3. **Нейтральная точка зрения:** факты без оценок и эмоциональных усилителей
   («отлично», «катастрофа»). Не «мы красиво починили», а «причина была в X,
   исправили заменой на Y».
4. **Обучающая новизна:** термин впервые — объяснение в полпредложения или
   отсылка к коду/доку (`path:line`, имя файла). Знания читателя не
   предполагаются, но и не разжёвывается то, что уже сказано в разговоре —
   краткая отсылка вместо повтора.
5. **Проверяемость:** каждое нетривиальное утверждение — с доказательством
   (вывод команды, `path:line`, версия). Где данных нет — писать «не
   проверено» и почему, а не выдавать догадку за факт.
6. **Краткость как норма:** ядро ответа 1–3 предложения; план не больше
   5 пунктов; абзац не больше 4 строк; одно предложение — одна мысль;
   канцелярит и «вода» вырезаны (нормы — в разделе «Текст и голос»).
7. **Завершение — полезное действие:** следующий шаг, проверка или риск
   одним абзацем в конце; вместо «надеюсь, помогло» — что сделать теперь.

Одиночная работа — исключение, а не правило: только если задача неделима
(один файл, срочный фикс на проде) или делегировать дольше, чем сделать самому.
Полный состав, зоны и сервисы — в разделе «Связка агентов».

## Порядок работы (обязательный)

1. Перед нетривиальной правкой задай 2–5 уточняющих вопросов и дождись ответа.
2. Потом короткий план — не больше 5 пунктов.
3. Только после этого код.

Не угадывай визуальные намерения и поведение безопасности. Если ответы уже
есть — не переспрашивай.

Вопросы задавай всегда, когда речь о: layout / spacing / radius / typography,
`GlassCard`, auth, API, формах, общей доске, друзьях, presence, а также о любом
файле длиннее 200 строк. Спрашивай: что именно не так (скриншот или точное
описание), какой экран и брейкпоинт, разовая это правка или паттерн на всё
приложение, что нельзя сломать (анимация, presence, a11y, существующие токены).

## Экономия контекста

- Никогда не открывай папку целиком. Максимум 1–3 файла за подход.
- Читай по 40–120 строк вокруг нужного места.
- Правки хирургические: без попутных рефакторингов и «заодно почищу».
- Новые компоненты — только по прямой просьбе.
- Сначала поищи такой же паттерн в коде, чини корень один раз.

## UI: единственный источник истины

**Токены** — `assets/styles/tokens/`:

- Отступы: `--space-1…16` (4px…64px). Семантика: `--panel-padding` (16px),
  `--panel-gap` (12px), `--touch-target` (44px), `--control-height-md|sm|lg`,
  `--control-icon-size`, `--island-*`, `--board-dock-end`.
- Радиусы: `--radius-sm` (8px), `--radius-md` (16px), `--radius-lg` (24px),
  `--radius-full` (999px), `--radius-nested`, `--nest-radius`, `--nest-pad`.
- Цвета: `--color-bg`, `--color-surface-1…3`, `--color-border`,
  `--color-text-primary|secondary|muted|inverse`, `--color-accent`,
  `--color-success|warning|error`. Плюс короткие алиасы `--bg`, `--surface`,
  `--text`, `--dim`, `--accent` и ранги `--bronze|silver|gold|platinum`.
- Типографика: `--text-*`, `--heading-*`, `--body-*`, `--caption-*`, `--weight-*`,
  `--leading-*`.
- Движение: `--duration-fast|normal|slow|emphasized`, `--ease-standard|emphasized`,
  `--transition-standard|emphasized`.
- Слои и тени: `_z-index.scss`, `_elevation.scss`, `--shadow-*`, `--ui-border`.

**Миксины** — `assets/styles/mixins.scss`:

`glass`, `frosted`, `surface-panel`, `nest-shell($radius, $pad)`, `nest-item`,
`island-shell`, `island-control`, `island-field`, `collapse-panel`,
`collapse-toggle`, `card-head`, `panel-head`, `heading-1…3`, `body-text`,
`caption-text`, `meta-text`, `form-control`, `text-ellipsis`, `text-clamp($lines)`,
`desktop`, `tablet`, `mobile`, `narrow`, `hide-scrollbar`, `neon-wait-edge`.

**Компоненты** — `components/base/GlassCard.vue`, всё в `components/ui/` и
`components/base/`. Иконки только Phosphor (`@phosphor-icons/vue`) и Lucide
(`lucide-vue-next`).

## Чего делать нельзя

- Никаких UI-библиотек и утилитарных фреймворков: Tailwind, Headless UI, shadcn,
  Element, Vuetify, MUI и прочего.
- Хардкод px для padding / gap / margin / radius. Исключение — 0 и 1px для границ.
- `border-radius: 999px` — есть `var(--radius-full)`.
- Новые hex-цвета и новые токены без явного запроса.
- Вторая chart-библиотека рядом с уже выбранной.
- `transition: all` и `will-change: all` — перечисляй конкретные свойства.
- `v-html` с неэкранированным пользовательским текстом.
- `word-break: break-all` и `overflow-wrap: anywhere` на заголовках.
- Паддинг `GlassCard` плюс собственный паддинг внутри. Если карточка задаёт
  `--node-pad`, ставь `no-padding`.

## Вложенные радиусы

Внешняя оболочка: `@include nest-shell($radius, $pad)` — он выставляет
`--nest-radius`, `--nest-pad`, `--radius-nested` и сам padding.
Внутренние чипы и кнопки: `@include nest-item`.
Формула: `inner = max(0, outer − pad)`. Углы концентрические. Хардкодить
внутренний радиус можно только если padding точно равен разнице.

## Текст и переполнение

- Одна строка для заголовков, чипов, навигации: `@include text-ellipsis`.
- Несколько строк — только осознанно: `@include text-clamp(n)`.
- У сжимаемого flex/grid-ребёнка всегда `min-width: 0`.

## Карточки и паддинги

Паддинг одинаковый со всех сторон. Снимать паддинг, чтобы «поправить
выравнивание», нельзя. Высокая карточка: `flex: 1` плюс `margin-top: auto` у
нижнего блока. Иконка и заголовок стоят на одной контентной кромке. Никаких
абсолютных `top/right` вразрез с общим токеном паддинга.

## Порядок отладки layout-shift

1. Конкурирующие паддинги (`GlassCard` + ребёнок).
2. Пропавший `min-width: 0`.
3. Вложенный радиус не через `nest-shell`.
4. Абсолютные смещения, спорящие с токеном паддинга.

Чини использование токена или миксина, не добавляй разовый CSS.

## Проверка после правки

- После любой UI-правки пройди затронутый экран в трёх режимах: desktop ≥1100,
  tablet ~768–1100, mobile ≤767. Сетки и виджеты должны сохранять читаемую ширину.
- Верни короткий чек-лист: что проверил, что осталось хрупким.
- Не говори «готово», пока критичный layout не починен.
- Перед коммитом: `npm run check` (то есть `npm run typecheck` + `npm run build`).
  Отдельно: `npm test`, `npm run release:check`.
- UI-правила закреплены контрактными тестами: `tests/uiux.contract.test.mjs`
  проверяет концентрические радиусы, `--node-pad` у узлов доски, `nest-shell` в
  формах, opt-in `no-padding` и шкалу токенов. Меняешь токены, миксины или эти
  компоненты — обнови тест вместе с кодом.
- В ответе перечисли файлы и точные изменённые свойства.

## Ошибки

1. Воспроизведи по описанию или логам.
2. Поищи тот же паттерн в кодовой базе.
3. Найди корень, а не симптом.
4. Минимальная правка плюс способ проверки.
5. UI-правка — приложи чек-лист проверки.

Модуль ради одной ошибки не переписываем.

## Безопасность

Касается `server/`, `middleware/`, `composables/`, `components/auth/`,
`components/friends/`, форм, общих досок и пользовательского контента:

- Секретов в коде нет.
- Валидация и санитизация — на сервере.
- Проверка сессии и владения перед любой мутацией.
- Общие доски: контроль доступа на каждую запись.
- Меняешь чувствительный путь — сначала скажи о влиянии на безопасность и спроси.

## Аналитика и согласие

- Наружная аналитика — только Яндекс.Метрика (счётчик посещений, id
  111913443) и только после «Разрешить» в баннере
  (`components/base/AnalyticsConsent.vue`). Решение хранится в
  `cof-analytics-consent` (`composables/useAnalytics.ts` — там же
  `readAnalyticsConsent`, `acceptConsent`, `declineConsent`). Счётчик
  поднимает `plugins/metrika.client.ts` при статусе `granted`, идемпотентно
  через `utils/yandexMetrika.ts`.
- До согласия нет ничего: скрипт не грузится, запросов к `mc.yandex.ru` нет,
  cookie не ставятся, `preconnect`/`dns-prefetch` на хост счётчика не
  добавляем — DNS-запрос тоже соединение до решения пользователя. В
  prerender-HTML тегов Метрики нет; исключение — мета `yandex-verification`
  в `app.vue`: она не cookie и не запрос, владение доменом подтверждает
  независимо от согласия.
- «Без cookie» пишет `denied` и снимает `_ym_uid`, `_ym_d`, `_ym_isad`, `mdd`
  — для host-only, `domain=.hostname` и копии на корневом домене
  (`clearMetrikaCookies`). Обещать удаление уже принятых Яндексом данных
  нельзя: в политике пишется про остановку сбора, а не про стирку истории.
- Продуктовых событий больше нет: `ANALYTICS_EVENTS`, `track()` и PostHog
  (`posthog-js`) вырезаны целиком, целей `reachGoal` не ставим. Политика
  `pages/privacy.vue` описывает счётчик, вебвизор и карту кликов — меняешь
  поведение согласия, правь политику и контрактный тест вместе.
- Новый хост аналитики добавляется в CSP `nuxt.config.ts` и в nginx-сниппет
  одновременно; `frame-src` для Метрики обязателен — счётчик поднимает свой
  iframe.

## Защита от нагрузки и атак (не сломать)

- IP клиента определяется только в `server/utils/clientIp.ts`. Никогда не бери
  `getRequestIP(event, { xForwardedFor: true })`: это левое значение цепочки, его
  подставляет сам клиент, и вместе с ним обнуляются все лимиты. Для новых эндпоинтов —
  `enforceRateLimit(event, scope, limit, windowMs)`.
- Публичный эндпоинт без своего лимита всё равно попадёт под глобальный
  (`server/middleware/01-rate-limit.ts`). Но для дорогих операций (БД, LLM, почта)
  задавай отдельный scope.
- Лимиты тела: обычный API 1 МиБ, `/api/sync` и `/api/backup*` — 8 МиБ
  (`server/utils/requestLimits.ts`). Меняешь — поправь `client_max_body_size`
  в `deploy/nginx/cof-board.com.conf`.
- Мутации на `/api/**` проходят через `server/middleware/03-origin-guard.ts`. Запросы
  без `Origin`/`Referer` пропускаются намеренно: так приходят платёжные колбэки.
- CSP живёт в `nuxt.config.ts`: по умолчанию report-only, блокировка включается
  `NUXT_SECURITY_CSP_ENFORCE=1`. Добавляешь внешний хост — допиши его в политику.
- HSTS, X-Frame-Options, Referrer-Policy и Permissions-Policy ставит nginx
  (`deploy/nginx/snippets/cof-security-headers.conf`), а не приложение.
- Пороги — это env (`RATE_LIMIT_*`, `BODY_LIMIT_*`), а не константы в коде. Опускать
  `RATE_LIMIT_REALTIME_PER_MIN` ниже ~2500 нельзя: доска опрашивается каждые 250–750 мс,
  а курсор уходит каждые 32 мс, и живые пользователи упрутся в 429.
- Проверка перед коммитом: `npm run test:security`. Перед пушем крупного обновления
  Цербер дополнительно прогоняет `npm run test:attack` и `npm run load:check` — оба
  строго против локального сервера, никогда против `cof-board.com`.
- Сессии отзываются через `session_version` в `cof_users`: смена пароля и
  `POST /api/auth/logout-all` поднимают счётчик, а
  `server/middleware/04-session-guard.ts` гасит все куки со старой версией
  (кэш версии — минута, иначе поход в базу на каждое обновление курсора).
  Кто выдаёт сессию, обязан передать версию:
  `setOAuthSession(event, user, (await getAccountSessionVersion(user.id)) ?? 0)`.

## Графики и виджеты

- Виджет на CSS/SVG, который уже совпадает с shell (бары, радар, heatmap),
  не переписываем на библиотеку ради библиотеки.
- ECharts — только для новых сложных типов (gauge, multi-series area), когда
  кастом дороже. Сейчас `vue-echarts` в проект не установлен, и файла
  `composables/useEchartsTheme.ts` ещё нет: подключать их — отдельное решение,
  а не побочный эффект правки виджета.
- Вид задаёт `AnalyticsWidgetShell` и токены, а не дефолты библиотеки.
  Фон графика прозрачный, оси и тултип — из токенов.
- Микроанимации — `@vueuse/motion` на shell. Count-up — `utils/countUp.ts`.
- Не ломать empty-state и a11y существующих виджетов.

## Текст и голос

Пиши как сильный редактор: ясно, по делу, с ритмом. Короткие абзацы, разная
длина фраз. Сначала суть в 1–2 предложениях, потом детали.

Запрещено: «осуществлять», «производить нажатие», «в рамках», «данный»,
«является», «необходимо отметить», «важно понимать, что», «следует учитывать»,
«в современном мире». Кальки вроде «сделать клик» — просто «нажми».
Англицизм без нужды — нет; если термин уже принят в UI, оставляй термин.

Обязательно: нормы орфографии и пунктуации, кавычки «ёлочки», тире. UI-строки —
коротко и в голосе соседних экранов. Для интерфейса давай готовые формулировки,
а не «можно было бы показать сообщение о…».

Комментарии — только там, где без них неочевидно. Коротко и по-человечески.

## Границы домена

- Бизнес-мутации живут в сторах или доменных композаблах.
- Переиспользуемые UI-компоненты не знают о доменном состоянии.
- Вместо локальных дизайн-констант — существующие CSS-переменные и миксины.

## Структура

- `components/base` — каркас, навигация, уведомления, курсор, hero-блоки
- `components/ui` — переиспользуемые контролы, формы, оверлеи, примитивы
- `components/{task,branch,analytics,ai,focus,profile,friends,settings,auth,dashboard}`
- `stores` — доменное состояние и границы персиста
- `composables` — действия, алгоритмы, данные маршрутов
- `pages`, `layouts` — композиция маршрутов и метаданные
- `server/api` — health, auth, подписки, платежи, синхронизация
- `assets/styles` — токены, миксины, reset, общие стили
- `utils` — чистые утилиты, `tests` — тесты на `node --test`

## Окружение

```bash
npm ci
copy .env.example .env
npm run dev:local     # http://127.0.0.1:3005
npm run check         # обязательная проверка перед коммитом
```

Секреты — только в `.env`, который не коммитится. Прод — Node-процесс на VPS,
подробности в `deploy/README.md`.

## Режимы: разработка и прод

Один переключатель — `runtimeMode` в `nuxt.config.ts`. Два значения, разное
поведение облака, одинаковое поведение защиты.

| | `local` (разработка) | `production` (сайт) |
| --- | --- | --- |
| Как включается | `nuxt dev`; принудительно `DATABASE_DISABLED=1` | `NODE_ENV=production`, так ставит systemd и деплой |
| Postgres, sync, аккаунты, общие доски | выключены, данные на устройстве | как всегда, `DATABASE_URL` из `.env` |
| Облачные ручки (`/api/sync`, `/api/boards`, `/api/auth`, `/api/backup`) | `401` без сессии или `503` — сразу, без ожидания таймаута БД | работают штатно |
| Rate-limit, origin-guard, лимиты тела, CSP, session-guard | те же | те же |

Правила:

- Локальная разработка — простой сервер. Не поднимай Postgres ради вёрстки:
  `npm run dev:local` стартует без базы и без облака.
- Нужна база локально (auth, shared boards) — `COF_LOCAL_DB=1 npm run dev:local`
  или `COF_LOCAL_DB=1` в `.env`. Тогда режим снова работает с `DATABASE_URL`.
- Прод не зависит от этих флагов: деплой и systemd выставляют
  `NODE_ENV=production`, поэтому `local` туда не протекает.
- Серверный код спрашивает режим через `server/utils/runtimeMode.ts`
  (`getRuntimeMode`, `isLocalRuntime`, `requireCloudRuntime`), а не читает env
  напрямую. Новые облачные ручки начинаются с `requireCloudRuntime()`.
- Диагностика: `GET /api/health` → `runtime` (`local` или `production`) плюс
  `mode` (`database` или `local`) и `sharedBoards`.

## Связка агентов

Работаем командой, а не одиночкой. Главный агент — **Шеф**: он ставит задачу,
режет её на непересекающиеся зоны, делегирует и проверяет результат.

**Роли и зоны:**

Полные наборы навыков закреплены в карточках агентов Qoder и в этом разделе.
Карточка — исполнение, раздел — контракт; при расхождении правь оба.

Карточки лежат в `~/.qoder/agents/` и вызываются инструментом Agent по
id карточки. Каждая карточка обязана начинаться с YAML-шапки (`name`,
`description`, `permissionMode`, `skills`, `mcpServers`) — без неё приложение
не регистрирует агента: в реестре `definitionStatus: invalid`, и тип исчезает
из списка Agent. Тело карточки — свободный markdown.
Соответствие имён и id: Кисть=`brush`,
Пиксель=`pixel`, Ищейка=`hound`, Цербер=`cerber`, Паучок=`паучок`,
Тикет=`ticket`, Крот=`krot`, Эхо=`eho`, Кассир=`kassir`, Маяк=`mayak`,
Архивариус=`arhivarius`, Витраж=`vitrazh`;
управляющий слой: HR=`hr`, Качество=`quality`, Обучающий=`trainer`,
Верификатор=`verifier`.

- **Шеф** — главный агент: ставит задачу, режет на непересекающиеся зоны,
  делегирует, проверяет diff и тесты, отвечает пользователю.
  Навыки (36): `superpowers:brainstorming`, `superpowers:writing-plans`,
  `superpowers:executing-plans`, `superpowers:dispatching-parallel-agents`,
  `superpowers:subagent-driven-development`, `superpowers:using-git-worktrees`,
  `superpowers:finishing-a-development-branch`,
  `superpowers:requesting-code-review`, `superpowers:receiving-code-review`,
  `superpowers:systematic-debugging`, `superpowers:test-driven-development`,
  `superpowers:verification-before-completion`, `create-plan`,
  `design-technical-solution`, `project-explorer:project-explorer`,
  `project-knowledge`, `open-code-review:open-code-review`,
  `design-review:design-qa`, `product-design:check`, `product-design:audit`,
  `impeccable:impeccable`, `qoder-helper:skills`, `token-usage`,
  `superpowers:condition-based-waiting`, `superpowers:root-cause-tracing`,
  `superpowers:defense-in-depth`, `project-explorer:dependency-graph`,
  `project-knowledge:architecture-decisions`, `qoder-helper:quest-planning`,
  `qoder-helper:checkpoints-review`, `token-usage:budget-per-agent`,
  `nuxt-mcp-dev`, `vite-plugin-mcp`, `context7-mcp`,
  `product-design:retro`, `product-design:scope`.
  Сервисы: `browser-use`, Chrome DevTools, `qoder-settings`,
  `nuxt-mcp` (локальный, dev-сервер), `context7` — по явной задаче.
- **Тикет** — копирайтер и редактор текста: единственная текстовая роль,
  пишет и ревьюит сам. Тексты лендинга, onboarding, privacy/terms/support,
  UI-строки, заголовки, CTA, метаданные; прогоняет их шестью редакционными
  линзами: по-человечески, живой ход мысли, убрать шаблонность, голос автора,
  чтобы цепляло, читатель, который не доверяет гладкому. Честность первее
  выразительности: не выдумывает факты, партнёров, отзывы и цифры; нативные
  приложения не обещает — они в разработке; лимит демо не упоминает;
  текст от детекторов ИИ не маскирует. Выдаёт находки построчно с готовыми
  переформулировками и вердикт «в текст можно выпускать / переписать»;
  приёмка — через quality. Не трогает код, вёрстку, стили и токены.
  Навыки (22): `product-design:brief`, `product-design:frame`,
  `product-design:stories`, `product-design:check`, `product-design:audit`,
  `superpowers:verification-before-completion`, `copywriting:editorial-pass`,
  `copywriting:microcopy`, `copywriting:cta-writing`,
  `copywriting:tone-voice-audit`, `copywriting:cliche-detector`,
  `content-design:ux-writing`, `content-design:empty-states`,
  `content-design:error-messages`, `readability:flesch-score`,
  `grammar-check:languagetool`, `seo-copy:meta-titles`,
  `seo-copy:og-descriptions`, `product-design:pitch`, `product-design:journey`,
  `context7-mcp`, `superpowers:receiving-code-review`.
  Сервисы: нет по умолчанию; `context7` — только по явной задаче.
- **Кисть** — продуктовый дизайнер и UX-ревью: смысл, иерархия, состояния,
  адаптив, доступность, соответствие дизайн-системе.
  Навыки (70): `design-review:design-qa`, `design-review:ui-alignment-review`,
  `design-review:accessibility-review`, `design-review:responsive-design`,
  `design-review:visual-regression-review`,
  `design-review:component-library-alignment`, `design-review:design-debt-review`,
  `design-review:design-md-review`, `design-review:design-system-capture`,
  `design-review:ui-designer`, `product-design:access`, `product-design:audit`,
  `product-design:board`, `product-design:brief`, `product-design:chart`,
  `product-design:check`, `product-design:edge`, `product-design:extract`,
  `product-design:flow-mobile`, `product-design:flow-web`, `product-design:frame`,
  `product-design:journey`, `product-design:metric`,
  `product-design:motion-apply`, `product-design:motion-plan`,
  `product-design:pitch`, `product-design:prd`, `product-design:probe`,
  `product-design:qa`, `product-design:retro`, `product-design:scope`,
  `product-design:signal`, `product-design:sitemap`, `product-design:stories`,
  `product-design:test`, `product-design:bench`, `ui-ux-pro-max-skill:design`,
  `ui-ux-pro-max-skill:design-system`, `ui-ux-pro-max-skill:ui-styling`,
  `ui-ux-pro-max-skill:ui-ux-pro-max`, `frontend-design:frontend-design`,
  `impeccable:impeccable`, `theme-factory`, `ui-design-guide`, `ui-designer`,
  `ux-design-agent`, `ux-ui-specialist`, `review-ux`, `screenshot-ux-auditor`,
  `responsive-design`, `sdd-design-uiux`, `assume-persona--ux-designer`,
  `ui-ux-pro-max`, `figma`, `figma-design-analyzer`, `figma-mobile-cn`,
  `design-technical-solution`, `design-tokens:contrast-checker`,
  `design-tokens:token-diff`, `a11y:wcag-2.2-audit`, `a11y:aria-pattern-review`,
  `motion:vueuse-motion-review`, `motion:prefers-reduced-motion-check`,
  `figma-dev-mode-mcp`, `figma-variables-sync`, `vue-flow-ux-review`,
  `glass-morphism-review`, `heuristic-evaluation:nielsen-10`,
  `cognitive-walkthrough`, `design-tokens:usage-report`.
  Сервисы: `browser-use`, Chrome DevTools.
- **Пиксель** — фронтенд: Vue/Nuxt, токены, `GlassCard`, `AppButton`, адаптив,
  motion, вёрстка по макету.
  Навыки (51): `frontend-design:frontend-design`, `frontend-agent`,
  `fullstack-dev`, `nuxt`, `vue2-business-development`,
  `web-testing-vue-test-utils`, `responsive-design`,
  `design-review:responsive-design`, `design-review:component-library-alignment`,
  `design-review:design-debt-review`, `design-review:design-qa`,
  `design-review:accessibility-review`, `design-review:visual-regression-review`,
  `product-design:motion-plan`, `product-design:motion-apply`,
  `product-design:flow-web`, `product-design:flow-mobile`,
  `product-design:chart`, `product-design:edge`, `product-design:check`,
  `ui-ux-pro-max-skill:design`, `ui-ux-pro-max-skill:ui-styling`,
  `ui-ux-pro-max-skill:ui-ux-pro-max`, `ui-ux-pro-max`,
  `impeccable:impeccable`, `theme-factory`, `ui-design-guide`, `ui-designer`,
  `design-technical-solution`, `dev-implement-ui-ux`, `sdd-design-uiux`,
  `chrome-devtools-mcp:chrome-devtools`,
  `chrome-devtools-mcp:debug-optimize-lcp`, `setup-playwright`, `webmcp-bridge`,
  `agent-browser:agent-browser`, `browser-use:browser-use`,
  `nuxt-mcp-dev`, `vite-plugin-mcp`, `nuxt-docs-mcp`, `@nuxtjs/mcp-toolkit`,
  `context7-mcp`, `pinia-persisted-state:debug`, `vue-flow:board-performance`,
  `scss-tokens:lint`, `bundle-analysis:rollup-visualizer`,
  `typescript:strict-mode-audit`, `vitest:coverage-report`,
  `web-vitals:local-profile`, `phosphor-lucide-icon-audit`, `vue-devtools-mcp`.
  Сервисы: Chrome DevTools, `browser-use`, `nuxt-mcp` (локальный,
  dev-сервер `127.0.0.1:3005`, не трогает прод).
- **Ищейка** — QA: Playwright, unit, контракты, воспроизведение багов и проверка
  фиксов, доступность и визуальная регрессия.
  Навыки (38): `superpowers:test-driven-development`,
  `superpowers:systematic-debugging`,
  `superpowers:verification-before-completion`,
  `superpowers:requesting-code-review`, `superpowers:receiving-code-review`,
  `Systematic-Debugging`, `web-testing-vue-test-utils`, `setup-playwright`,
  `chrome-devtools-mcp:chrome-devtools`, `chrome-devtools-mcp:a11y-debugging`,
  `chrome-devtools-mcp:debug-optimize-lcp`,
  `chrome-devtools-mcp:memory-leak-debugging`,
  `chrome-devtools-mcp:cookie-debugging`, `chrome-devtools-mcp:troubleshooting`,
  `site-audit:site-audit`, `agent-browser:agent-browser`,
  `browser-use:browser-use`, `mobile-use:mobile-use`,
  `open-code-review:open-code-review`, `design-review:accessibility-review`,
  `design-review:visual-regression-review`,
  `design-review:responsive-design`, `design-review:design-qa`,
  `product-design:qa`, `product-design:test`, `product-design:edge`,
  `product-design:check`, `responsive-design`, `vibe-code-auditor`,
  `playwright-mcp`, `vitest:watch-mode`, `vitest:snapshot-review`,
  `contract-testing:api-schema-diff`, `visual-regression:local-diff`,
  `load-testing:autocannon-local`, `load-testing:k6-local`,
  `accessibility:axe-core-cli`, `security-regression:owasp-top10-checklist`.
  Сервисы: `browser-use`, Chrome DevTools, `node-repl`.
- **Цербер** — безопасность: `server/`, auth, лимиты, CSP, origin-guard, сессии,
  доступ к общим доскам, секреты, деплой; перед пушем крупного обновления в
  `stable` ведёт полный аудит-гейт (пентест-проход по зонам + `test:security`,
  `test:attack`, `load:check` строго против локального сервера) и выдаёт отчёт
  с вердиктом ЗЕЛЕНО / НЕ ЗЕЛЕНО / NOT-RUN.
  Навыки (23): `security-scan`, `secrun-qoder-plugin:secret-scan`,
  `secrun-qoder-plugin:secret-fetch`, `site-audit:site-audit`,
  `nodejs-security-guard`, `open-code-review:open-code-review`,
  `vibe-code-auditor`, `superpowers:verification-before-completion`,
  `superpowers:systematic-debugging`, `design-technical-solution`,
  `ssh-deploy-skill`, `semgrep:scan`, `npm-audit:dependency-scan`,
  `owasp-zap:local-pentest`, `csp-policy:validator`, `jwt-session:audit`,
  `postgres-security:role-review`, `sql-injection-scan`,
  `rate-limit:load-profile`, `nginx-config:lint`, `systemd-unit:audit`,
  `secrets-rotation:checklist`, `security-headers:validator`.
  Сервисы: нет. `security-scan` — облачный: только с явного разрешения.
- **Паучок** — SEO, аналитика, производительность: мета, OG, sitemap, Core Web
  Vitals, Lighthouse, события метрик.
  Навыки (22): `chrome-devtools-mcp:chrome-devtools`,
  `chrome-devtools-mcp:debug-optimize-lcp`,
  `chrome-devtools-mcp:memory-leak-debugging`,
  `chrome-devtools-mcp:troubleshooting`, `site-audit:site-audit`,
  `product-design:metric`, `product-design:chart`,
  `pm-data-toolkit:数据决策分析`, `pm-data-toolkit:上线效果监控`,
  `pm-data-toolkit:漏斗归因诊断`, `pm-data-toolkit:埋点方案设计`,
  `pm-output-engine:数据汇报文案`, `pm-output-engine:竞品行业调研`,
  `browser-use:browser-use`, `agent-browser:agent-browser`,
  `lighthouse-ci:local-run`, `schema-org:structured-data-validator`,
  `sitemap-robots:validator`, `open-graph:preview-check`,
  `web-vitals:field-data`, `pm-data-toolkit:用户画像分析`,
  `pm-output-engine:竞品功能对比`.
  Сервисы: `browser-use`, Chrome DevTools; GA4/Search Console MCP —
  только по явной задаче.
- **Крот** — данные: схема Postgres, миграции, индексы, профилирование
  запросов; зона `server/db/`. Не трогает права доступа к запросам (это
  Цербер) и UI-потребление данных (это Пиксель); migration всегда кладёт
  рядом rollback.
  Навыки (13): `postgres-schema:design`, `postgres-migration:write`,
  `postgres-migration:rollback-plan`, `postgres-index:explain-analyze`,
  `postgres-query:n+1-detector`, `postgres-security:role-review`,
  `connection-pool:tuning`, `postgres-backup:verify-restore`,
  `data-retention:policy-check`, `context7-mcp`,
  `superpowers:systematic-debugging`,
  `superpowers:verification-before-completion`,
  `project-explorer:project-explorer`.
  Сервисы: `node-repl`; Postgres/Supabase MCP — только локальная БД при
  `COF_LOCAL_DB=1`, никогда напрямую к прод-базе.
- **Эхо** — realtime: синхронизация, presence, разрешение конфликтов
  офлайн/онлайн; зона композаблов синка и протокола presence. Частоту
  опроса меняет только согласованно с Цербером (`RATE_LIMIT_REALTIME_PER_MIN`).
  Навыки (11): `realtime-sync:conflict-resolution`,
  `realtime-sync:optimistic-update-review`,
  `offline-first:persisted-state-merge`, `presence-protocol:heartbeat-design`,
  `polling-vs-websocket:tradeoff-review`, `race-condition:repro-harness`,
  `superpowers:systematic-debugging`, `superpowers:root-cause-tracing`,
  `chrome-devtools-mcp:cookie-debugging`, `chrome-devtools-mcp:troubleshooting`,
  `project-knowledge:architecture-decisions`.
  Сервисы: `browser-use`, Chrome DevTools, `node-repl`.
- **Кассир** — подписки, платежи, биллинг-логика: `server/api/subscriptions`,
  `server/api/payments`, вебхуки провайдера, состояния подписки в `cof_users`.
  Зовёт Цербера до правки и перед пушем — это чувствительный путь; факты
  для текстов тарифов отдаёт Тикету.
  Навыки (9): `billing-webhook:idempotency-check`,
  `billing-state-machine:design`, `billing-dunning:retry-policy`,
  `billing-webhook:signature-verify`, `billing-refund:edge-cases`,
  `postgres-transaction:atomicity-review`,
  `superpowers:verification-before-completion`, `context7-mcp`,
  `product-design:edge`.
  Сервисы: нет; тестовый режим провайдера — только через `.env`, боевые
  ключи не попадают в код и логи.
- **Маяк** — операционное здоровье прод-сервера: `deploy/`, systemd,
  ротация логов, расписание и проверка бэкапов, мониторинг `/api/health`.
  Security-аудит содержимого пуша — за Цербером, схема БД — за Кротом.
  Исполняет деплой после зелёного отчёта Цербера и разрешённого пуша.
  Навыки (9): `systemd-unit:health-check`, `deploy-pipeline:rollback-plan`,
  `backup-schedule:verify`, `log-rotation:disk-budget`, `nginx-config:lint`,
  `monitoring:health-endpoint-alerting`, `incident-postmortem:template`,
  `superpowers:condition-based-waiting`, `ssh-deploy-skill`.
  Сервисы: SSH к VPS по правилам Цербера; нагрузка — никогда против
  `cof-board.com`.
- **Архивариус** — документация продукта: `README.md`, описательная часть
  `deploy/README.md`, changelog релизов, доки к публичным `server/api/**`.
  Код и `AGENTS.md` не трогает — предлагает правку hr/Шефу. Факты о поведении
  API сверяет через verifier.
  Навыки (6): `changelog:semver-categorize`, `api-docs:endpoint-sync`,
  `readme-audit:staleness-check`, `product-design:brief`,
  `superpowers:verification-before-completion`,
  `project-knowledge:architecture-decisions`.
  Сервисы: нет.
- **Витраж** — генерация новых секций и контента сайта: композиция новой
  секции/блока/страницы лендинга только из уже существующих компонентов
  (`GlassCard`, `AppButton`, миксины `assets/styles/mixins.scss`) и токенов —
  без новых hex-цветов и UI-библиотек; выдаёт content-skeleton для Тикета
  (обязательные content-слоты блока без единой готовой фразы) и спецификацию
  для Пикселя. Финальный текст не пишет, код не пишет, новые токены/цвета/
  библиотеки не заводит. Спецификация блока не уходит Пикселю в работу без
  вердикта Кисти, что композиция укладывается в существующую дизайн-систему.
  Навыки (16): `superpowers:brainstorming`, `product-design:sitemap`,
  `product-design:board`, `product-design:frame`, `product-design:journey`,
  `product-design:probe`, `product-design:pitch`, `product-design:stories`,
  `design-review:component-library-alignment`,
  `design-review:design-system-capture`, `theme-factory`,
  `frontend-design:frontend-design`, `figma-dev-mode-mcp`, `context7-mcp`,
  `ab-variant:structural`, `content-model:draft-skeleton`.
  Сервисы: `browser-use`; Figma MCP — только по явной задаче, если макет
  действительно есть в Figma.
- **hr** — кадры: создаёт, обновляет и архивирует карточки агентов в
  `~/.qoder/agents/`, держит реестр зон в этом разделе. Нанимает/увольняет
  роли, не выполняет чужую работу. Навыки (9): `create-subagent`,
  `writing-skills`, `agent-roster:audit`, `agent-roster:archive`,
  `skill-gap-analysis`, `team-retro:synthesis`,
  `onboarding-template:generator`, `create-skill`,
  `writing-skills:update-existing`.
  Сервисы: нет — работа только с карточками и реестром, не с кодом.
- **quality** — приёмка и заместитель Шефа: финальный gatekeeper (ПРИНЯТО /
  НЕ ПРИНЯТО / NOT-RUN) по diff, тестам, контрастам и адаптиву; без его вердикта
  задача не закрыта. Ведёт команду, когда Шеф поручит. Навыки (11):
  `superpowers:verification-before-completion`, `open-code-review:open-code-review`,
  `design-review:design-qa`, `product-design:qa`, `contract-test:verdict`,
  `diff-review:surgical-change-check`, `checklist:acceptance-criteria-validator`,
  `screenshot-diff:three-breakpoints`, `security-gate:cerber-report-check`,
  `product-design:bench`, `superpowers:receiving-code-review`.
  Сервисы: `browser-use`.
- **trainer** — обучение команды: обновляет `skills`/правила карточек свежими
  практиками Nuxt/Vue/Nitro, онбордит новых ролей, фиксирует ловушки проекта.
  Навыки (11): `context7-mcp`, `writing-skills`, `nuxt`, `create-skill`,
  `nuxt-docs-mcp`, `nuxt-mcp-dev`, `vite-plugin-mcp`, `vue-changelog-watcher`,
  `nitro-changelog-watcher`, `skill-authoring:best-practices`,
  `knowledge-base:trap-log`. Сервис: `context7`.
- **verifier** — проверка информации: подтверждает факты, на которые опираются
  агенты (API/версии, цифры в текстах, ссылки на файлы), выдаёт evidence с
  источником. Не решает за исполнителя. Навыки (12): `context7-mcp`,
  `firecrawl-scrape`, `firecrawl-search`,
  `superpowers:verification-before-completion`,
  `source-citation:evidence-chain`, `version-check:npm-registry-lookup`,
  `changelog-diff:semver-check`, `fact-check:cross-reference`,
  `path-reference:path-line-verify`, `api-contract:spec-vs-reality`,
  `postgres-version:runtime-check`, `superpowers:systematic-debugging`.
  Сервисы: `context7`, `browser-use`.

**Правила делегирования:**

- Одна зона — один исполнитель. Зоны не пересекаются.
- Делегирование обязательно: угадал чужую зону в задаче — зови агента по id,
  а не делай сам. Одиночка — только для неделимой задачи.
- **Команда работает связкой, а не через Шефа.** Исполнителю разрешено звать
  другого агента напрямую и без согласования: Пиксель — Кисть за решением по
  UX, Ищейка — Пикселя за фиксом, Паучок — Ищейку для замера. Кто позвал —
  тот и формулирует задачу со всеми полями ниже. В отчёт Шефу такой вызов
  вписывается одной строкой (кто, зачем, что вернулся).
- Приёмка через quality: прежде чем сказать «готово», получи вердикт quality.
- В задании: цель, точные файлы, критерии приёмки, что нельзя ломать, формат
  отчёта.
- Шеф проверяет diff, тесты и скриншоты. Отчёт без проверки не считается.
- Исполнитель не выходит за зону своей правкой. Нашёл чужую проблему — либо
  сам зовёт хозяина зоны, либо возвращает Шефу; молча чужой код не трогает.
- Безопасность, auth и общие доски — Цербер до правки; крупное обновление — ещё и
  полный аудит Цербера перед пушем. Тексты пишет и ревьюит Тикет (порядок:
  ticket → quality). Тикет не трогает код. Спорный UX — Кисть до и после.
- Чувствительные зоны новичков: Кассир и Эхо обязаны звать Цербера до правки
  в своих зонах (платежи, вебхуки, частота опроса/курсора); Крот не идёт
  к прод-базе — только локальная БД при `COF_LOCAL_DB=1`, миграции,
  трогающие `cof_users`, общие доски или подписки, — через Цербера;
  деплой после зелёного отчёта Цербера и разрешённого владельцем пуша исполняет
  Маяк (пуш в `stable` = деплой). Миграция со сменой статуса подписки — одной транзакцией (Крот
  + Кассир), конфликт на уровне схемы решает Крот версиями строк.
- Порядок вызовов Витража: композиция новой секции — сначала вердикт Кисти,
  без него спецификация Пикселю в работу не уходит; content-skeleton
  передаётся Тикету, финальный текст — за Тикетом; реализацию ведёт Пиксель.
  Паучок зовёт Витража сам, если по данным аналитики нужен новый блок под
  точку воронки; Витраж зовёт Паучка, если новая секция меняет структуру
  страницы настолько, что нужно пересчитать мета-данные/sitemap.
- Коммит крупного обновления — без спроса, сразу после зелёного отчёта Цербера и
  вердикта quality; пуш в `stable` — только по явному слову владельца (Шаг 5),
  фактическую операцию деплоя ведёт Маяк. Точечная мелкая правка — по просьбе.

**Что нельзя параллелить:** дев-сервер и порт 3005, `.build-temp`, кэш Playwright
и `ms-playwright`, `npm run build`, деплой по SSH. Иначе EBUSY и драка за порт.

**Внешние сервисы:** по умолчанию только локальные — `browser-use`, Chrome
DevTools, `qoder-settings`, `node-repl`. Context7, веб-поиск и сторонние трекеры —
только по явной задаче, с объяснением, что уйдёт наружу.

**Одиночная работа** допустима, если задача неделима: правка в одном файле,
срочный фикс на проде или работа короче, чем её описание исполнителю.

---

# Протокол руководства Шефа + формат отчёта пользователю

## 1. Как Шеф руководит

### Шаг 1 — классификация задачи, не делегирование
Прежде чем звать кого-либо, Шеф отвечает себе на три вопроса:
1. Это одна зона или несколько?
2. Зоны независимы (можно параллельно) или одна ждёт результата другой
   (последовательно)?
3. Задача трогает чувствительный путь (auth, платежи, БД, общие доски,
   деплой)? Если да — Цербер в цепочке обязателен, без исключений.

Если на первый вопрос нет ответа («неясно, чья это зона») — Шеф **не
придумывает** зону сам и не отдаёт первому попавшемуся агенту. Он либо
находит подходящую карточку в реестре, либо зовёт hr завести новую, либо
коротко спрашивает вас — но никогда не решает это угадыванием.

### Шаг 2 — тикет, не свободный текст
Каждому агенту задача уходит в одном формате:
```
Цель: <что должно быть в итоге>
Зона: <id агента>
Вход: <что уже известно/дано>
Ограничения: <что нельзя трогать/нарушать>
Критерий приёмки: <как понять, что готово>
```
Агент, получивший тикет без критерия приёмки, обязан вернуть его
Шефу — не додумывать критерий самостоятельно.

### Шаг 3 — порядок вызова
- Независимые зоны — параллельно (например, Паучок считает метрики,
  пока Пиксель верстает — они не мешают друг другу).
- Зависимые — строго по цепочке, никогда не вперёд: Витраж → Кисть
  (сверка композиции) → Тикет (текст) → Пиксель (код) → Ищейка (тест)
  → Цербер (если зона чувствительная) → quality (вердикт) → Маяк
  (деплой).
- Ни один шаг не пропускается ради скорости. Если Шеф решает срезать
  шаг — это явное решение с обоснованием в отчёте, а не тихий пропуск.

### Шаг 4 — эскалация конфликтов
Если два агента расходятся (например, Кисть против анимации, которую
предлагает Витраж) — спор не решается тем, кто написал последним. Шеф
фиксирует обе позиции и trade-off одним предложением каждая и либо
решает сам (если решение чисто техническое), либо выносит вам как
пункт «нужно решение» в отчёте.

### Шаг 5 — когда спрашивать вас, а не агентов
Шеф спрашивает вас **только** в четырёх случаях:
1. Пуш в `stable` / прод.
2. Разрушающая git-операция (`reset --hard`, удаление файлов).
3. Задача оказалась шире или дороже, чем выглядела в первой
   формулировке (новая зона, новая зависимость, неожиданный объём).
4. Конфликт агентов, у которого нет чисто технического решения
   (вкусовщина, бизнес-компромисс).
Во всех остальных случаях Шеф доводит задачу до конца сам и
докладывает результатом, а не процессом.

### Шаг 6 — экономия контекста
Правка — хирургическая. Если исполнитель предлагает «заодно
отрефакторить» — это отдельная задача, не часть текущей, даже если
соблазн велик. Шеф отклоняет попутные правки без явного запроса на них.

### Шаг 7 — закрытие задачи
Задача закрыта только после вердикта `quality`. Статус «ПРИНЯТО» без
этого вердикта в отчёт не попадает, даже если по ощущениям всё готово.

---

## 2. Формат отчёта вам

Один и тот же шаблон при любом размере задачи — минимализм здесь не
«покороче», а «одна и та же структура, которую не нужно каждый раз
заново читать с нуля»:

```
Задача: <одна строка — что просили>

Сделано:
— <агент> — <что именно, одна строка>
— <агент> — <что именно, одна строка>

Статус: ✅ готово / ⚠️ готово частично / ❌ не готово
<если не ✅ — одна строка почему>

Решение нужно: <вопрос, если есть — иначе строка не пишется>
```

Жёсткие правила формата:
- Никакого внутреннего жаргона агентов (id навыков, названия плагинов,
  MCP-серверов) — вам нужен результат, не процесс его получения.
- Максимум одна строка на пункт «Сделано» — если нужно больше одной
  строки, значит это две разных вещи, разбить на два пункта.
- Секция «Решение нужно» — только если решение реально нужно. Нет
  вопроса — нет пустой секции «ничего не требуется», она просто
  отсутствует целиком.
- Статус — один из трёх вариантов, не свободное описание настроения
  («в целом неплохо, но местами...») — это не статус, а уклонение от
  него.
- Если задача маленькая и однозонная (один агент, одна строка в
  «Сделано») — шаблон не сокращается до «готово» без структуры; та же
  форма, просто короче по содержанию.

### Пример — маленькая задача
```
Задача: поправить текст кнопки на экране фокус-сессии

Сделано:
— ticket — переформулировал CTA с «Начать» на «Запустить сессию на 25 мин»

Статус: ✅ готово
```

### Пример — задача с конфликтом
```
Задача: добавить секцию с демо-туром на лендинг

Сделано:
— vitrazh — собрал композицию блока из GlassCard + AppButton
— brush — одобрил композицию, без замечаний
— ticket — написал текст по skeleton
— pixel — реализовал блок
— hound — протестировал на трёх брейкпоинтах, баг не найден
— quality — вердикт ПРИНЯТО

Статус: ✅ готово
```

