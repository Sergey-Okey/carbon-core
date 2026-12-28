---
name: cof-product-design
description: Evidence-led product design and art direction for COF Board. Use for new screens, major UI changes, UX flows, layout decisions, visual refreshes, and design reviews.
---

# COF Product Design

## Mission
Design interfaces that make the user's next action obvious, reduce cognitive load, and feel deliberately crafted. Visual polish is not a substitute for product clarity.

## Owner references
Start with `docs/design/references/README.md` after identifying the task. For UI, inspect the relevant original image and name the specific hierarchy, spacing or control pattern that helps the user. Keep COF tokens and validate interactions against real products. A still image alone cannot confirm behavior.

For Instagram carousels use `docs/design/references/instagram/infographics.md` to plan the cover, slide sequence and closing action. For Shorts and Reels use `docs/design/references/instagram/video.md` to select the framing, caption rhythm and product demonstration. Cite the chosen example and the adaptation. Keep campaign styling separate from the product UI.

## Required sequence for UI
1. Identify the user, trigger, task, desired outcome, and failure points. If the task is unclear, inspect the current product and ask only for a decision that cannot be inferred.
2. Audit the existing screen and nearby flows. Record what works, what fails, and what must remain unchanged.
3. Use `docs/skills/cof-agent-sources/SKILL.md` for the relevant workflow. Compare 2–3 real products for significant UI changes. Select 21ar/open-ui for interactions, Affect UI for component states and Open WebUI for Timi chat flows. Record URLs, access date and the observation behind each decision.
4. Form a design hypothesis. For meaningful concept work, sketch two distinct directions and select one using user value, clarity, feasibility, consistency, and distinctiveness. For a small fix, go directly to the best solution.
5. Specify hierarchy, layout, responsive behavior, content, components, interaction states, accessibility, and acceptance criteria.
6. Review real content and interactions via Browser Use in an open tab following `docs/skills/live-browser-check.md`. Record untested scenarios.

## Visual quality rubric
Score each dimension 0–5 and explain any score below 4:
- Product clarity: purpose and next action are immediately clear.
- Hierarchy: primary, secondary, and tertiary information have distinct weight.
- Composition: alignment, rhythm, density, and whitespace feel intentional.
- Typography: readable scale, line length, weight, and wrapping.
- Color and contrast: semantic use, hierarchy, WCAG 2.2 AA.
- Component craft: consistent controls, states, feedback, and affordances.
- Responsive quality: mobile is composed for its constraints, not merely compressed.
- Distinctiveness: recognizable COF character without decorative noise.

A screen is not approved with any critical dimension below 3. Do not average away a critical failure.

## COF constraints
- Read `docs/design/DESIGN_LANGUAGE.md` and inspect actual tokens/components before proposing styles. Code is authoritative if documentation is stale.
- Preserve the existing visual identity unless the task explicitly asks to change it.
- Use existing tokens and mixins. If they block a materially better solution, propose a system-level token/component change instead of hardcoding a local exception.
- Avoid the generic AI dashboard pattern: card piles, arbitrary gradients, glow, oversized headings, fake data, meaningless badges, and decorative animation.
- Do not use cards unless grouping, containment, or interaction hierarchy requires them.
- Every animation must communicate state, causality, or orientation. Respect reduced motion.
- Never invent metrics, testimonials, product capabilities, or user data.

## Deliverable
Return: user problem; evidence/references; chosen concept and rationale; screen structure; responsive rules; component/state inventory; acceptance criteria; unresolved questions.
