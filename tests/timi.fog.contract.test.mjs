import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileString } from 'sass'

const source = await readFile(new URL('../components/branch/TimiBoardFog.vue', import.meta.url), 'utf8')
const styles = source.match(/<style scoped lang="scss">([\s\S]*?)<\/style>/)[1]
const css = compileString(styles).css
const flow = await readFile(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
const tokens = await readFile(new URL('../assets/styles/tokens/_colors.scss', import.meta.url), 'utf8')

test('canvas fog has a solid themed cover immediately, with transparency only on exit', () => {
  const base = css.match(/\.timi-board-fog\s*\{([^}]+)\}/)[1]
  assert.match(base, /position: absolute;/)
  assert.match(base, /inset: 0;/)
  assert.match(base, /background-color: var\(--color-bg\);/)
  assert.match(base, /opacity: 1;/)
  assert.match(base, /pointer-events: none;/)
  const palette = [...tokens.matchAll(/--color-bg:\s*(#[\da-f]{6});/gi)].map(match => match[1])
  assert.deepEqual(palette, ['#121212', '#f5f5f5'])
  assert.doesNotMatch(css, /\.board-fog-enter-(?:active|from|to)/)
  assert.match(css, /\.board-fog-leave-active\s*\{\s*transition: opacity 620ms ease-out;/)
  assert.match(css, /\.board-fog-leave-to\s*\{\s*opacity: 0;/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.timi-board-fog\s*\{\s*display: none;/)
})

test('fog is mounted in the real unscaled canvas below its separate controls', () => {
  const canvas = flow.match(/<VueFlow\b[\s\S]*?<\/VueFlow>/)[0]
  assert.match(canvas, /<\/template>\s*<TimiBoardFog :active="timiBoardFogVisible"\s*\/>\s*<BoardTabs\b[\s\S]*?<BoardControls\b/)
  assert.match(flow, /v-if="showFirstSteps && !cameraAvailable && !timiBoardFogVisible"/)
  assert.match(flow, /!isMobile\.value && uiStore\.activeNav === 'board' && settingsStore\.animationsEnabled/)
  assert.match(flow, /timiActivity\.activeBoardId\.value === branchesStore\.activeBoardId/)
})
