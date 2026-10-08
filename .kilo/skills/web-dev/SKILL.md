---
name: web-dev
description: Modern web development practices for Nuxt 3 + Vue 3: performance, SSR, composables, type safety, testing
---

# Web Development Skill

## Stack (this project)
- **Framework**: Nuxt 3 (Nitro server, Vite, Vue 3.5)
- **Language**: TypeScript (strict), Vue SFC `<script setup>`
- **State**: Pinia (stores in `stores/*.store.ts`)
- **Styling**: SCSS + CSS variables (tokens in `assets/styles/tokens/`, mixins in `assets/styles/mixins.scss`)
- **Components**: `components/base/` (primitives), `components/ui/` (forms, overlays), `components/{domain}/`
- **Icons**: Phosphor (`@phosphor-icons/vue`) + Lucide (`lucide-vue-next`)
- **Charts**: Custom CSS/SVG + optional `vue-echarts` (not installed)
- **Animation**: `@vueuse/motion`, `utils/countUp.ts`
- **Testing**: `node --test` (`tests/*.test.mjs`), contract UI tests in `tests/uiux.contract.test.mjs`

## Patterns

### Composables (reusable logic)
- Location: `composables/use*.ts`
- Pattern: `export function useFeature() { ... }` returning reactive state + methods
- Examples: `useAutoLayout`, `useSharedBoardSync`, `useBoardClipboard`

### Stores (domain state + persistence)
- Location: `stores/*.store.ts`
- Pattern: `defineStore('name', () => { ... })` with `persist: true` for localStorage
- Cross-store access: `useOtherStore()` inside actions

### Server API (Nitro)
- Location: `server/api/**/*.ts`
- Handlers: `export default defineEventHandler(async (event) => { ... })`
- Validation: `getQuery`, `readBody`, custom validators
- Rate limit: `enforceRateLimit(event, scope, limit, windowMs)` from `server/utils/rateLimit.ts`
- Auth: `requireAuth(event)` from `server/utils/auth.ts`

### Types
- Location: `types/*.types.ts`
- Shared between client/server
- Zod schemas in `server/utils/validators.ts` for runtime validation

## Performance Rules
- **No UI libraries** (Tailwind, Vuetify, etc.) — only tokens/mixins
- **No hardcoded px** — use `--space-*`, `--radius-*`, `--control-height-*`
- **Lazy-load heavy components**: `defineAsyncComponent(() => import('./Heavy.vue'))`
- **Virtualize long lists**: `@vueuse/core` `useVirtualList`
- **Debounce sync**: 300ms for shared-board pushes
- **Image optimization**: Nuxt Image (`<NuxtImg>`) with WebP/AVIF

## Type Safety
- `tsconfig.json`: strict mode, `noUncheckedIndexedAccess`
- `vue-tsc` for Vue SFC type checking
- Run `npm run typecheck` before commit

## Testing
- Unit: `tests/**/*.test.mjs` (native Node test runner)
- Contract UI: `tests/uiux.contract.test.mjs` (tokens, radii, nest-shell, no-padding)
- Security: `npm run test:security`
- Load: `npm run load:check`

## Common Tasks
| Task | Command |
|---|---|
| Dev server | `npm run dev:local` (port 3005) |
| Typecheck + build | `npm run check` |
| Tests | `npm test` |
| Security tests | `npm run test:security` |
| Lint (if configured) | `npm run lint` |