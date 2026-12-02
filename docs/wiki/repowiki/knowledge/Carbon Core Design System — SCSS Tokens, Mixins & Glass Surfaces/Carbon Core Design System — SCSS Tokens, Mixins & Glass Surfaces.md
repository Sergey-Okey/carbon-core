---
kind: frontend_style
name: Carbon Core Design System — SCSS Tokens, Mixins & Glass Surfaces
category: frontend_style
scope:
    - '**'
source_files:
    - assets/styles/tokens/index.scss
    - assets/styles/tokens/_colors.scss
    - assets/styles/tokens/_typography.scss
    - assets/styles/tokens/_spacing.scss
    - assets/styles/tokens/_radius.scss
    - assets/styles/tokens/_motion.scss
    - assets/styles/tokens/_elevation.scss
    - assets/styles/tokens/_z-index.scss
    - assets/styles/tokens/_agent.scss
    - assets/styles/mixins.scss
    - assets/styles/global.scss
    - assets/styles/fonts.scss
    - assets/styles/variables.scss
    - nuxt.config.ts
    - stylelint.config.mjs
    - docs/design/DESIGN_LANGUAGE.md
---

# Carbon Core Frontend Style System

## Approach

Carbon Core is a Nuxt 4 + Vue application that builds its UI entirely from a hand-authored design system. There is no utility-first framework (Tailwind, UnoCSS) and no component library (shadcn, Vuetify, MUI). The stack is:

- **SCSS** compiled by Vite's built-in SCSS preprocessor.
- **CSS custom properties** (`var(--*)`) as the runtime token surface on `:root` / `.light-theme`.
- **SCSS mixins** in `assets/styles/mixins.scss` for reusable visual patterns (glass, frosted, island, collapse panels, typography, breakpoints).
- **Design tokens** in `assets/styles/tokens/` (colors, spacing, radius, typography, motion, elevation, z-index, agent palette).
- **Stylelint** with `stylelint-config-standard-scss`, `stylelint-declaration-strict-value`, and `stylelint-csstree-validator` enforcing token discipline.
- **Nuxt CSS pipeline**: fonts/reset/global are registered via `nuxt.config.ts` `css:` array; `variables.scss` and `mixins.scss` are auto-imported into every SCSS file through Vite `scss.additionalData`.

Fonts are loaded via `@fontsource`: Inter (latin + latin-ext), Manrope, Space Grotesk, and variable Caveat (loaded fully because landing signatures are Russian).

## Key Files

| File | Role |
|---|---|
| `assets/styles/tokens/index.scss` | Single entrypoint aggregating all token modules |
| `assets/styles/tokens/_colors.scss` | Dark theme defaults on `:root`, light theme overrides under `.light-theme`; defines glass, border, accent, bronze/silver/gold/platinum |
| `assets/styles/tokens/_typography.scss` | Font stack (`Inter, Segoe UI, sans-serif`), text scale, leading, weights, heading tokens, clamp-based display/hero headings |
| `assets/styles/tokens/_spacing.scss` | 4px grid spacing tokens (`--space-1` … `--space-16`) plus semantic sizes (`--panel-padding`, `--touch-target`, `--control-height-*`, island tokens) |
| `assets/styles/tokens/_radius.scss` | `--radius-sm/md/lg/full/xl` plus nested radius variables |
| `assets/styles/tokens/_motion.scss` | Durations (`--duration-fast/normal/slow/emphasized`) and easing curves |
| `assets/styles/tokens/_elevation.scss` | Shadow scale (`--shadow-xs/sm/md/lg`) |
| `assets/styles/tokens/_z-index.scss` | Layer scale (`--z-sticky/modal/dropdown/tooltip/toast`) |
| `assets/styles/tokens/_agent.scss` | Agent-specific palette (canvas, surfaces, ink, panel gradient stops) |
| `assets/styles/mixins.scss` | All reusable SCSS mixins: `glass`, `frosted`, `surface-panel`, `island-shell`, `nest-shell`/`nest-item`, collapse panel primitives, typography mixins, form-control, text helpers, breakpoint mixins (`desktop`/`tablet`/`mobile`/`narrow`), `neon-wait-edge` |
| `assets/styles/global.scss` | Global resets, base element styles, tooltip, page-enter animations, body/background modes, reduced-motion handling, theme class toggles |
| `assets/styles/fonts.scss` | Font imports |
| `assets/styles/variables.scss` | Legacy SCSS `$` variables (fallbacks for build-time values like `$transition-standard`, `$border-radius-*`) |
| `nuxt.config.ts` | Registers CSS assets, injects `variables.scss` + `mixins.scss` globally, sets CSP, theme meta, and early script that applies `light-theme`, `compact-ui`, `data-background-mode`, `data-background-intensity` to `<html>` |
| `stylelint.config.mjs` | Enforces token-only styling |
| `docs/design/DESIGN_LANGUAGE.md` | Authoritative design-language document describing tokens, mixins, components, screen patterns, and "what cannot be done" |

