# Getting Started

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [package.json](file://package.json)
- [nuxt.config.ts](file://nuxt.config.ts)
- [docker-compose.yml](file://docker-compose.yml)
- [deploy/docker-compose.postgres.yml](file://deploy/docker-compose.postgres.yml)
- [deploy/README.md](file://deploy/README.md)
- [server/utils/database.ts](file://server/utils/database.ts)
- [server/plugins/00-ensure-schema.ts](file://server/plugins/00-ensure-schema.ts)
- [server/utils/ensureSchema.ts](file://server/utils/ensureSchema.ts)
- [scripts/db-up.mjs](file://scripts/db-up.mjs)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
Carbon Core is a full-stack productivity application focused on task management, collaboration, and progress tracking. It is built with Nuxt 4, Vue 3, Pinia, SCSS design tokens, and PostgreSQL for server-side persistence. The app provides:
- Task and goal management
- Collaborative boards with presence and live updates
- Authentication via email/password and OAuth providers
- Subscription and sync features backed by PostgreSQL
- Analytics and focus tools

The project ships with local development tooling, Docker-based Postgres, deployment scripts, and security hardening guides.

**Section sources**
- [README.md:1-13](file://README.md#L1-L13)
- [README.md:55-70](file://README.md#L55-L70)

## Project Structure
At a high level, the repository follows a Nuxt 4 layout:
- `pages`: route-level pages such as authentication, onboarding, profile, and public routes
- `components`: feature-oriented UI components (tasks, branches/board, analytics, auth, base shell)
- `stores`: domain state modules using Pinia
- `composables`: reusable client logic and algorithms
- `server/api`: Nitro API endpoints for auth, boards, friends, subscription, backup, and sync
- `server/middleware`: rate limiting, body limits, origin guard, session guard, CORS
- `server/plugins`: startup plugins including schema initialization
- `server/utils`: database client, schema creation, storage helpers, security utilities
- `assets/styles`: global styles, tokens, mixins, reset
- `deploy`: production deployment, Nginx, systemd, fail2ban, backups, Cloudflare setup
- `scripts`: helper scripts for development, testing, and deployment

```mermaid
graph TB
Client["Browser<br/>Nuxt SPA"] --> Routes["Nuxt Pages<br/>Client-rendered routes"]
Client --> PublicPages["Public SSR Pages<br/>onboarding, roadmap, support"]
Routes --> Api["Nitro Server API<br/>auth, boards, sync, health"]
Api --> Db["PostgreSQL<br/>cof database"]
Api --> Middleware["Server Middleware<br/>rate limit, body limit, origin guard, session guard"]
Api --> Plugins["Startup Plugin<br/>schema ensure"]
```

**Diagram sources**
- [nuxt.config.ts:41-119](file://nuxt.config.ts#L41-L119)
- [server/plugins/00-ensure-schema.ts:5-25](file://server/plugins/00-ensure-schema.ts#L5-L25)

**Section sources**
- [README.md:55-70](file://README.md#L55-L70)
- [nuxt.config.ts:41-119](file://nuxt.config.ts#L41-L119)

## Core Components
This section explains what you need to run Carbon Core and how the core runtime pieces fit together.

### Requirements
- Node.js version 22.22.3 or newer
- PostgreSQL 16 (local Docker or system installation)
- Docker Desktop or compatible Docker engine (for local Postgres)
- Git (optional, for webhook-driven deployments)
- A terminal and basic Unix commands (Windows users can use PowerShell or WSL)

**Section sources**
- [package.json:5-7](file://package.json#L5-L7)
- [docker-compose.yml:1-22](file://docker-compose.yml#L1-L22)

### Installation Steps
1. Clone the repository and enter the project directory.
2. Install dependencies:
   - Run `npm ci` to install exact versions from lockfile.
3. Prepare environment variables:
   - Copy `.env.example` to `.env`.
   - Set `DATABASE_URL` to your PostgreSQL connection string when testing cloud accounts, subscriptions, and sync.
4. Start the local Postgres container:
   - Run `npm run db:up`.
   - This script starts Postgres via Docker Compose, waits for readiness, and writes `DATABASE_URL` and `AUTH_SESSION_SECRET` into `.env`.
5. Start the development server:
   - Run `npm run dev:local`.
   - The local application is available at `http://127.0.0.1:3005`.

**Section sources**
- [README.md:14-23](file://README.md#L14-L23)
- [scripts/db-up.mjs:15-83](file://scripts/db-up.mjs#L15-L83)

### Environment Configuration
Key environment variables used by the application:
- `DATABASE_URL`: PostgreSQL connection string required for cloud features, sync, shared boards, and subscriptions.
- `AUTH_SESSION_SECRET`: Secret used for signed session cookies during authentication flows.
- `COF_LOCAL_DB=1`: Enables local mode where the database is disabled unless explicitly enabled.
- `DATABASE_DISABLED=1`: Forces local mode without a database.
- `NUXT_PUBLIC_WEB_APP_URL`: Public web application URL used for OAuth callbacks and password-reset links.
- Provider credentials:
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - `YANDEX_CLIENT_ID`, `YANDEX_CLIENT_SECRET`
- Email configuration:
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_API_KEY`, `SMTP_API_URL`
- AI engine configuration:
  - `AI_ENGINE`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`, `OPENROUTER_PROXY_URL`, `OPENROUTER_PROXY_SECRET`
- Security flags:
  - `NUXT_SECURITY_CSP_ENFORCE=1` enables strict CSP enforcement during checks.

Runtime configuration is loaded through Nuxt’s runtime config layer and exposed to both server and client contexts where appropriate.

**Section sources**
- [README.md:93-98](file://README.md#L93-L98)
- [README.md:125-136](file://README.md#L125-L136)
- [nuxt.config.ts:57-91](file://nuxt.config.ts#L57-L91)

### Database Initialization
On startup, the Nitro plugin ensures required tables exist if a database is configured:
- Sync state table
- User backup table
- Shared boards and members tables
- Friendships table
- Board presence table
- Reviews table
- Optional migration of existing user tables

If no database is configured, the application runs in local mode and cloud features remain device-only.

```mermaid
flowchart TD
Start(["Application Startup"]) --> CheckDb["Check DATABASE_URL"]
CheckDb --> |Not configured| LocalMode["Local mode<br/>cloud features off-device"]
CheckDb --> |Configured| EnsureSchema["Run ensureAllSchemas()"]
EnsureSchema --> CreateTables["Create missing tables and indexes"]
CreateTables --> Ready["Database schema ready"]
LocalMode --> Ready
```

**Diagram sources**
- [server/plugins/00-ensure-schema.ts:5-25](file://server/plugins/00-ensure-schema.ts#L5-L25)
- [server/utils/ensureSchema.ts:5-155](file://server/utils/ensureSchema.ts#L5-L155)

**Section sources**
- [server/plugins/00-ensure-schema.ts:5-25](file://server/plugins/00-ensure-schema.ts#L5-L25)
- [server/utils/ensureSchema.ts:5-155](file://server/utils/ensureSchema.ts#L5-L155)

### First-Time Run Procedure
1. Start Postgres locally with `npm run db:up`.
2. Verify that `.env` contains `DATABASE_URL` and `AUTH_SESSION_SECRET`.
3. Start the development server with `npm run dev:local`.
4. Open `http://127.0.0.1:3005` in your browser.
5. Create an account using the registration page or authenticate via configured OAuth providers.
6. Explore tasks, create a board, and invite collaborators using shared board invites.

**Section sources**
- [scripts/db-up.mjs:71-83](file://scripts/db-up.mjs#L71-L83)
- [README.md:14-23](file://README.md#L14-L23)

## Architecture Overview
Carbon Core uses a client-rendered Nuxt application with optional pre-rendered public pages. The server exposes REST-like API endpoints for authentication, boards, friends, subscription status, backup, and synchronization. PostgreSQL stores persistent data such as user accounts, subscriptions, sync state, shared boards, and presence information.

```mermaid
graph TB
subgraph "Frontend"
SPA["Nuxt SPA<br/>Vue 3 + Pinia"]
Public["Public SSR Pages<br/>onboarding, roadmap, support"]
end
subgraph "Backend"
Nitro["Nitro Server API"]
Auth["Auth Endpoints"]
Boards["Board Endpoints"]
Sync["Sync Endpoints"]
Health["Health Endpoint"]
end
subgraph "Data Layer"
PG["PostgreSQL"]
end
SPA --> Auth
SPA --> Boards
SPA --> Sync
Public --> Health
Nitro --> PG
```

**Diagram sources**
- [nuxt.config.ts:93-119](file://nuxt.config.ts#L93-L119)
- [README.md:55-70](file://README.md#L55-L70)

## Detailed Component Analysis

### Development Workflow
- Use `npm run dev` or `npm run dev:local` to start the development server.
- Quality checks include TypeScript type checking, building, linting, and HTML validation.
- The default pre-commit check runs type checking and build verification.

```mermaid
flowchart TD
DevStart["npm run dev:local"] --> App["Nuxt Dev Server<br/>port 3005"]
App --> Browser["Open http://127.0.0.1:3005"]
Browser --> Features["Tasks, Boards, Auth, Settings"]
Quality["npm run check"] --> Typecheck["TypeScript typecheck"]
Quality --> Build["Production build"]
```

**Diagram sources**
- [README.md:14-34](file://README.md#L14-L34)
- [package.json:8-41](file://package.json#L8-L41)

**Section sources**
- [README.md:14-34](file://README.md#L14-L34)
- [package.json:8-41](file://package.json#L8-L41)

### Production Workflow
- Build the application and start the Node server.
- The production server listens on port 3000 by default.
- Verify readiness with `GET /api/health`.
- Deployment on VPS uses systemd services, Nginx, fail2ban, and optional Cloudflare.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant CI as "Build System"
participant Server as "Node Server"
participant Nginx as "Nginx Proxy"
participant DB as "PostgreSQL"
Dev->>CI : Push code to stable branch
CI->>Server : npm ci && npm run build
Server->>DB : Ensure schema on startup
Server-->>Dev : Application running on port 3000
Nginx->>Server : Reverse proxy requests
Dev->>Server : GET /api/health
Server-->>Dev : Health response
```

**Diagram sources**
- [README.md:36-49](file://README.md#L36-L49)
- [deploy/README.md:8-40](file://deploy/README.md#L8-L40)

**Section sources**
- [README.md:36-49](file://README.md#L36-L49)
- [deploy/README.md:8-40](file://deploy/README.md#L8-L40)

### Database Client and Pool Management
The database client creates a pooled connection to PostgreSQL with timeouts and SSL options based on environment configuration. It validates the connection string and resets the pool on connection errors.

```mermaid
classDiagram
class DatabaseClient {
+isDatabaseConfigured() boolean
+getDatabase() SqlClient|null
+resetDatabasePool() void
-getDatabaseUrl() string
}
class Pool {
+query(text, values) Promise~rows~
+on(event, handler) void
}
DatabaseClient --> Pool : "creates and manages"
```

**Diagram sources**
- [server/utils/database.ts:1-91](file://server/utils/database.ts#L1-L91)

**Section sources**
- [server/utils/database.ts:1-91](file://server/utils/database.ts#L1-L91)

### Schema Initialization Flow
The startup plugin calls the schema initializer only when a valid database URL is present. The initializer creates all required tables and indexes idempotently.

```mermaid
sequenceDiagram
participant App as "Nitro App"
participant Plugin as "Ensure Schema Plugin"
participant Utils as "ensureAllSchemas()"
participant DB as "PostgreSQL"
App->>Plugin : Initialize plugin
Plugin->>Utils : ensureAllSchemas()
Utils->>DB : CREATE TABLE IF NOT EXISTS ...
DB-->>Utils : Success
Utils-->>Plugin : Result ok
Plugin-->>App : Schema ready
```

**Diagram sources**
- [server/plugins/00-ensure-schema.ts:5-25](file://server/plugins/00-ensure-schema.ts#L5-L25)
- [server/utils/ensureSchema.ts:5-155](file://server/utils/ensureSchema.ts#L5-L155)

**Section sources**
- [server/plugins/00-ensure-schema.ts:5-25](file://server/plugins/00-ensure-schema.ts#L5-L25)
- [server/utils/ensureSchema.ts:5-155](file://server/utils/ensureSchema.ts#L5-L155)

### Basic Usage Patterns for New Users
- Account creation:
  - Register via the registration page.
  - Confirm email if email verification is configured.
  - Log in with email/password or OAuth providers.
- Task management basics:
  - Create tasks, organize them into sections, and filter lists.
  - Use the task toolbar for bulk actions and quick edits.
- Board collaboration:
  - Create a board and share it using invite links.
  - Invite friends or add members to shared boards.
  - Observe real-time presence and cursor positions when collaborating.

These workflows are implemented across pages, components, and server endpoints for authentication, boards, friends, and sync.

**Section sources**
- [README.md:55-70](file://README.md#L55-L70)
- [README.md:125-136](file://README.md#L125-L136)

## Dependency Analysis
Carbon Core depends on:
- Nuxt 4 and Vue 3 for the frontend and server framework
- Pinia for client state management
- PostgreSQL driver (`pg`) for database access
- SCSS and design tokens for styling
- Deployment tooling for Nginx, systemd, fail2ban, and backups

```mermaid
graph LR
Nuxt["Nuxt 4"] --> Vue["Vue 3"]
Nuxt --> Pinia["Pinia"]
Nuxt --> Nitro["Nitro Server"]
Nitro --> Pg["pg Driver"]
Pg --> Postgres["PostgreSQL"]
Styles["SCSS Tokens"] --> UI["UI Components"]
Deploy["Deploy Scripts"] --> System["System Services"]
```

**Diagram sources**
- [package.json:43-71](file://package.json#L43-L71)
- [README.md:6-13](file://README.md#L6-L13)

**Section sources**
- [package.json:43-71](file://package.json#L43-L71)
- [README.md:6-13](file://README.md#L6-L13)

## Performance Considerations
- Keep business mutations in stores or domain composables to maintain clear separation between UI and data logic.
- Reuse CSS variables and SCSS mixins instead of introducing local constants.
- Avoid unnecessary network requests; rely on persisted client state where appropriate.
- For production, enable proper caching headers for static assets and disable caching for API routes.
- Monitor database pool settings and connection timeouts to avoid resource exhaustion under load.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Setup Issues
- **Docker not running**:
  - Symptom: `npm run db:up` fails immediately.
  - Fix: Start Docker Desktop or your Docker engine, then retry.
- **Postgres not ready**:
  - Symptom: Database connection errors after starting containers.
  - Fix: Wait for readiness probe; verify `pg_isready` succeeds.
- **Missing `.env` variables**:
  - Symptom: Cloud features unavailable or session errors.
  - Fix: Ensure `DATABASE_URL` and `AUTH_SESSION_SECRET` are set.
- **OAuth callback failures**:
  - Symptom: OAuth buttons explain server login is not configured.
  - Fix: Configure provider client IDs/secrets and set `NUXT_PUBLIC_WEB_APP_URL` to your HTTPS domain.

**Section sources**
- [scripts/db-up.mjs:15-54](file://scripts/db-up.mjs#L15-L54)
- [README.md:125-136](file://README.md#L125-L136)

### Initial Deployment Problems
- **Port conflicts**:
  - Symptom: Cannot bind to port 3000 or 5432.
  - Fix: Stop conflicting services or change ports in compose files.
- **Database permissions**:
  - Symptom: Schema creation fails due to insufficient privileges.
  - Fix: Ensure the database user can create and update required tables.
- **Security headers and CSP**:
  - Symptom: Mixed content or blocked resources in strict CSP mode.
  - Fix: Align client CSP with server headers and deploy Nginx snippets.

**Section sources**
- [docker-compose.yml:1-22](file://docker-compose.yml#L1-L22)
- [deploy/docker-compose.postgres.yml:1-25](file://deploy/docker-compose.postgres.yml#L1-L25)
- [deploy/README.md:163-241](file://deploy/README.md#L163-L241)

## Conclusion
Carbon Core provides a modern, full-stack foundation for task management and collaborative boards. With Nuxt 4, Vue 3, and PostgreSQL, it supports local development, production deployment, and robust security practices. Follow the installation steps, configure environment variables, initialize the database, and explore the core features to become productive quickly. Use the troubleshooting guide to resolve common setup issues and refer to the deployment documentation for production hardening.

[No sources needed since this section summarizes without analyzing specific files]