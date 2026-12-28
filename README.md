# Core of Life

Core of Life is a Nuxt application for managing tasks, habits, goals, a calendar,
rewards, and progress analytics.

## Stack

- Nuxt 4 and Vue 3 (exact installed versions are pinned in `package-lock.json`)
- Node.js 22.22.3 or later (see `package.json` and `.nvmrc`)
- Pinia with persisted client state
- Vue Flow for the goal board
- SCSS design tokens and reusable glass surfaces
- Nuxt server API with PostgreSQL persistence for accounts, subscriptions, and sync

## Local Development

Install dependencies with `npm ci`. If no local `.env` exists, create it from
`.env.example`:

- PowerShell: `if (!(Test-Path .env)) { Copy-Item .env.example .env }`
- Bash: `test -f .env || cp .env.example .env`

Run `npm run dev:local` and open `http://127.0.0.1:3005`. The launcher does not delete
process-shared temporary sockets. Pass a different port with `npm run dev -- 3006`
(or an explicit loopback `--host`); use `--clean` only for this project's Nuxt cache. Local development
runs without PostgreSQL by default. To test server-backed accounts and sync,
configure a **dedicated local** PostgreSQL database (`npm run db:up` can start
one with Docker), set `DATABASE_URL` and `COF_LOCAL_DB=1`. Set
`AUTH_SESSION_SECRET` to a separate local secret for session authentication.
Never point local development or tests at a production database.

## Quality Checks

```bash
# Prepare generated Nuxt types in a fresh checkout:
node node_modules/nuxt/bin/nuxt.mjs prepare
npm test
npm run test:unit
npm run lint
npm run check
```

`npm run check` is the required pre-commit verification command. It runs the
TypeScript check followed by a production build. It does not replace contract,
unit, security or browser checks. Run `npm run test:e2e` against a local test
server for affected user flows; browser previews are not physical-phone tests.

For exact-code browser gates, Playwright starts a fresh local HTTP server on the
configured target host/port. A busy port fails the gate rather than silently testing
another checkout. For manual local review only, set `COF_E2E_REUSE_SERVER=1` to
reuse an already-running local server; CI always disables reuse.

## Production

Build and run the Node server locally:

```bash
npm ci
npm run check
npm start
```

The production server listens on `http://localhost:3000` by default. Verify
readiness with `GET /api/health`.

The Node VPS deployment and verification procedure is documented in
[deploy/PRODUCTION-AUTODEPLOY.md](deploy/PRODUCTION-AUTODEPLOY.md).
[deploy/README.md](deploy/README.md) is historical reference, not the current
release procedure. Changes to deployment settings or production require
separate approval and verification.

The effective Timi provider is selected server-side by
[server/utils/aiConfig.ts](server/utils/aiConfig.ts): Polza when configured,
then the explicit branded OpenAI profile, otherwise the generic AI configuration.
A missing or invalid effective configuration can make model-dependent requests
unavailable. The source does not establish which provider or exact model is
running on production; verify the deployed configuration separately without
exposing credentials. See [docs/timi-guide.md](docs/timi-guide.md).

## Project Structure

- `components/base`: global navigation, notifications, cursor, and shared shell
- `components/ui`: reusable form controls and modal primitives
- `components/task`: task creation, filtering, sections, and cards
- `components/branch`: Vue Flow board and branch/milestone editing
- `components/analytics`: progress charts and analytics views
- `stores`: domain state and persistence boundaries
- `composables`: reusable actions, algorithms, and route-domain data such as
  the public roadmap model
- `pages`: route-level composition and route metadata
- `server/api`: health, auth, subscription, payment, cloud-sync, boards, Timi and reminder endpoints
- `server/middleware`: rate limiting, body limits, origin guard, and session revocation
- `server/utils`: security utilities (`clientIp`, `rateLimit`, `sessionGuard`) and domain logic
- `assets/styles`: global tokens, mixins, reset, and shared styles
- `deploy`: nginx, fail2ban, systemd hardening, database backups, and Cloudflare setup

## Documentation

Start at [docs/README.md](docs/README.md) — the map of all project docs:

