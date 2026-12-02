---
kind: dependency_management
name: npm Dependency Management with Lockfile and Engine Pinning
category: dependency_management
scope:
    - '**'
source_files:
    - package.json
    - package-lock.json
    - .nvmrc
---

## System / Approach

Carbon Core uses **npm** as its sole package manager for both runtime dependencies (Nuxt app, Vue ecosystem, PostgreSQL client, animations) and development tooling (Vitest, Playwright, ESLint, Stylelint, TypeScript). There is no monorepo workspace — a single `package.json` at the repository root declares everything.

## Key Files

- `package.json` — dependency manifests, scripts, engine constraints, overrides, and allowScripts policy.
- `package-lock.json` — npm lockfile that pins every transitive dependency to exact versions; this is the source of truth for reproducible installs.
- `.nvmrc` — declares Node.js `20.19.0` for local developer environments.
- `scripts/dev-safe.mjs` — wrapper invoked by `npm run dev`/`dev:local`, used to enforce environment safety before starting Nuxt.

## Architecture & Conventions

### Version ranges vs. pinning
Runtime dependencies use caret (`^`) ranges in `dependencies` and `devDependencies` (e.g. `"nuxt": "^4.6.2"`, `"vue": "^3.5.44"`, `"vitest": "^5.0.5"`). The actual resolved versions are fixed by `package-lock.json`. This allows patch/minor updates during normal `npm install` while keeping CI deterministic via the lockfile.

### Node.js version enforcement
Two mechanisms constrain the runtime:
1. `package.json` `engines.node` requires `>=22.22.3`.
2. `.nvmrc` pins `20.19.0` for local development.
These two values differ — the engines field is stricter than the nvm file — so developers using `.nvmrc` will need to upgrade their local Node to satisfy the `engines` constraint.

### Dependency overrides
The `overrides` field forces `esbuild` to `0.28.2` across the entire dependency tree, overriding whatever version any transitive dependency requests. This is an explicit workaround for a known incompatibility between Nuxt 4's build pipeline and esbuild.

### Script execution policy
The `allowScripts` field explicitly whitelists postinstall/native scripts for two packages:
- `unrs-resolver@1.12.2`
- `esbuild@0.28.2`
All other packages' postinstall scripts are blocked by default. This is a security-oriented convention enforced by npm's script policy.

### No vendoring or private registry
There is no `vendor/` directory, no `.npmrc` with `registry=` or `//npm.pkg.github.com/:_authToken=`, no `GOPRIVATE` equivalent, and no custom registry configuration. All packages resolve from the public npm registry.

### Scripts as the entry point
Most commands go through `npm run <script>` rather than invoking binaries directly (e.g. `node node_modules/nuxt/bin/nuxt.mjs build` is wrapped by the `build` script). This centralizes invocation and makes it easy to swap implementations without changing call sites.

## Constraints Observed

- Only one package manager is used: **npm** (no pnpm/yarn/bun configuration).
- Transitive dependency versions are locked via `package-lock.json`; committing this file is required for reproducible builds.
- Native/scripted dependencies must be individually whitelisted under `allowScripts` to run postinstall hooks.
- The `engines.node` field enforces a minimum Node version at install time when npm respects the engines field.
- `esbuild` is pinned globally via `overrides` regardless of what sub-dependencies request.