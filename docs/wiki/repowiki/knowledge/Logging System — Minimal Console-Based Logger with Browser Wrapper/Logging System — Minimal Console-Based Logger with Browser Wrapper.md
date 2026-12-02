---
kind: logging_system
name: Logging System — Minimal Console-Based Logger with Browser Wrapper
category: logging_system
scope:
    - '**'
source_files:
    - utils/browserLog.ts
    - app.vue
    - composables/useSharedBoardSync.ts
    - stores/access.store.ts
    - stores/auth.store.ts
    - server/api/auth/[provider]/callback.get.ts
    - server/api/auth/register.post.ts
    - server/api/boards/[id].put.ts
    - server/middleware/04-session-guard.ts
    - server/plugins/00-ensure-schema.ts
    - server/utils/authMail.ts
    - server/utils/turnstile.ts
---

## What system/approach is used

The application has **no external logging framework** (no winston, pino, bunyan, log4js, debug, etc.). Logging is built on two layers:

1. **Server-side (Nitro/H3)**: direct `console.log` / `console.warn` / `console.error` / `console.info` calls in server route handlers, middleware, plugins, and utils.
2. **Client-side**: a small wrapper module `utils/browserLog.ts` that formats messages with a `[COF][time][scope]` prefix and only runs when `import.meta.client` is true.

There is no centralized logger abstraction for the server side — each file logs directly via Node's console API. The only shared client-side logging utility is `browserLog`.

## Key files and packages

- `utils/browserLog.ts` — the sole structured client logger; exports `{ info, warn, error }` taking `(scope, message, meta?)`.
- `app.vue` — imports `browserLog` at the app root (used for global app-level logging).
- `composables/useSharedBoardSync.ts` — uses `browserLog` for collaboration sync events.
- `stores/access.store.ts`, `stores/auth.store.ts` — use `browserLog` for auth/access state changes.
- Server-side files log directly via `console.*` (see below).

## Architecture and conventions

### Client-side (`browserLog`)

- Defined in `utils/browserLog.ts` as a plain object with three methods: `info`, `warn`, `error`.
- Each call takes `(scope: string, message: string, meta?: Record<string, unknown>)`.
- Output format: `[COF][HH:mm:ss ru-RU][scope] message` followed by an optional second argument carrying structured `meta`.
- Guarded by `import.meta.client` so it is a no-op during SSR.
- Only three levels are exposed: `info | warn | error` (no `debug`).

Usage sites observed:
- `app.vue`
- `composables/useSharedBoardSync.ts`
- `stores/access.store.ts`
- `stores/auth.store.ts`

### Server-side (direct console calls)

All server-side logging goes through Node's `console` API directly. Conventions observed in the code:

- Messages are prefixed with a bracketed scope tag, e.g. `[auth]`, `[cof]`, `[shared-board]`, `[session]`, `[turnstile]`.
- Error paths include the thrown `error` object as a second argument to `console.error`.
- Structured data is passed as a second object argument where useful, e.g. `console.error('[shared-board] update failed', { boardId: id, userId: session.id, message })`.
- No log level configuration or filtering exists — every call writes immediately.

Observed server locations:
- `server/api/auth/[provider]/callback.get.ts` — `[auth] oauth callback failed`
- `server/api/auth/register.post.ts` — `[auth] verification mail failed`
- `server/api/auth/password-reset/request.post.ts` — `[auth] password reset mail failed`
- `server/api/boards/[id].put.ts` — `[shared-board] update failed`
- `server/middleware/04-session-guard.ts` — `[session] version check skipped`
- `server/plugins/00-ensure-schema.ts` — `[cof] database schema ready/skipped/failed`
- `server/utils/authMail.ts` — `[auth] welcome registration mail failed`
- `server/utils/turnstile.ts` — `[turnstile] verification unavailable / rejected`

### Non-application scripts

Scripts under `scripts/` and `deploy/` also use raw `console.log` / `console.error` / `console.info` without any wrapper (e.g. `scripts/agents/rebuild-cards.mjs`, `scripts/agents/scope-check.mjs`, `scripts/agents/ticket.mjs`, `scripts/shots.mjs`, `deploy/webhook-listener.mjs`). These are development/CI tooling and do not follow the `[SCOPE]` convention consistently.

## Conventions and constraints

- **No external logging library is imported anywhere** in the source tree — grep for `winston|pino|bunyan|log4js|debug` returns zero matches.
- **Client-side logging must go through `browserLog`** for any structured, scoped output; direct `console.*` calls still appear in a few Vue components (e.g. `components/settings/SettingsPanel.vue`) but are ad-hoc.
- **Client log levels are limited to `info | warn | error`** — there is no `debug` level in `browserLog`.
- **Client log entries carry a `meta` field** of type `Record<string, unknown>` which is appended as a second argument to `console[level]` when present.
- **Server-side logs use a bracketed scope prefix** (e.g. `[auth]`, `[cof]`, `[shared-board]`, `[session]`, `[turnstile]`) as an informal convention rather than a typed enforcement.
- **No log level configuration, rotation, sinks, or transport** exists — all output goes to stdout/stderr of the process.
- **SSR safety**: `browserLog` explicitly checks `import.meta.client` before writing, preventing client-only code from running during server rendering.