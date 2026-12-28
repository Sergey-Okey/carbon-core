---
name: cof-frontend-implementation
description: Production-grade Vue and Nuxt implementation for COF Board. Use when building or changing frontend components, screens, responsive layouts, interactions, and motion.
---

# COF Frontend Implementation

## Before coding
- Read the approved design specification and relevant project rules.
- Follow the ECC reuse check in `docs/skills/cof-agent-sources/SKILL.md`. Map the approved reference to a Vue component and its consumers. Use the Thesys OpenUI section for Timi response composition.
- Verify installed framework/library APIs against the project's actual versions and official docs; do not code from memory.
- Confirm the exact files and acceptance criteria. Keep the diff focused.

## Implementation rules
- Use existing Vue/Nuxt patterns, composables, stores, components, tokens, and mixins.
- Separate data/state, behavior, and presentation. Avoid giant components and speculative abstractions.
- Model loading, empty, error, success, disabled, and focus states where applicable.
- Keep keyboard access, semantic HTML, labels, focus visibility, and reduced-motion behavior.
- Use responsive layouts intentionally; do not fix desktop and assume mobile will follow.
- Avoid magic numbers, inline styles, duplicate CSS, `transition: all`, and unbounded watchers.
- Animation should use transform/opacity where practical and should not delay user input.
- Never change UX hierarchy or invent new design patterns without consulting the product designer.

## Verification
- Run only relevant checks during implementation; run the project's required final checks before handoff.
- Test interactions via Browser Use in an open tab at desktop, tablet, and mobile widths following `docs/skills/live-browser-check.md`. Do not capture screenshots or run separate browser scripts.
- Inspect console/network errors and overflow.
- Report exact commands and results. A skipped check is `NOT-RUN`, not passed.

## Handoff
List changed files, behavior implemented, responsive states checked, tests run, and remaining risks.