## Architecture and Conventions

### Token layering

Tokens are declared as CSS custom properties on `:root` (dark default) and overridden under `.light-theme`. Short aliases (`--bg`, `--surface`, `--text`, `--accent`, `--success`, `--warning`, `--error`) sit next to the long-form `--color-*` names so components can use either. Semantic tokens (`--ui-border`, `--glass-surface`, `--island-surface`, `--board-card-surface`, `--header-icon`) compose the raw palette into UI roles.

The agent subsystem has its own isolated palette in `_agent.scss` (canvas `#000000`, indigo gradient stops, panel edge/mid/core colors); it overrides standard tokens on its subtree so the same `GlassCard` / `AppBadge` components render correctly inside the agent surface without changes.

### Theme switching

Theme mode is applied at runtime by an inline script in `nuxt.config.ts` that reads `carbon-settings` from `localStorage`, computes light/dark/system/schedule mode, then toggles `html.light-theme`, `html.compact-ui`, and sets `html[data-background-mode]` (`default` | `glass` | `image`) plus `html[data-background-intensity]` (`soft` | `normal` | `contrast`). Background mode controls glass blur intensity and overlay opacity in `global.scss`.

### Surface model

The visual vocabulary centers on three surface types defined as mixins:

- `glass` — translucent panel with `backdrop-filter: var(--glass-filter)` and fallback via `@supports not (backdrop-filter: ...)`.
- `frosted` — opaque matte surface using `--frosted-surface`.
- `surface-panel` — solid panel with `--color-surface-1` and shadow.

A fourth pattern, `island-shell`, composes `nest-shell(--radius-full, --island-pad-block)` with glass, island sizing tokens, and shadow for the bottom navigation dock.

Nested radii follow the formula `inner = max(0px, outer − padding)`, implemented via `nest-shell($radius, $pad)` and consumed by children through `nest-item`.

### Responsive strategy

Breakpoints are encapsulated in four mixins rather than ad-hoc media queries:

| Mixin | Range |
|---|---|
| `desktop` | `min-width: 768px` |
| `tablet` | `768px … 1100px` |
| `mobile` | `max-width: 767px` |
| `narrow` | `max-width: 420px` |

Mobile-first adjustments also include a `font-size: 16px` override inside `form-control` within `@include mobile` to prevent Safari zoom on input focus.

### Component library

Components live under `components/ui/primitives/` (`AppButton`, `AppBadge`, `AppInput`, `AppCheckbox`, `AppSwitch`, `AppSpinner`, `ThemeToggleButton`), `components/ui/forms/`, `components/ui/overlays/`, `components/ui/navigation/`, and `components/ui/feedback/`. They are compositionally built from tokens and mixins — there is no external UI kit.

Icons come from two libraries: Phosphor (`@phosphor-icons/vue`) and Lucide (`lucide-vue-next`). The design language mandates one icon library per screen.

### Motion and accessibility

Motion tokens (`--duration-*`, `--ease-*`, `--transition-*`) centralize timing. Animations respect `prefers-reduced-motion: reduce` (e.g., `no-animations` class, disabled page-enter-stack animations, neon-wait animation suppression). A global `html.no-animations` class disables transitions/animations across the tree. Focus-visible outlines use `color-mix(in srgb, var(--accent) 30%, transparent)` for accessible contrast.

