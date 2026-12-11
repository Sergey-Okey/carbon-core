---
name: cof-frontend-implementation
description: Production-grade Vue and Nuxt implementation for COF Board. Use when building or changing frontend components, screens, responsive layouts, interactions, and motion.
---

# COF Frontend Implementation

## Before coding
- Read the approved design specification and relevant project rules.
- Inspect the nearest existing component and its consumers before creating a new abstraction.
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
- Open the actual screen in a browser at desktop, tablet, and mobile widths.
- Test real interactions, not only static screenshots.
- Inspect console/network errors and overflow.
- Report exact commands and results. A skipped check is `NOT-RUN`, not passed.

## Handoff
List changed files, behavior implemented, responsive states checked, tests run, and remaining risks.
