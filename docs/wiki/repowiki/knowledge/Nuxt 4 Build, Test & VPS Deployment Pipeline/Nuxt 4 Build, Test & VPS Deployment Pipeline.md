---
kind: build_system
name: Nuxt 4 Build, Test & VPS Deployment Pipeline
category: build_system
scope:
    - '**'
source_files:
    - package.json
    - nuxt.config.ts
    - playwright.config.ts
    - vitest.config.ts
    - scripts/release-check.mjs
    - deploy/deploy-from-git.sh
    - deploy/systemd/cof-board.service
    - docker-compose.yml
    - deploy/docker-compose.postgres.yml
---

## What system/approach is used

Carbon Core is a Nuxt 4 full-stack application whose build and deployment pipeline is driven by npm scripts, Node.js tooling, and a self-hosted VPS workflow — there is no Makefile, Dockerfile for the app itself, or CI/CD platform configuration in the repo.

- **Frontend build**: Nuxt (`nuxt.mjs build`) with Vite under the hood; SSR enabled globally but every route except `/` is prerendered via `routeRules`, producing a static `.output/server/index.mjs` entrypoint.
- **Type checking**: `vue-tsc --noEmit` (invoked as `npm run typecheck`), configured through `nuxt.config.ts` (`typescript.strict: true`).
- **Linting**: ESLint 10 (`eslint .`), Stylelint 17 with `stylelint-config-standard-scss`, and HTML-validate against Vue SFCs.
- **Unit tests**: Vitest 5 via `@nuxt/test-utils` in `tests/unit/**/*.spec.ts`.
- **Node-level contract/integrity tests**: Native Node test runner (`node --experimental-strip-types --test tests/*.test.mjs`) covering security, analytics, sync, backup, agents, etc.
- **Visual E2E tests**: Playwright 1.64 against three viewports (desktop 1440×900, tablet 900×1000, mobile 390×844) using pixel-diff snapshots stored under `tests/e2e/visual.spec.ts-snapshots/`.
- **Production runtime**: Systemd-managed Node process running `.output/server/index.mjs` behind nginx on a VPS, deployed from Git via `deploy/deploy-from-git.sh`.

## Key files and packages

- `package.json` — single source of truth for scripts, dependencies, `engines.node >= 22.22.3`, and an `overrides.esbuild = 0.28.2` pin.
- `nuxt.config.ts` — SSR, route rules, CSP policy, runtime config, Vite preprocessor options, module registration.
- `playwright.config.ts` — viewport matrix, `COF_E2E_BASE_URL`, webServer bootstrapped via `npm run dev:local`, traces retained on failure.
- `vitest.config.ts` — Nuxt test environment, unit test include pattern.
- `scripts/release-check.mjs` — gates release by running test → typecheck → build → audit sequentially.
- `deploy/deploy-from-git.sh` — production deploy script (fetch branch, `npm ci`, build, health check, systemd restart).
- `deploy/systemd/cof-board.service` — service definition for `.output/server/index.mjs`.
- `docker-compose.yml` — local Postgres 16 container for development.
- `deploy/docker-compose.postgres.yml` — optional VPS-side Postgres container (commented out in production).

## Architecture and conventions

**Build phases are layered:**

1. `npm run build` invokes Nuxt/Vite, which compiles the app into `.output/server/index.mjs`. Public pages (`/onboarding`, `/roadmap`, `/support`, `/privacy`, `/terms`) are prerendered to static HTML; the root `/` remains client-side SPA.
2. After build, `deploy/deploy-from-git.sh` runs `npm install --omit=dev` inside `.output/server` to prune dev dependencies before systemd starts the process.
3. The systemd unit runs the server bound to `127.0.0.1:3000`; nginx (config at `deploy/nginx/cof-board.com.conf`) terminates TLS and proxies to it.

**Environment-driven modes:**

- `NUXT_SECURITY_CSP_ENFORCE=1` switches CSP from report-only to enforced (mirrored in `nuxt.config.ts`).
- `DATABASE_DISABLED=1` or `NODE_ENV=development` without `COF_LOCAL_DB=1` forces `runtimeMode === 'local'`, disabling the real database.
- `COF_E2E_BASE_URL` overrides the Playwright base URL (default `http://127.0.0.1:3005`).

**Rollback-safe deployment:**

The deploy script keeps a hard-linked copy of the previous `.output` directory (`.output.prev`) and rolls it back if any post-build step fails or the `/api/health` probe does not respond after restart. This guarantees that the filesystem snapshot and the running process always correspond.

**Test orchestration:**

- Visual E2E tests launch their own dev server via Playwright's `webServer.command = 'npm run dev:local'` and share temp output through `TEMP`/`TMP` env vars pointing at `.build-temp`.
- Contract tests in `tests/*.test.mjs` assert on source files (CSP, routes, agent registry, security hardening) rather than against a live server.
- Unit tests use the Nuxt test harness with `restoreMocks: true` and a generous hook timeout (120s).

**Dependency management:**

- Single `package.json` (not a pnpm/yarn workspace); lockfile is committed (`package-lock.json`).
- `engines.node` pins minimum Node version.
- `overrides.esbuild` forces a specific esbuild version across the dependency tree.
- `allowScripts.unrs-resolver` and `allowScripts.esbuild` explicitly permit transitive native builds.

## Conventions and constraints

- **Node version**: `engines.node >= 22.22.3` in `package.json` — enforced by package managers that respect the field.
- **SSR + prerender split**: `nuxt.config.ts` sets `ssr: true` globally but only prerenders the public marketing pages; the main app stays client-rendered because it uses `localStorage`, board collaboration, and live sync.
- **CSP parity rule**: The in-memory CSP policy in `nuxt.config.ts` is documented as a mirror of `deploy/nginx/snippets/cof-security-headers.conf`; a contract test enforces this parity (referenced in the CSP comment block).
- **Release gate**: `scripts/release-check.mjs` runs `test`, `typecheck`, `build`, and `npm audit --omit=dev` in sequence and exits non-zero on the first failure — this is the documented pre-release checklist.
- **Deploy target branch**: `deploy/deploy-from-git.sh` defaults to `COF_DEPLOY_BRANCH=stable` and fetches `origin/$BRANCH`.
- **Service binary**: systemd's `ExecStart` points at `/var/www/cof-board/app/.output/server/index.mjs`, so the Nuxt build artifact path is part of the deployment contract.
- **Health check**: Deploy success requires `curl -sf http://127.0.0.1:3000/api/health` to return 2xx after `systemctl restart cof-board`.
- **Viewport matrix**: Playwright projects are fixed to desktop/tablet/mobile viewports defined in `playwright.config.ts`; adding new breakpoints requires editing both the config and the snapshot naming convention.
- **Local DB**: Development depends on `docker-compose.yml` spinning up Postgres 16 on port 5432 with credentials `cof/cof_local_dev`.
- **VPS Postgres option**: `deploy/docker-compose.postgres.yml` is intentionally commented out in production because the VPS runs system PostgreSQL on `127.0.0.1:5432`.
- **No CI/CD file**: There is no GitHub Actions, GitLab CI, or other CI YAML in the repository; the only automation artifacts are the shell/Node scripts under `scripts/` and `deploy/`.