---
kind: error_handling
name: Nuxt Error Pages, H3 createError, and Toast Notifications
category: error_handling
scope:
    - '**'
source_files:
    - error.vue
    - components/error/ErrorDocPage.vue
    - pages/errordocs/401.vue
    - pages/errordocs/403.vue
    - pages/errordocs/404.vue
    - pages/errordocs/429.vue
    - pages/errordocs/500.vue
    - pages/errordocs/503.vue
    - server/middleware/01-rate-limit.ts
    - server/api/auth/login.post.ts
    - server/api/auth/account.delete.ts
    - server/api/auth/account.patch.ts
    - server/api/auth/email-verification/resend.post.ts
    - server/api/backup.get.ts
    - server/api/ai/act.post.ts
    - composables/useFriends.ts
    - composables/useSharedBoardSync.ts
    - tests/error.page.contract.test.mjs
---

## Approach

Carbon Core uses three complementary layers for error handling:

1. **Server-side HTTP errors** — all Nitro/H3 route handlers throw `createError` from `h3` with an explicit `statusCode` and a human-readable `statusMessage`. There is no custom error class hierarchy; the status code itself is the primary error type.
2. **Client-side fatal error pages** — Nuxt's top-level `error.vue` renders a user-friendly page via the shared `ErrorDocPage` component, mapping each HTTP status to localized copy (eyebrow, title, description, joke) and a primary action (`home` or `reload`). Per-status pages under `pages/errordocs/*.vue` provide SEO-optimized routes for the same content.
3. **User-facing toast notifications** — non-fatal failures in composables surface through a `notifyError` function obtained from `useFeedback`, which pushes messages into the global notification system rather than throwing.

There are no sentinel error objects, no `try/catch` chains that rethrow domain-specific exceptions, and no `panic`/`recover` equivalent. The only place a raw `catch` appears in the server layer is inside the rate-limit utility; API handlers themselves short-circuit on guard conditions by throwing `createError`.

## Key Files

- `error.vue` — Nuxt global error page; maps `statusCode` → `ErrorDoc` (code, eyebrow, title, description, joke, primaryLabel, primaryAction).
- `components/error/ErrorDocPage.vue` — reusable error-page shell used both by `error.vue` and by the per-status pages under `pages/errordocs/`.
- `pages/errordocs/{401,403,404,429,500,503}.vue` — static pages exposing the same `ErrorDocPage` UI with SEO metadata (`robots: 'noindex, nofollow'`).
- `server/api/**/*.ts` — every route handler imports `createError` from `h3` and throws it at validation / auth / configuration failure points.
- `server/middleware/01-rate-limit.ts` — applies `enforceRateLimit`; does not throw but delegates to the rate-limit utility.
- `composables/useFriends.ts`, `composables/useSharedBoardSync.ts` — call `notifyError(...)` (aliased from `useFeedback`) for user-visible failure messages.
- `tests/error.page.contract.test.mjs` — contract test asserting that `error.vue` renders `<ErrorDocPage`, reads `statusCode`, falls back to `docs[500]`, and supports `primary-action`.

## Architecture and Conventions

### Server API errors
Every H3 handler follows the same shape:

```
if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
if (!email.includes('@')) throw createError({ statusCode: 400, statusMessage: 'Email is required' })
// external dependency unavailable
throw createError({ statusCode: 503, statusMessage: 'Cloud accounts are not configured' })
```

Observed status codes across the API surface:
- `400` — malformed input (missing email, missing password, invalid reset data, missing verification code).
- `401` — unauthenticated requests (missing session).
- `402` — payment gate (`account.patch` requires active subscription).
- `404` — unknown OAuth provider, backup not found.
- `429` — returned by the middleware when rate limits are exceeded (handled by `enforceRateLimit`).
- `500` — generic internal error (used as fallback in `error.vue`).
- `503` — optional third-party services not configured (Resend, account database, cloud accounts).

No custom error subclasses exist; the `statusMessage` string is the only payload carried alongside the status code.

### Client error pages
`error.vue` defines a `Record<number, ErrorDoc>` keyed by numeric status codes. For any unknown code it falls back to the `500` entry. Each entry carries:
- `eyebrow` — uppercase label shown above the heading.
- `title` — main heading.
- `description` — explanatory paragraph.
- `joke` — light-hearted note rendered below the description.
- `primaryLabel` + `primaryAction` — button text and either `'home'` (navigate to `/`) or `'reload'` (`window.location.reload()`).

The `ErrorDocPage` component selects one of six inline SVG stickers based on the code (`door`→401, `shield`→403, `couch`→404, `pause`→429, `coffee`→503, default `face`), giving each error a visual identity.

Per-status pages under `pages/errordocs/` duplicate this content for direct URL access and set `definePageMeta({ layout: false })` plus `useSeoMeta({ robots: 'noindex, nofollow' })`.

### User notifications (non-fatal)
Composables obtain `{ success, warning, error: notifyError, push, notificationHistory, removeHistoryItem }` from `useFeedback` and call `notifyError('...')` on expected failure paths (e.g. "Не удалось загрузить друзей", "Войдите в аккаунт", "Слишком много запросов"). These do not throw; they update the global notification store so the user sees a toast.

### Middleware
The numbered middleware pipeline (`01-rate-limit`, `02-body-limit`, `03-origin-guard`, `04-session-guard`, `cors`) runs before route handlers. The rate limiter calls `enforceRateLimit(event, scope, limit, windowMs)` rather than throwing directly; other guards follow the same pattern of early-returning or delegating to utilities.

## Conventions and Constraints

- **Server handlers throw `createError` with an explicit `statusCode` and `statusMessage`** — observed consistently across every file under `server/api/`. No handler returns a plain object to signal failure.
- **Optional service failures use `503`** — Resend, cloud accounts, and the account database all return `503` with a message like `Cloud accounts are not configured` / `Account database is unavailable`, distinguishing transient infrastructure issues from client errors.
- **Validation failures use `400`** — missing fields and malformed inputs map to `400` with a concise `statusMessage`.
- **Auth failures use `401`** — every handler that checks `session` throws `401` with `Authentication required`.
- **The global error page always renders `ErrorDocPage`** — enforced by `tests/error.page.contract.test.mjs`, which asserts the presence of `<ErrorDocPage`, `statusCode`, `docs[500]`, and `primary-action` in `error.vue`.
- **Unknown status codes fall back to the 500 doc** — `error.vue` computes `Number(props.error?.statusCode || 500)` and returns `docs[code] || { ...docs[500], code }`.
- **Error pages are not indexed** — both `error.vue` and each `pages/errordocs/*.vue` set `robots: 'noindex, nofollow'`.
- **Non-fatal user feedback goes through `notifyError`** — composables alias `error` from `useFeedback` as `notifyError` and never throw for expected failures; throwing is reserved for unrecoverable server-side conditions.