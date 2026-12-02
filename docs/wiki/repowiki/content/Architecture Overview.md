# Architecture Overview

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [package.json](file://package.json)
- [nuxt.config.ts](file://nuxt.config.ts)
- [app.vue](file://app.vue)
- [server/api/health.get.ts](file://server/api/health.get.ts)
- [server/middleware/01-rate-limit.ts](file://server/middleware/01-rate-limit.ts)
- [server/middleware/04-session-guard.ts](file://server/middleware/04-session-guard.ts)
- [server/api/sync.get.ts](file://server/api/sync.get.ts)
- [server/api/sync.post.ts](file://server/api/sync.post.ts)
- [server/utils/syncStorage.ts](file://server/utils/syncStorage.ts)
- [server/utils/database.ts](file://server/utils/database.ts)
- [stores/auth.store.ts](file://stores/auth.store.ts)
- [stores/tasks.store.ts](file://stores/tasks.store.ts)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Security Boundaries](#security-boundaries)
9. [Deployment Topology and Environments](#deployment-topology-and-environments)
10. [Scalability Considerations](#scalability-considerations)
11. [Troubleshooting Guide](#troubleshooting-guide)
12. [Conclusion](#conclusion)

## Introduction
Carbon Core is a full-stack productivity platform that combines a Vue 3 frontend with an H3-based backend. It manages tasks, habits, goals, focus sessions, rewards, progress analytics, collaborative boards, AI-assisted workflows, and cloud synchronization. The application follows a modular monolith architecture: the frontend owns UI components and Pinia stores, while the server exposes typed API routes backed by PostgreSQL for persistence, authentication, subscriptions, backups, and sync state.

The system supports both client-rendered SPA behavior for authenticated product pages and SSR/prerendering for public marketing and onboarding content. Real-time collaboration uses Server-Sent Events through board live endpoints, while long-running cloud synchronization uses debounced polling and optimistic local state.

## Project Structure
The repository is organized by feature and layer:

- Frontend UI: `components/` contains domain-specific views such as task cards, branch boards, analytics widgets, AI agent panels, auth screens, and shared primitives.
- State management: `stores/` defines Pinia stores for authentication, tasks, branches, tags, user profile, settings, notifications, and UI state.
- Composables: `composables/` provides reusable actions like friend integration, shared board synchronization, device tilt, feedback, and mobile layout helpers.
- Pages and layouts: `pages/` and `layouts/` define route-level composition and global shell layouts.
- Backend API: `server/api/` groups H3 routes by domain: authentication, boards, friends, reviews, subscription, backup, health, and sync.
- Server middleware and utilities: `server/middleware/` implements rate limiting, body limits, origin guard, session guards, and CORS; `server/utils/` contains database access, OAuth, sync storage, payload validation, security helpers, and runtime mode detection.
- Configuration and deployment: `nuxt.config.ts`, `deploy/`, scripts, Docker configuration, Nginx hardening, systemd services, and database backup tools.

```mermaid
graph TB
Client["Browser<br/>Vue 3 + Nuxt"] --> Router["Nuxt Routes<br/>SSR for public pages<br/>SPA for authenticated app"]
Client --> Stores["Pinia Stores<br/>auth, tasks, branches, tags, user, ui"]
Client --> Api["H3 API Routes<br/>auth, boards, sync, backup, health"]
Api --> Middleware["Server Middleware<br/>rate limit, body limit, origin guard, session guard"]
Api --> Utils["Server Utilities<br/>sync storage, database, oauth, schema"]
Utils --> Database["PostgreSQL<br/>users, subscriptions, sync_state"]
```

**Diagram sources**
- [nuxt.config.ts:41-119](file://nuxt.config.ts#L41-L119)
- [server/middleware/01-rate-limit.ts:18-29](file://server/middleware/01-rate-limit.ts#L18-L29)
- [server/middleware/04-session-guard.ts:13-34](file://server/middleware/04-session-guard.ts#L13-L34)
- [server/utils/database.ts:34-89](file://server/utils/database.ts#L34-L89)

**Section sources**
- [README.md:55-70](file://README.md#L55-L70)
- [nuxt.config.ts:41-119](file://nuxt.config.ts#L41-L119)

## Core Components
The system is built around four main layers:

1. **Frontend UI Layer**: Vue components render tasks, boards, analytics, AI agents, auth flows, and shared UI primitives. Components are mostly presentational and delegate business mutations to stores or composables.
2. **State Management Layer**: Pinia stores own domain state such as authentication, tasks, branches, tags, user profile, settings, and UI state. Stores persist selected data to `localStorage` and coordinate with the backend via `$fetch`.
3. **Backend API Layer**: H3 routes expose REST endpoints for authentication, board operations, friends, reviews, subscription status, backups, health checks, and cloud sync.
4. **Persistence Layer**: PostgreSQL stores user accounts, subscriptions, and sync payloads. A lightweight SQL client wraps connection pooling, SSL options, timeouts, and error recovery.

Key responsibilities:
- Authentication handles local and cloud modes, email/password login, OAuth callbacks, email verification, session refresh, logout everywhere, and profile updates.
- Task management tracks creation, completion, archiving, restoration, daily resets, history, completion logs, and milestone interactions.
- Cloud sync builds workspace snapshots, debounces pushes, detects empty overwrites, restores from backups, and maintains sync status.
- Health and schema checks report runtime mode, database reachability, schema readiness, shared board support, and available OAuth providers.

**Section sources**
- [stores/auth.store.ts:91-225](file://stores/auth.store.ts#L91-L225)
- [stores/tasks.store.ts:37-143](file://stores/tasks.store.ts#L37-L143)
- [app.vue:355-471](file://app.vue#L355-L471)
- [server/api/health.get.ts:12-51](file://server/api/health.get.ts#L12-L51)

## Architecture Overview
Carbon Core uses a modular monolith where each domain has its own folder, store, component group, and API routes. The frontend composes UI from small components and delegates mutations to stores. Stores call H3 endpoints through a shared backend helper. The server validates requests, enforces security policies, persists data to PostgreSQL, and returns normalized responses.

```mermaid
graph TB
subgraph "Frontend"
UI["Vue Components<br/>tasks, boards, analytics, ai, auth"]
Stores["Pinia Stores<br/>auth, tasks, branches, tags, user, ui"]
App["Application Root<br/>app.vue lifecycle"]
end
subgraph "Backend"
Routes["H3 API Routes<br/>auth, boards, sync, backup, health"]
Mw["Middleware<br/>rate limit, body limit, origin guard, session guard"]
Utils["Utilities<br/>syncStorage, database, oauth, schema"]
end
subgraph "Data"
PG["PostgreSQL<br/>cof_users, cof_subscriptions, cof_sync_state"]
end
UI --> Stores
Stores --> Routes
App --> Stores
Routes --> Mw
Routes --> Utils
Utils --> PG
```

**Diagram sources**
- [app.vue:51-76](file://app.vue#L51-L76)
- [nuxt.config.ts:41-119](file://nuxt.config.ts#L41-L119)
- [server/api/sync.get.ts:8-19](file://server/api/sync.get.ts#L8-L19)
- [server/api/sync.post.ts:10-46](file://server/api/sync.post.ts#L10-L46)
- [server/utils/syncStorage.ts:64-117](file://server/utils/syncStorage.ts#L64-L117)
- [server/utils/database.ts:34-89](file://server/utils/database.ts#L34-L89)

## Detailed Component Analysis

### Authentication Flow
Authentication supports two modes:
- Cloud mode: server-side session, PostgreSQL-backed accounts, OAuth providers, email verification, and subscription state.
- Local mode: in-memory/local storage users for development or offline scenarios.

The frontend initializes the auth store, calls `/api/auth/session`, applies server user data, and keeps the session consistent across stores. Session revocation is enforced by a server middleware that invalidates expired sessions.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant AuthStore as "Auth Store"
participant Api as "H3 /api/auth/*"
participant Guard as "Session Guard"
participant DB as "PostgreSQL"
Browser->>AuthStore : init()
AuthStore->>Api : GET /api/auth/session
Api->>Guard : validate session
Guard-->>Api : current or 401
Api-->>AuthStore : { user, subscription }
AuthStore->>AuthStore : applyServerUser()
AuthStore->>AuthStore : persistSession()
Note over AuthStore,DB : Cloud mode uses server session and database
```

**Diagram sources**
- [stores/auth.store.ts:186-225](file://stores/auth.store.ts#L186-L225)
- [stores/auth.store.ts:256-386](file://stores/auth.store.ts#L256-L386)
- [stores/auth.store.ts:388-471](file://stores/auth.store.ts#L388-L471)
- [server/middleware/04-session-guard.ts:13-34](file://server/middleware/04-session-guard.ts#L13-L34)

**Section sources**
- [stores/auth.store.ts:91-225](file://stores/auth.store.ts#L91-L225)
- [stores/auth.store.ts:256-471](file://stores/auth.store.ts#L256-L471)
- [server/middleware/04-session-guard.ts:7-34](file://server/middleware/04-session-guard.ts#L7-L34)

### Task Management and Analytics
The task store owns tasks, deleted tasks, completion history, completion logs, and purged IDs. It enforces type limits, daily habit rules, archive/reopen logic, milestone refreshes, and reconciliation between completion events and daily counts.

```mermaid
flowchart TD
Start(["Task Mutation"]) --> Validate["Validate task type and limits"]
Validate --> AddOrUpdate{"Add or update?"}
AddOrUpdate --> |Add| Create["Create task with id and timestamps"]
AddOrUpdate --> |Update| Update["Patch fields and updatedAt"]
Create --> Hydrate["Hydrate defaults and links"]
Update --> Hydrate
Hydrate --> Milestones["Refresh milestones"]
Milestones --> Persist["Persist via Pinia and sync"]
Persist --> End(["Done"])
```

**Diagram sources**
- [stores/tasks.store.ts:113-129](file://stores/tasks.store.ts#L113-L129)
- [stores/tasks.store.ts:145-183](file://stores/tasks.store.ts#L145-L183)
- [stores/tasks.store.ts:337-344](file://stores/tasks.store.ts#L337-L344)

**Section sources**
- [stores/tasks.store.ts:37-143](file://stores/tasks.store.ts#L37-L143)
- [stores/tasks.store.ts:145-344](file://stores/tasks.store.ts#L145-L344)
- [stores/tasks.store.ts:406-499](file://stores/tasks.store.ts#L406-L499)

### Cloud Synchronization
Cloud synchronization is orchestrated at the application root. On mount, it initializes settings and auth, determines whether sync is enabled, fetches the initial cloud workspace, applies it to stores, and then starts debounced background sync. Pushes build a workspace snapshot, compare fingerprints, protect against accidental empty overwrites, and restore from backups when needed.

```mermaid
sequenceDiagram
participant App as "app.vue"
participant Stores as "Pinia Stores"
participant SyncApi as "H3 /api/sync"
participant Storage as "syncStorage"
participant DB as "PostgreSQL"
App->>App : onMounted()
App->>Stores : initialize stores
App->>SyncApi : GET /api/sync?userId
SyncApi->>Storage : readSyncState(userId)
Storage->>DB : SELECT cof_sync_state
DB-->>Storage : stored payload
Storage-->>SyncApi : StoredSyncState
SyncApi-->>App : workspace snapshot
App->>Stores : applyCloudWorkspace()
App->>App : schedule pushToCloud()
App->>SyncApi : POST /api/sync
SyncApi->>Storage : writeSyncState(payload)
Storage->>DB : INSERT/UPDATE cof_sync_state
DB-->>Storage : persisted or conflict
Storage-->>SyncApi : result
SyncApi-->>App : persisted or blocked-empty-overwrite
```

**Diagram sources**
- [app.vue:355-471](file://app.vue#L355-L471)
- [app.vue:554-669](file://app.vue#L554-L669)
- [server/api/sync.get.ts:8-19](file://server/api/sync.get.ts#L8-L19)
- [server/api/sync.post.ts:10-46](file://server/api/sync.post.ts#L10-L46)
- [server/utils/syncStorage.ts:64-117](file://server/utils/syncStorage.ts#L64-L117)

**Section sources**
- [app.vue:105-201](file://app.vue#L105-L201)
- [app.vue:355-471](file://app.vue#L355-L471)
- [app.vue:554-669](file://app.vue#L554-L669)
- [server/api/sync.get.ts:8-19](file://server/api/sync.get.ts#L8-L19)
- [server/api/sync.post.ts:10-46](file://server/api/sync.post.ts#L10-L46)
- [server/utils/syncStorage.ts:64-117](file://server/utils/syncStorage.ts#L64-L117)

### Health and Runtime Mode
The health endpoint reports runtime mode, database configuration, reachability, schema readiness, shared board availability, and OAuth provider metadata. It caches results briefly and degrades gracefully when the database is unreachable.

```mermaid
flowchart TD
Request["GET /api/health"] --> RateLimit["Enforce rate limit"]
RateLimit --> CheckDb["Check database health"]
CheckDb --> SchemaCheck{"Database configured and reachable?"}
SchemaCheck --> |Yes| EnsureSchema["Ensure all schemas exist"]
SchemaCheck --> |No| ReportLocal["Report local or not-configured"]
EnsureSchema --> BuildPayload["Build health payload"]
ReportLocal --> BuildPayload
BuildPayload --> Cache["Cache response briefly"]
Cache --> Response["Return health status"]
```

**Diagram sources**
- [server/api/health.get.ts:12-51](file://server/api/health.get.ts#L12-L51)

**Section sources**
- [server/api/health.get.ts:1-53](file://server/api/health.get.ts#L1-L53)

## Dependency Analysis
The frontend depends on Pinia stores, which depend on backend helpers and H3 endpoints. The backend depends on middleware for security, utilities for validation and persistence, and PostgreSQL for durable state.

```mermaid
graph LR
Components["Vue Components"] --> Stores["Pinia Stores"]
Stores --> BackendHelpers["Backend Helpers"]
BackendHelpers --> ApiRoutes["H3 API Routes"]
ApiRoutes --> Middleware["Server Middleware"]
ApiRoutes --> Utils["Server Utilities"]
Utils --> Database["PostgreSQL"]
```

**Diagram sources**
- [app.vue:51-76](file://app.vue#L51-L76)
- [stores/auth.store.ts:1-10](file://stores/auth.store.ts#L1-L10)
- [server/api/sync.get.ts:1-7](file://server/api/sync.get.ts#L1-L7)
- [server/utils/syncStorage.ts:1-7](file://server/utils/syncStorage.ts#L1-L7)
- [server/utils/database.ts:1-8](file://server/utils/database.ts#L1-L8)

**Section sources**
- [package.json:43-71](file://package.json#L43-L71)
- [nuxt.config.ts:52-56](file://nuxt.config.ts#L52-L56)

## Performance Considerations
- Rendering strategy: Public pages use SSR and prerendering for SEO, while authenticated product pages remain client-rendered to support localStorage, real-time board interactions, and sync.
- Payload extraction is disabled to avoid SPA-shell responses for internal payload routes.
- Vite dependency optimization includes heavy libraries such as Vue Flow, dagre, and Pinia persisted state.
- Database pool settings include connection limits, idle timeout, statement timeout, and automatic pool reset on connection errors.
- Sync pushes are debounced and deduplicated using workspace fingerprints to reduce network load.
- Health endpoint caches results for a short window to reduce repeated database and schema checks.

[No sources needed since this section provides general guidance]

## Security Boundaries
Security is enforced at multiple layers:

- Global rate limiting protects API routes and HTML requests in production.
- Body size limits and origin guards prevent oversized or cross-origin writes.
- Session guard invalidates expired sessions and clears OAuth cookies on revocation.
- CSP headers are configured in Nuxt config and mirrored in Nginx security headers.
- Database credentials and connection strings are validated and sanitized before use.
- Backup and restore flows protect against accidental empty workspace overwrites.

```mermaid
graph TB
Edge["Edge/Nginx<br/>CSP, HSTS, limits"] --> Nuxt["Nuxt Server<br/>routeRules, CSP"]
Nuxt --> H3["H3 Middleware<br/>rate limit, body limit, origin guard"]
H3 --> Auth["Auth Routes<br/>session, account, logout"]
H3 --> Sync["Sync Routes<br/>read/write sync state"]
H3 --> Health["Health Route<br/>runtime, db, schema"]
Auth --> DB["PostgreSQL"]
Sync --> DB
```

**Diagram sources**
- [nuxt.config.ts:93-119](file://nuxt.config.ts#L93-L119)
- [server/middleware/01-rate-limit.ts:18-29](file://server/middleware/01-rate-limit.ts#L18-L29)
- [server/middleware/04-session-guard.ts:13-34](file://server/middleware/04-session-guard.ts#L13-L34)
- [server/utils/database.ts:12-25](file://server/utils/database.ts#L12-L25)

**Section sources**
- [README.md:100-108](file://README.md#L100-L108)
- [server/middleware/01-rate-limit.ts:1-31](file://server/middleware/01-rate-limit.ts#L1-L31)
- [server/middleware/04-session-guard.ts:1-35](file://server/middleware/04-session-guard.ts#L1-L35)
- [nuxt.config.ts:8-31](file://nuxt.config.ts#L8-L31)

## Deployment Topology and Environments
The application runs as a Node process produced by Nuxt. In development, a safe dev script can start a local server on a configurable port. Production builds output a server entry point that is started with `npm start`. Environment variables control runtime mode, database URL, OAuth providers, SMTP settings, AI engine configuration, and security flags.

Typical deployment topology:
- Reverse proxy (Nginx) with hardened headers, request limits, and optional Cloudflare real-IP handling.
- Application process managed by systemd with hardening configuration.
- PostgreSQL instance hardened with restricted roles, logging, and backups.
- Optional Cloudflare Workers proxy for AI model requests when direct OpenAI-compatible endpoints are blocked.

```mermaid
graph TB
CF["Cloudflare<br/>DNS, WAF, optional AI proxy"] --> Nginx["Nginx<br/>security headers, limits"]
Nginx --> App["Nuxt/H3 App<br/>Node process"]
App --> DB["PostgreSQL<br/>users, subscriptions, sync_state"]
App --> Email["SMTP Provider<br/>verification, password reset"]
App --> AI["AI Engine<br/>OpenAI/OpenRouter/Cloudflare Workers AI"]
```

**Diagram sources**
- [package.json:38-41](file://package.json#L38-L41)
- [nuxt.config.ts:57-91](file://nuxt.config.ts#L57-L91)
- [README.md:36-53](file://README.md#L36-L53)

**Section sources**
- [README.md:36-53](file://README.md#L36-L53)
- [package.json:38-41](file://package.json#L38-L41)
- [nuxt.config.ts:57-91](file://nuxt.config.ts#L57-L91)

## Scalability Considerations
- Connection pooling: PostgreSQL pool size is configurable via environment variables, with bounded idle and connection timeouts.
- Write safety: Sync writes retry up to a fixed number of attempts and back off on conflicts, reducing lost updates under contention.
- Empty overwrite protection: Writes that would replace non-empty workspace state with an empty payload are blocked unless explicitly requested, preventing accidental data loss.
- Caching: Health endpoint caches results for a short interval to reduce repeated database and schema checks.
- Debounced sync: Background sync is throttled to avoid excessive network traffic and server load.
- Modular monolith: Domain boundaries keep coupling low, making it easier to extract high-traffic domains into separate services later if needed.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and diagnostics:

- Cloud sync fails or shows offline:
  - Check browser online/offline state and network connectivity.
  - Verify authentication mode and session validity.
  - Inspect sync status transitions and error cooldowns.
  - Use the retry mechanism and manual retry callback exposed by sync status.

- Workspace appears collapsed after sync:
  - The application detects significant data loss and offers a restore from server backup.
  - Confirm whether local changes were intentionally cleared.
  - Restore from backup and reload the page.

- Database unavailable:
  - Health endpoint reports degraded status when the database is unreachable.
  - Database pool is reset automatically on connection errors.
  - Verify `DATABASE_URL`, SSL settings, and network access.

- Session expired:
  - Session guard clears OAuth session and returns 401 when session version does not match.
  - Force re-authentication or sign out everywhere.

**Section sources**
- [app.vue:512-552](file://app.vue#L512-L552)
- [app.vue:554-669](file://app.vue#L554-L669)
- [server/api/health.get.ts:12-51](file://server/api/health.get.ts#L12-L51)
- [server/utils/syncStorage.ts:119-130](file://server/utils/syncStorage.ts#L119-L130)
- [server/middleware/04-session-guard.ts:13-34](file://server/middleware/04-session-guard.ts#L13-L34)

## Conclusion
Carbon Core is a modular monolith that cleanly separates frontend UI, Pinia state, H3 API routes, and PostgreSQL persistence. It balances developer ergonomics with operational safety: optimistic local state, debounced cloud sync, explicit empty-overwrite protection, robust session handling, and comprehensive security headers. The technology stack—Nuxt 4, Vue 3, Pinia, PostgreSQL, and H3—supports both fast interactive productivity features and reliable server-side operations. Future scaling can extend this foundation by extracting high-traffic domains, adding caching layers, and introducing more granular service boundaries while preserving the current clear separation of concerns.