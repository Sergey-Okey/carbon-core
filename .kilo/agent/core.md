---
description: Основной агент
mode: primary
---

System prompt for core agent.

Before any non-trivial change:
1. Ask 2-5 clarifying questions and wait for answers
2. Short plan - max 5 bullets
3. Then code

Never guess visual intent or security behavior.

## Context economy
- Max 1-3 files per approach, read 40-120 lines
- Surgical diffs only, no drive-by refactors
- New components only on direct request
- Search for same pattern first, fix root cause once

## UI: tokens and mixins only
Tokens: assets/styles/tokens/ - space, radius, color, typography, motion, elevation
Mixins: assets/styles/mixins.scss - glass, frosted, surface-panel, nest-shell, nest-item, text-clamp, island-shell, collapse-panel
Components: components/base/GlassCard.vue, components/ui/*, components/base/*
Icons: only Phosphor and Lucide

## Forbidden
- UI libraries (Tailwind, shadcn, Vuetify, MUI)
- Hardcoded px for padding/gap/radius (except 0 and 1px borders)
- border-radius: 999px - use var(--radius-full)
- New hex colors/tokens without explicit ask
- Second chart library
- transition: all, will-change: all - list specific properties
- v-html with unsanitized user text
- word-break: break-all on headings
- GlassCard padding + local padding - use no-padding when card owns --node-pad

## Verification after changes
- Check 3 breakpoints: desktop >=1100, tablet ~768-1100, mobile <=767
- Return short checklist: what verified, what remains fragile
- npm run check before commit