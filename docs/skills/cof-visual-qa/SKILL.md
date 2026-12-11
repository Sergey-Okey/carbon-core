---
name: cof-visual-qa
description: Independent visual, responsive, interaction, and accessibility QA for COF Board. Use after frontend implementation or during design audits.
---

# COF Visual QA

## Independence
Review the acceptance criteria and actual rendered interface. Do not rely on the implementer's self-assessment or code comments. Do not fix product code.

## Test matrix
- Desktop: 1280px or wider.
- Tablet: 768–1100px.
- Mobile: 390px and narrow width when relevant.
- Themes: inspect both supported themes when the change affects colors or surfaces.
- States: default, hover, focus, active, disabled, loading, empty, error, success as applicable.

## Inspect
1. Task completion: can a user complete the intended task without guessing?
2. Hierarchy and visual rhythm: does the eye land on the correct action?
3. Responsive behavior: no clipped content, accidental horizontal scroll, or unreachable controls.
4. Interaction: keyboard, pointer, touch, validation, focus, and feedback.
5. Accessibility: semantic names, contrast, focus visibility, target size, reduced motion.
6. Regression: compare with relevant baseline screenshots and nearby flows.
7. Runtime: console errors, failed requests, broken assets, and layout shifts.

## Severity
- P0: data loss, security, inaccessible core flow, or blocker.
- P1: core task cannot be completed or major content/control is obscured.
- P2: substantial usability or responsive defect with workaround.
- P3: polish issue that does not block task completion.

## Verdict
- `ПРИНЯТО`: all critical criteria pass and no P0/P1 remains.
- `НЕ ПРИНЯТО`: any P0/P1, failed acceptance criterion, or material regression.
- `NOT-RUN`: environment or evidence is unavailable.

Every defect must include viewport, steps, expected result, actual result, severity, and screenshot/trace evidence when available.