- [docs/rules/](docs/rules/README.md) — engineering and agent rules (canon, one rule per file)
- [docs/wiki/](docs/wiki/README.md) — architecture, onboarding, module map, mobile client
- [docs/skills/](docs/skills/README.md) — installed agent skills and when to use them
- [docs/design/DESIGN_LANGUAGE.md](docs/design/DESIGN_LANGUAGE.md) — design language

## Engineering Rules

- Keep business mutations in stores or domain composables.
- Keep reusable UI components free of domain-specific state.
- Use existing CSS variables and SCSS mixins instead of introducing local
  design constants.
- Add comments only for non-obvious business rules, algorithmic decisions, or
  compatibility constraints. Prefer clear names for ordinary code.
- Run `npm run check` after changes that affect shared behavior.

## Rendering And SEO

The authenticated product is a client-rendered application and is marked
`noindex`. The public landing page and selected public routes such as the
roadmap, support and subscription pages are SSR/prerendered. The old
`/onboarding` URL redirects to `/`; it is not the indexable product page.
Global metadata, route metadata, `robots.txt`, and the web app manifest live in
[nuxt.config.ts](nuxt.config.ts), route files, and the `public` directory.

## Environment

Runtime secrets belong in `.env` and must never be committed. Copy
`.env.example` to `.env`. `DATABASE_URL` must be a PostgreSQL connection
string with the permissions required by the server's schema initialization and
data operations. The schema includes more than the account, subscription and
sync tables; see [server/utils/ensureSchema.ts](server/utils/ensureSchema.ts)
for the current migrations. Use a separate database for development and tests.

## Security

- **Rate limiting**: Global per-IP limits via `server/middleware/01-rate-limit.ts` in addition to per-endpoint guards. Real client IP is resolved only in `server/utils/clientIp.ts` — never trust `X-Forwarded-For` directly.
- **Body & Origin checks**: Request body size caps and cross-origin write protection (`server/middleware/02-body-limit.ts`, `03-origin-guard.ts`).
- **Session revocation**: Changing the password or signing out everywhere bumps `session_version` in `cof_users`. The `server/middleware/04-session-guard.ts` invalidates older cookies; the version counter is created on startup via `server/utils/ensureSchema.ts`.
- **CSP & edge headers**: CSP is configured in `nuxt.config.ts` (report-only by default, switch with `NUXT_SECURITY_CSP_ENFORCE=1`). HSTS, X-Frame-Options, and other edge headers are managed in `deploy/nginx/snippets/cof-security-headers.conf`.
- **Nginx hardening**: `deploy/harden-server.sh` installs `limit_req`/`limit_conn`, tight `client_max_body_size`, and SSE-safe timeouts. Cloudflare real-IP is available via `deploy/nginx/conf.d/cof-cloudflare-realip.conf` when proxied.
- **Database**: PostgreSQL is locked down and logged via `deploy/postgres/harden-postgres.sh` (see guide in `deploy/postgres/README.md`).
- **Backups**: Daily compressed dumps to `/var/backups/cof`, optional upload to Yandex.Disk / Google Drive (`deploy/install-db-backup.sh` → `/usr/local/bin/cof-db-backup`, see the historical backup notes in `deploy/README.md`). Compressed dump + roles file. Before relying on this recovery path, verify the archive can be read by the intended restore account and that the restored ownership and permissions are correct in an isolated database.

## Verification

```bash
npm run test:security      # static contract checks for all security layers
npm run test:attack        # runtime smoke tests (needs a local server)
npm run load:check         # basic load check (local test target only)
```

Demo workspace data is local and temporary. Authenticated accounts use the
server session and PostgreSQL-backed storage for profile, subscription state,
and sync; paid feature access is checked separately.

Email/password accounts are stored in PostgreSQL with `scrypt` password
hashing. Sync endpoints require an authenticated session whenever the database
is configured.

Google and Yandex OAuth use server-side authorization-code flows with CSRF
state validation and an HttpOnly signed session cookie. Configure
`AUTH_SESSION_SECRET` and the corresponding provider client ID/secret values to
enable their buttons. Register these callback URLs with the providers:

- `https://your-domain/api/auth/google/callback`
- `https://your-domain/api/auth/yandex/callback`

Set `NUXT_PUBLIC_WEB_APP_URL=https://your-domain` so OAuth callbacks and
password-reset links use the public origin. Without provider credentials and
this HTTPS URL, the OAuth buttons remain available but explain that server
login is not configured.
