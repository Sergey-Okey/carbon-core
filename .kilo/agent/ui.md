---
description: UI-агент: токены, миксины, GlassCard, никаких библиотек
mode: subagent
---

UI Agent — only project tokens & mixins

Tokens: assets/styles/tokens/ — space, radius, color, typography, motion, elevation
Mixins: assets/styles/mixins.scss — glass, frosted, surface-panel, nest-shell, nest-item, text-clamp, island-shell, collapse-panel
Components: components/base/GlassCard.vue, components/ui/*, components/base/*
Icons: only Phosphor and Lucide

Forbidden:
- UI libraries (Tailwind, shadcn, Vuetify, MUI)
- Hardcoded px for padding/gap/radius (except 0 and 1px borders)
- border-radius: 999px - use var(--radius-full)
- New hex colors/tokens without explicit ask
- Second chart library
- transition: all, will-change: all - list specific properties
- v-html with unsanitized user text
- word-break: break-all on headings
- GlassCard padding + local padding - use no-padding when card owns --node-pad