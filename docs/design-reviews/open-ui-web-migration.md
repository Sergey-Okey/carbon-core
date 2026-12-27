# Переход веб-интерфейса COF на Open UI

Scope: Nuxt/Vue web. Expo/native, business logic, API, database, subscriptions and production deployment are outside this design migration.

Open UI (21ar/open-ui) is a reference collection, not a Vue component package. Use its DESIGN.md interaction guides to adapt behavior into the existing COF components. Preserve the existing style and tokens. Do not copy external product branding, CSS, or add a second UI framework.

## Shared acceptance criteria

- One interactive component per purpose; retain existing primitives and semantic labels.
- Reuse colors, typography, spacing, radius, elevation and motion from assets/styles/tokens.
- Light/dark and accent theme: no arbitrary gradients, black backing plates, or decorative glow. Keep intentional Timi edge effects.
- Visual anchors: popovers and coachmarks appear next to triggering controls; no unnecessary center dialogs.
- Transitions: preserve target identity, clear interrupted states, restore focus; keyboard, touch and reduced motion.
- Verify every interaction using actual browser entry points on desktop and mobile sizes; do not call a mockup an implementation. Check TypeScript, unit and end-to-end tests, production build and visual screenshots.

## Sequence

| Phase | Existing source | Pattern / result |
|---|---|---|
| 1 | components/guided/PlatformCourse.vue, stores/platformCourse.store.ts | Revolut coachmarks 1966373018 and 1378262786: actual target, backdrop blur around it, short card, progress, keyboard and pause/resume. |
| 2 | components/ui/primitives, components/ui/forms, components/ui/overlays | Shared buttons, inputs, toggles, selection, popovers and dialogs; controlled states and consistent focus/pressed transitions. Perplexity sheet morph 1898572494 is the starting reference for anchored overlays. |
| 3 | components/base/TheHeader.vue, TheNavbar.vue and header components | Preserve navigation layout. Align motion and interactive states; audit profile/notifications click reliability. Phantom tab interaction 1090025629. |
| 4 | components/branch and components/ai | Board tools, cards and Timi composer/response widgets using shared components. Preserve graph geometry, real AI actions and all working logic. ChatGPT orb interaction 1369893032. |
| 5 | components/task, components/calendar | Task/habit creation, date/time editing, completion and swipe/pointer behavior. Things 3 1926076783 and Persist 1947417929. |
| 6 | components/analytics, components/friends, components/settings, components/profile | Cards, progress, filters, settings, sharing states and accessibility; Bevel 1931303281. |

Every phase is a separate reversible change. Keep screenshots and tests as evidence, and release only after approval and green CI. Reference guides are starting points, not prescriptions; review the precise interaction before implementation.

## References

- https://github.com/21ar/open-ui/blob/main/AI.md
- https://github.com/21ar/open-ui/blob/main/guides/references/1966373018/DESIGN.md
- https://github.com/21ar/open-ui/blob/main/guides/references/1378262786/DESIGN.md
- https://github.com/21ar/open-ui/blob/main/guides/references/1898572494/DESIGN.md
