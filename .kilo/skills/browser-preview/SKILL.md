---
name: browser-preview
description: Live browser preview and visual regression for Nuxt 3 apps. Uses Playwright for screenshots, dev server management, and viewport testing.
---

# Browser Preview Skill

## Tools Available
- **Playwright** (recommended): `npx playwright install chromium` — headless Chromium, multi-viewport screenshots, PDF, network capture
- **Nuxt DevTools**: Built-in at `/__nuxt_devtools__` — component tree, state, routes, performance
- **Vite Preview**: `npm run preview` — production build preview

## Quick Start

### 1. Install Playwright (once)
```bash
npx playwright install chromium
```

### 2. Start dev server + capture
```bash
# Terminal 1: Start dev server
npm run dev:local

# Terminal 2: Run Playwright script
npx playwright screenshot --viewport-size=1280,720 http://localhost:3005 screenshot.png
```

### 3. Multi-viewport test (desktop/tablet/mobile)
```bash
npx playwright test --project=chromium --grep "viewport"
```

## Project-Specific Scripts

### Dev server management
```bash
# Start in background
npm run dev:local &

# Wait for ready
sleep 5

# Check health
curl -s http://localhost:3005/_health
```

### Viewport matrix (per AGENTS.md)
| Breakpoint | Width | Use Case |
|---|---|---|
| Desktop | ≥1100px | Full board, side panels, multi-column |
| Tablet | 768–1100px | Stacked layout, collapsed tabs |
| Mobile | ≤767px | Single column, bottom sheet, touch targets |

### Screenshot helper (save as `scripts/preview.mjs`)
```javascript
import { chromium } from 'playwright';

const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'mobile', width: 390, height: 844 },
];

const browser = await chromium.launch();
const page = await browser.newPage();

for (const vp of viewports) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto('http://localhost:3005/board', { waitUntil: 'networkidle' });
  await page.waitForSelector('.branch-flow-wrapper', { timeout: 10000 });
  await page.screenshot({ path: `preview-${vp.name}.png`, fullPage: true });
}

await browser.close();
console.log('Screenshots saved');
```

## Visual Regression
- Baseline images in `tests/visual/baseline/`
- Diff threshold: 0.1% pixel difference
- Run: `npm run test:visual` (configure in `playwright.config.ts`)

## Nuxt DevTools Tips
- Open: `http://localhost:3005/__nuxt_devtools__`
- **Components**: Inspect `BranchNode`, `MilestoneNode`, `BoardControls` props/state
- **State**: Pinia stores (`branches`, `tasks`, `settings`)
- **Timeline**: Vue Flow render cycles, layout thrashing
- **Network**: API calls to `/api/boards/*`, `/api/sync`

## Debugging Board Issues
1. **Layout shift**: Open DevTools → Elements → `.vue-flow__viewport` → check transform
2. **Z-index conflicts**: Search `z-index` in CSS, use `--z-*` tokens
3. **Handle hit areas**: Inspect `.vue-flow__handle` → computed styles → `width/height`
4. **Auto-layout animation**: Toggle `.is-auto-layouting` class in DevTools

## CI Integration (GitHub Actions)
```yaml
- name: Install Playwright
  run: npx playwright install --with-deps chromium
- name: Build
  run: npm run build
- name: Preview server
  run: npm run preview -- --port 4173 &
- name: Visual tests
  run: npx playwright test
```