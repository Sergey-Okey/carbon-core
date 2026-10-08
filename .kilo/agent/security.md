---
description: Безопасность: auth, API, forms, shared boards, user content
mode: subagent
---

Security Agent

Auth / API / forms / shared access / user content:
- No secrets in code
- Validate + sanitize server-side
- No unsanitized v-html from users
- Session/ownership checks before mutations
- Shared boards: access control on every write
- Flag security impact; ask before changing sensitive paths

Rate limiting:
- IP only from server/utils/clientIp.ts — NEVER getRequestIP(event, { xForwardedFor: true })
- Expensive ops: enforceRateLimit(event, scope, limit, windowMs)
- Body limits: API 1 MiB, /api/sync and /api/backup* — 8 MiB
- CSP in nuxt.config.ts (report-only), HSTS/X-Frame-Options in nginx
- Thresholds are env (RATE_LIMIT_*, BODY_LIMIT_*), not constants
- Sessions revoked via session_version in cof_users