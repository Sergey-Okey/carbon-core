# Core of Life

Core of Life is a Nuxt application for managing tasks, habits, goals, focus
sessions, rewards, and progress analytics.

## Stack

- Nuxt 3 and Vue 3
- Pinia with persisted client state
- Vue Flow for the goal board
- SCSS design tokens and reusable glass surfaces
- Nuxt server API with PostgreSQL persistence for accounts, subscriptions, and sync

## Local Development

```bash
npm ci
copy .env.example .env
npm run dev:local
```

The local application is available at `http://127.0.0.1:3005`.
Set `DATABASE_URL` when testing cloud accounts, subscriptions, and sync.

## Quality Checks

```bash
npm run typecheck
npm run build
npm run check
```

`npm run check` is the required pre-commit verification command. It runs the
strict TypeScript check followed by a production build.

## Production

Build and run the Node server locally:

```bash
npm ci
npm run check
npm start
```

The production server listens on `http://localhost:3000` by default. Verify
readiness with `GET /api/health`.

Production runs as a Node process on the VPS. See `deploy/README.md`.
The agent uses an OpenAI-compatible chat API when `AI_API_KEY` is set.
Production runs on Cloudflare Workers AI (`@cf/qwen/qwen3-30b-a3b-fp8`).
See `deploy/README.md`.
Without a key the API returns 503.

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
- `server/api`: health, auth, subscription, payment, and cloud-sync endpoints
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
`noindex`. The public onboarding route is the indexable product introduction.
Global metadata, route metadata, `robots.txt`, and the web app manifest live in
the Nuxt configuration, route files, and `public` directory.

If public organic acquisition becomes a primary goal, the next architectural
step is moving the public onboarding experience to an SSR or prerendered route
while keeping authenticated application routes client-only.

## Environment

Runtime secrets belong in `.env` and must never be committed. Copy
`.env.example` to `.env`. `DATABASE_URL` must be a PostgreSQL connection
string with permission to create and update the `cof_users`,
`cof_subscriptions`, and `cof_sync_state` tables.

## Security

- **Rate limiting**: Global per-IP limits via `server/middleware/01-rate-limit.ts` in addition to per-endpoint guards. Real client IP is resolved only in `server/utils/clientIp.ts` — never trust `X-Forwarded-For` directly.
- **Body & Origin checks**: Request body size caps and cross-origin write protection (`server/middleware/02-body-limit.ts`, `03-origin-guard.ts`).
- **Session revocation**: Changing the password or signing out everywhere bumps `session_version` in `cof_users`. The `server/middleware/04-session-guard.ts` invalidates older cookies; the version counter is created on startup via `server/utils/ensureSchema.ts`.
- **CSP & edge headers**: CSP is configured in `nuxt.config.ts` (report-only by default, switch with `NUXT_SECURITY_CSP_ENFORCE=1`). HSTS, X-Frame-Options, and other edge headers are managed in `deploy/nginx/snippets/cof-security-headers.conf`.
- **Nginx hardening**: `deploy/harden-server.sh` installs `limit_req`/`limit_conn`, tight `client_max_body_size`, and SSE-safe timeouts. Cloudflare real-IP is available via `deploy/nginx/conf.d/cof-cloudflare-realip.conf` when proxied.
- **Database**: PostgreSQL is locked down and logged via `deploy/postgres/harden-postgres.sh` (see guide in `deploy/postgres/README.md`).
- **Backups**: Daily compressed dumps to `/var/backups/cof`, optional upload to Yandex.Disk / Google Drive (`deploy/install-db-backup.sh` → `/usr/local/bin/cof-db-backup`, see section in `deploy/README.md`). Compressed dump + roles file.

## Verification

```bash
npm run test:security      # static contract checks for all security layers
npm run test:attack        # runtime smoke tests (needs a local server)
npm run load:check         # basic load check
```

Demo mode is local and temporary. Paid accounts use the server session and
PostgreSQL-backed storage for profile, subscription state, and sync.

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
