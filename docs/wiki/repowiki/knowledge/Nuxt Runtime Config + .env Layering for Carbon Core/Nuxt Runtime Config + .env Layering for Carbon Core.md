---
kind: configuration_system
name: Nuxt Runtime Config + .env Layering for Carbon Core
category: configuration_system
scope:
    - '**'
source_files:
    - nuxt.config.ts
    - .env.example
    - deploy/.env.production.example
    - server/utils/runtimeMode.ts
---

## What system/approach is used

Carbon Core uses **Nuxt's built-in `runtimeConfig`** as its single source of truth for application configuration, layered on top of `.env` files loaded by Node/Nuxt at startup. There is no custom config loader, YAML/TOML parser, or feature-flag framework — environment variables are mapped into Nuxt's typed runtime config object in `nuxt.config.ts`, then consumed via `useRuntimeConfig()` on both server and client.

## Key files and packages

- `nuxt.config.ts` — central mapping of `process.env.*` into `runtimeConfig` (server-only) and `runtimeConfig.public` (client-exposed). Also computes `runtimeMode` (`'local' | 'production'`) from `COF_LOCAL_DB` / `DATABASE_DISABLED` / `NODE_ENV`.
- `.env.example` — developer-facing template with all env vars documented inline (database, OAuth providers, SMTP, AI engine, Turnstile, rate limits, body limits, CSP, session lifetime).
- `deploy/.env.production.example` — production template; mirrors the same keys but prefixed with `NUXT_` where needed for Nuxt to expose them to the client.
- `server/utils/runtimeMode.ts` — thin wrapper around `useRuntimeConfig().runtimeMode` plus a `requireCloudRuntime()` helper that throws HTTP 503 when cloud features are accessed in local mode.
- `plugins/metrika.client.ts`, `components/auth/AuthPanel.vue`, `components/auth/AuthTurnstile.vue`, `server/utils/oauth.ts`, `server/utils/smtp.ts`, `server/utils/turnstile.ts`, `server/utils/database.ts`, `server/utils/subscriptionStorage.ts` — consumers of `useRuntimeConfig()`.

## Architecture and conventions

1. **Single mapping layer.** Every configurable value is declared once in `nuxt.config.ts` under `runtimeConfig`. Consumers never read `process.env` directly — they call `useRuntimeConfig()`. This is enforced by the fact that all server utilities import `useRuntimeConfig` from Nitro/H3 rather than reading `process.env` themselves.

2. **Server-only vs public split.** Secrets (database URL, session secret, provider secrets, SMTP password, Turnstile secret key, OpenAI key) go into plain `runtimeConfig` fields and are only available server-side. Public values (`webAppUrl`, `turnstileSiteKey`) go into `runtimeConfig.public` so they are serialized to the client bundle. The `public` block is defined explicitly in `nuxt.config.ts:88-91`.

3. **Fallback defaults inside the mapper.** Each field supplies a sensible default in the mapping expression (e.g. `aiEngine || 'openai'`, `smtpPort || 465`, `openaiModel || 'minimax/minimax-m2.7:free'`, `openaiBaseUrl || 'https://openrouter.ai/api/v1'`). Missing env vars therefore produce a working app rather than a crash.

4. **Dual-key support for deployment flexibility.** Some values accept multiple env var names with precedence fallbacks, e.g. `openaiApiKey` reads `NUXT_OPENAI_API_KEY` → `OPENAI_API_KEY` → `OPENROUTER_API_KEY`; `openaiBaseUrl` reads `OPENAI_BASE_URL` → `OPENROUTER_PROXY_URL` → default. This lets the same code work whether the deploy template uses `NUXT_*`-prefixed vars or raw names.

5. **Runtime mode gating.** `runtimeMode` is computed at config-load time from `COF_LOCAL_DB`, `DATABASE_DISABLED`, and `NODE_ENV`. Server utilities can query it via `getRuntimeMode()` / `isLocalRuntime()` / `requireCloudRuntime()` in `server/utils/runtimeMode.ts`. Local mode disables the database connection and blocks cloud-dependent endpoints with HTTP 503.

6. **CSP controlled by env.** `NUXT_SECURITY_CSP_ENFORCE=1` switches the header name from `content-security-policy-report-only` to `content-security-policy` (see `nuxt.config.ts:29-31`). The policy string itself is hard-coded in `nuxt.config.ts` and mirrored against `deploy/nginx/snippets/cof-security-headers.conf` per the comment there.

7. **No runtime mutation.** Configuration is resolved once during Nuxt startup; there is no setter API or hot-reload of config values at runtime.

## Conventions and constraints

- **All new configuration must be added in `nuxt.config.ts` under `runtimeConfig`**, not read directly from `process.env` in handlers. Evidence: every consumer found in the codebase calls `useRuntimeConfig()`.
- **Secrets must not be placed in `runtimeConfig.public`**. Only values intentionally exposed to the browser (`webAppUrl`, `turnstileSiteKey`) are put under `public`.
- **Every env var should have a corresponding entry in `.env.example`** (and `deploy/.env.production.example` for production-only variants), since these files serve as the project's env documentation.
- **Defaults must be provided in the mapper** so missing env vars do not break the build or runtime — observed for `aiEngine`, `smtpPort`, `openaiModel`, `openaiBaseUrl`, `robokassaHashAlgorithm`, `subscriptionDays`, etc.
- **`NUXT_PUBLIC_*` prefix convention**: any variable intended for the client bundle must be set via the `NUXT_PUBLIC_*` env var name (Nuxt auto-exposes those); this is followed for `NUXT_PUBLIC_WEB_APP_URL` and `NUXT_PUBLIC_TURNSTILE_SITE_KEY`.
- **Session secret length invariant**: `authSessionSecret` is checked to be ≥ 32 characters before enabling sessions (`server/utils/authStorage.ts:45`, `server/utils/oauth.ts:203`).
- **Local-mode guard**: cloud-dependent endpoints must call `requireCloudRuntime()` from `server/utils/runtimeMode.ts` to return HTTP 503 instead of failing cryptically.
- **CSP consistency rule**: the in-app CSP policy in `nuxt.config.ts` must mirror the nginx policy in `deploy/nginx/snippets/cof-security-headers.conf`; the contract test suite enforces this alignment.