## Conventions and Constraints

### Observed conventions

- Colors, spacing, radius, typography, motion, elevation, and z-index are never written inline in components; they are referenced via `var(--token)`.
- Spacing follows a 4px grid (`--space-1` … `--space-16`); gaps/paddings/margins use these tokens.
- Transitions enumerate specific properties (`background`, `color`, `opacity`, `border-color`) rather than `all`.
- Glass/frosted surfaces go through the `glass` / `frosted` / `surface-panel` mixins.
- Island-style containers use `island-shell`.
- Nested rounded containers use `nest-shell` + `nest-item`.
- Typography uses heading/body/caption mixins (`heading-1/2/3`, `body-text`, `caption-text`, `meta-text`).
- Breakpoints are applied via `@include desktop/tablet/mobile/narrow`.
- Theme switching toggles classes/data attributes on `<html>`; components react via CSS selectors.
- Fonts are loaded exclusively through `@fontsource` packages.

### Enforced rules (via stylelint)

From `stylelint.config.mjs`:

1. **No hex colors in source code** — rule `color-no-hex: true` is active everywhere except `assets/styles/tokens/**/*.scss` (where hex is allowed for defining the canonical palette).
2. **Colors must come from tokens or computed functions** — `scale-unlimited/declaration-strict-value` requires `color`, `background-color`, `border-color`, `fill`, `stroke`, `outline-color` to resolve to `var(...)`, `color-mix(...)`, `rgba?()`, or `hsla?()`; keywords like `transparent`, `currentcolor`, `inherit`, `initial`, `unset`, `none` are ignored.
3. **No hardcoded pixel spacing** — `padding`, `margin`, `gap`, and their directional/block/inline variants reject any value matching `/^([2-9]|[1-9]\d+)px$/` (so `0` and `1px` borders remain allowed).
4. **No `transition: all` or `will-change: all`** — both are disallowed via `declaration-property-value-disallowed-list`.
5. **No `border-radius: 999px`** — use `var(--radius-full)` instead.
6. **CSSTree validation** — enabled with ignores for SCSS at-rules (`include`, `mixin`, `if`, `else`, `each`, `return`, `use`, `extend`) and vendor-prefixed `mask` / `backdrop-filter` properties; disabled for `.vue` and `.scss` files in overrides.
7. **Selector/class/id naming patterns are disabled** — `selector-class-pattern`, `selector-id-pattern`, `selector-pseudo-class-no-unknown` (with `deep`, `global`, `slotted` ignored).

### Documented prohibitions (from `docs/design/DESIGN_LANGUAGE.md`)

- No UI libraries or utility frameworks: Tailwind, Headless UI, shadcn, Element, Vuetify, MUI.
- No new hex colors or new tokens without explicit request; derive variations via `color-mix` from existing tokens.
- No hardcoded `px` in padding/margin/gap/radius (except `0` and `1px` borders).
- No `border-radius: 999px` — use `var(--radius-full)`.
- No `transition: all` and `will-change: all`.
- No `overflow-wrap: anywhere` / `word-break: break-all` on headings.
- No `v-html` with unescaped user text.
- No second chart library alongside the chosen one; no mixing Phosphor and Lucide on one screen.
- No two equal accents on one screen — only one primary action.
- No second loading indicator: `AppSpinner` (circle) for buttons/widgets, `DotSphereLoader` (sphere) for page transitions.
- No double padding on `GlassCard` plus inner padding; use `no-padding` when the child sets `--node-pad`.

### Verification gates

- Visual regression via Playwright snapshots in `tests/e2e/visual.spec.ts-snapshots/` (hero/board/tasks/analytics/focus × desktop/tablet/mobile).
- Style linting via `npm run lint:styles` (stylelint).
- HTML validation via `npx html-validate`.
- Type checking via `npm run typecheck`.
- Screenshot capture via `npm run shot -- --path <route>`.