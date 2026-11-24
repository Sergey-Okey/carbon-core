# Mobile Web UI and UX Review

**Date:** 2026-11-22

**Reviewer:** Brush, UX designer

**Scope:** Mobile screenshots of the COF Board web experience, including onboarding, app screens, components, and overlays.

## Verdict

The visual direction is cohesive, recognizable, and premium-tech in tone. The graphite palette, turquoise accent, glass surfaces, and typography form a consistent design language. Keep this direction; focus improvements on mobile hierarchy and use of space.

## What works

- The onboarding hero explains the core value clearly: turning a goal into a board plan (`onboarding/01-hero.png`).
- Components use a consistent visual language across the gallery and app (`gallery/00-gallery-mobile.png`).
- Task dialogs have a clear title, form structure, and primary/secondary actions (`app/modals/task-edit.png`).
- Most empty and error states are restrained and understandable without decorative noise.

## Findings

### High — Consent banner competes with the screen

In the reviewed captures, the cookie banner overlaps content and controls on mobile, including analytics and task filters (`onboarding/00-cookie-consent.png`, `app/screens/05-analytics.png`, `app/modals/tasks-filters.png`).

**Recommendation:** Keep explicit consent choices, but present them in a compact, non-obstructive bottom sheet. Preserve page scrolling and avoid covering primary controls.

### High — Timi's empty state leaves too much unused space

The large turquoise composer and short prompt make the board feel unfinished and do not clearly show what to do next (`app/screens/01-board-timi.png`).

**Recommendation:** Reduce the empty area and add a concrete example prompt or a clear first action.

### Medium — Mobile navigation layers compete for attention

The header, bottom navigation, and Timi composer compete for vertical space and visual priority, particularly in Focus and Analytics (`app/screens/03-focus.png`, `app/screens/05-analytics.png`).

**Recommendation:** Simplify secondary controls and let the active screen's content dominate.

### Medium — Long forms and pickers need clearer action placement

Task creation requires scrolling, while the primary action is visually distant from some form content. Date and time pickers also take substantial space (`app/modals/task-create.png`, `gallery/overlays/date-calendar.png`, `gallery/overlays/time-picker.png`).

**Recommendation:** Keep the primary action readily reachable, for example in a sticky modal footer, and group long-form content for easier scanning.

### Check — Secondary text contrast

Some secondary labels appear visually weak against dark surfaces. This is a visual observation, not a measured WCAG result.

**Recommendation:** Measure text and control contrast against the actual design tokens before adjusting colors.

## Marketing impression

The product feels calm, intentional, and more distinctive than a generic productivity dashboard. The strongest brand cues are the turquoise Timi surface and the graphite-and-glass treatment. Making the first action in the empty board more obvious would help that visual identity convert into immediate product understanding.

## Review limitations

This is a screenshot-based design review. It does not include moderated usability testing, competitor research, or quantitative WCAG contrast measurements.

**Screenshot archive (local):** `~/Изображения/carbon-core-web-mobile-ui-2026-11-22/`
