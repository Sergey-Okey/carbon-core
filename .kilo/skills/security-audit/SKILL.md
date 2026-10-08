---
name: security-audit
description: Security audit for Nuxt 3 + Nitro: auth, rate limits, CSP, input validation, shared boards, session management
---

# Security Audit Skill

## Project Security Architecture

### Layers
1. **Network**: Nginx (HSTS, X-Frame-Options, CSP enforce, Referrer-Policy, Permissions-Policy)
2. **Application**: Nitro middleware stack (`server/middleware/`)
3. **Business**: Stores + composables (ownership checks, sanitization)
4. **Data**: PostgreSQL (parameterized queries, RLS for shared boards)

### Middleware Chain (order matters)
| File | Purpose | Key Config |
|---|---|---|
| `01-rate-limit.ts` | Global + per-scope limits | `RATE_LIMIT_*` env |
| `02-cors.ts` | CORS for API | `ALLOWED_ORIGINS` |
| `03-origin-guard.ts` | CSRF via Origin/Referer | Allows webhooks (no Origin) |
| `04-session-guard.ts` | Session validation + version | `session_version` in `cof_users` |

## Critical Patterns

### IP Detection (NEVER use `getRequestIP(event, { xForwardedFor: true })`)
```typescript
// ✅ Correct — single source of truth
import { getClientIp } from '~/server/utils/clientIp'
const ip = getClientIp(event)

// ❌ Wrong — client-controlled header chain
const ip = getRequestIP(event, { xForwardedFor: true })
```

### Rate Limiting
```typescript
// Expensive operations: dedicated scope
await enforceRateLimit(event, 'ai-chat', 10, 60_000)      // 10/min
await enforceRateLimit(event, 'sync', 30, 60_000)         // 30/min
await enforceRateLimit(event, 'backup', 5, 300_000)       // 5/5min

// Global fallback in 01-rate-limit.ts covers all /api/**
```

### Body Limits
| Endpoint | Limit | Config |
|---|---|---|
| Default API | 1 MiB | `BODY_LIMIT_API` |
| `/api/sync` | 8 MiB | `BODY_LIMIT_SYNC` |
| `/api/backup*` | 8 MiB | `BODY_LIMIT_BACKUP` |

**Nginx must match**: `client_max_body_size` in `deploy/nginx/cof-board.com.conf`

### Auth & Session
- Session cookie: `HttpOnly`, `Secure`, `SameSite=Lax`
- Version in `cof_users.session_version` — incremented on password change, `POST /api/auth/logout-all`
- Middleware `04-session-guard.ts` invalidates cookies with stale version (1-min cache)
- **Whoever sets session must pass version**: `setOAuthSession(event, user, await getAccountSessionVersion(user.id))`

### Shared Boards Access Control
- Every write checks: `board.role === 'owner' || board.role === 'editor'`
- Presence cursors: scoped to board, no cross-board leakage
- Invite codes: 32-char random, single-use for joining

### Input Validation
- **Server-side only** — client validation is UX, not security
- Zod schemas in `server/utils/validators.ts`
- Sanitize: `DOMPurify` for any HTML (notes, descriptions)
- No `v-html` with user content — use `AppNoteContent` (renders safe markdown)

### CSP (Content Security Policy)
- Defined in `nuxt.config.ts` → `nitro.csp`
- Default: `report-only`
- Enforce: `NUXT_SECURITY_CSP_ENFORCE=1`
- **Adding external host** → update `img-src`, `connect-src`, `script-src` in config

## Audit Checklist (run before release)

### Automated
```bash
npm run test:security    # Unit tests for auth, rate limit, validation
npm run test:attack      # Local attack simulation (requires running server)
npm run load:check       # Load test with rate limit verification
```

### Manual Review
| Area | Check |
|---|---|
| New API endpoint | Has `enforceRateLimit` with dedicated scope? |
| New mutation | Ownership check before `branchesStore.*` / `tasksStore.*`? |
| New form | Server validation schema? Sanitization for rich text? |
| Shared feature | Role check on every write? |
| Env change | Nginx `client_max_body_size` updated? |
| CSP change | `NUXT_SECURITY_CSP_ENFORCE=1` tested in staging? |

### Common Vulnerabilities to Test
1. **IDOR**: `GET /api/boards/:id` without ownership check
2. **Rate limit bypass**: Multiple IPs via `X-Forwarded-For` spoofing
3. **Session fixation**: Login doesn't regenerate session ID
4. **CSRF**: Mutation without Origin/Referer check
5. **XSS**: `v-html` with unsanitized user input
6. **Info leak**: Error stack traces in production responses

## Incident Response
- **Session revocation**: `POST /api/auth/logout-all` → increments `session_version`
- **Rate limit tuning**: Adjust `RATE_LIMIT_*` env vars (no code deploy)
- **CSP violation**: Check report endpoint → update policy
- **Shared board abuse**: Revoke invite code, remove member via `BoardAccessModal`