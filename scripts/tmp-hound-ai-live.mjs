// Живой замер AI-панели (hound, 2026-11-04): чипы на трёх вьюпортах, режим
// чтения, пилюля thinking через accessibility-снимок, «ты» в local-fallback,
// 400 коротким запросом. Только наблюдения, продуктовый код не правим.
// Не коммитить. Доказательства: Temp/hound-live.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3005'
const OUT = 'C:/Users/serge/AppData/Local/Temp/hound-live'
mkdirSync(OUT, { recursive: true })

const report = {
  startedAt: new Date().toISOString(),
  chips: [],
  readonly: null,
  thinking: null,
  answerTy: null,
  badRequest: null,
  notes: [],
}

const browser = await chromium.launch({ headless: true })

async function openBoard(page) {
  await page.goto(`${BASE}/`, { waitUntil: 'load' })
  try {
    const decline = page.getByRole('button', { name: 'Без cookie' })
    if (await decline.isVisible({ timeout: 3000 })) await decline.click()
  } catch { /* нет баннера */ }
  const demoBtn = page.getByRole('button', { name: 'Попробовать демо' }).first()
  try {
    await demoBtn.waitFor({ state: 'visible', timeout: 20000 })
    await demoBtn.click()
    await page.waitForTimeout(4000)
  } catch { /* демо уже включено */ }
  // Любая нода доски: на 390×844 включается BranchMobileView (index.vue:30,
  // innerWidth<768) — там нет Vue Flow, ждём её корень .board-ai.
  await page.waitForSelector('.vue-flow__node, .board-ai', { timeout: 60000 })
  try {
    const decline = page.getByRole('button', { name: 'Без cookie' })
    if (await decline.isVisible({ timeout: 2500 })) await decline.click()
  } catch { /* уже закрыт */ }
}

async function openAgent(page) {
  // На мобильной ширине HeaderAgentButton скрыт (@include mobile display:none),
  // штатного тапа нет — открываем через uiStore.openAiAgent() и помечаем заметкой.
  const btn = page.getByRole('button', { name: 'Открыть агента' }).first()
  try {
    await btn.waitFor({ state: 'visible', timeout: 5000 })
    await btn.click()
  } catch {
    await page.evaluate(() => {
      const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
      const store = el.__vue_app__.config.globalProperties.$pinia._s.get('ui')
      store.openAiAgent()
    })
    report.notes.push('openAgent: кнопка в хедере не видна на этом вьюпорте, панель открыта через uiStore.openAiAgent()')
  }
  await page.waitForSelector('.agent-shell', { timeout: 20000 })
  await page.waitForTimeout(600)
}

// ---------- (а) стартовые чипы на трёх вьюпортах ----------
for (const vp of [
  { width: 1440, height: 900 },
  { width: 900, height: 1000 },
  { width: 390, height: 844 },
]) {
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  await openBoard(page)
  await openAgent(page)
  const m = await page.evaluate(() => {
    const shell = document.querySelector('.agent-shell')
    const actions = shell.querySelector('.agent-actions')
    const chips = [...shell.querySelectorAll('.agent-chip')]
    const sr = shell.getBoundingClientRect()
    const ar = actions.getBoundingClientRect()
    const rects = chips.map((c) => {
      const r = c.getBoundingClientRect()
      return {
        label: c.textContent.trim(),
        top: +r.top.toFixed(1),
        left: +r.left.toFixed(1),
        right: +r.right.toFixed(1),
        h: +r.height.toFixed(1),
        clippedByPanel: r.right > sr.right + 0.5 || r.left < sr.left - 0.5,
      }
    })
    const rows = [...new Set(rects.map((r) => Math.round(r.top)))]
    return {
      chipCount: chips.length,
      labels: rects.map((r) => r.label),
      oneRow: rows.length === 1,
      distinctRowTops: rows,
      actionsHScroll: actions.scrollWidth - actions.clientWidth,
      actionsOverflowStyle: getComputedStyle(actions).overflowX,
      panelWidth: +sr.width.toFixed(1),
      chipsClipped: rects.filter((r) => r.clippedByPanel).map((r) => r.label),
      rects,
    }
  })
  await page.screenshot({ path: `${OUT}/ai-chips-${vp.width}x${vp.height}.png` })
  report.chips.push({ vp: `${vp.width}x${vp.height}`, ...m })
  await ctx.close()
}

// ---------- (б)+(в)+(г) на десктопе ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  await openBoard(page)
  await openAgent(page)

  // (б) режим чтения: активная доска shared + viewer прямо в сторе.
  const roMut = await page.evaluate(() => {
    const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
    const store = el.__vue_app__.config.globalProperties.$pinia._s.get('branches')
    const board = store.getActiveBoard()
    if (!board) return null
    const prev = { shared: board.shared, role: board.role }
    board.shared = true
    board.role = 'viewer'
    return prev
  })
  await page.waitForTimeout(800)
  report.readonly = await page.evaluate(() => {
    const shell = document.querySelector('.agent-shell')
    const chips = [...shell.querySelectorAll('.agent-chip')].map((c) => c.textContent.trim())
    const input = shell.querySelector('.agent-input')
    const mode = shell.querySelector('.agent-status__mode')
    return {
      chipCount: chips.length,
      chips,
      habitChipPresent: chips.some((t) => /привычк/i.test(t)),
      placeholder: input ? input.getAttribute('placeholder') : null,
      modeText: mode ? mode.textContent.trim() : null,
      headNote: shell.querySelector('.panel-head-note')?.textContent.trim() ?? null,
    }
  })
  await page.screenshot({ path: `${OUT}/ai-readonly-chips.png` })
  // вернуть запись, чтобы thinking/ответ мерить на записи
  await page.evaluate((prev) => {
    const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
    const store = el.__vue_app__.config.globalProperties.$pinia._s.get('branches')
    const board = store.getActiveBoard()
    if (board && prev) {
      board.shared = prev.shared
      board.role = prev.role
    } else if (board) {
      board.shared = false
      delete board.role
    }
  }, roMut)
  await page.waitForTimeout(600)

  // (в) thinking: чип «Что на доске?» → пилюля + статусная строка + aria-снимок.
  const chip = page.locator('.agent-chip', { hasText: 'Что на доске?' }).first()
  await chip.click()
  const pill = page.locator('.agent-bubble.is-waiting')
  let thinking = null
  try {
    await pill.waitFor({ state: 'visible', timeout: 3000 })
    const noteSel = page.locator('.panel-head-note')
    thinking = {
      pillText: (await pill.locator('.agent-waiting__note').textContent().catch(() => null)) ||
        (await pill.textContent().catch(() => null)),
      headNote: (await noteSel.textContent().catch(() => null)) || null,
      roleAttr: await pill.getAttribute('role'),
      ariaBusy: await pill.getAttribute('aria-busy'),
      ariaSnapshot: await pill.ariaSnapshot().catch((e) => `snapshot failed: ${e.message}`),
    }
    await page.screenshot({ path: `${OUT}/ai-thinking-pill.png` })
  } catch (e) {
    thinking = { error: `пилюля не показалась за 3с: ${e.message.split('\n')[0]}` }
    await page.screenshot({ path: `${OUT}/ai-thinking-miss.png` })
  }
  report.thinking = thinking

  // (г) ответ local-fallback: ждём исчезновения пилюли, читаем последний ассистент.
  try {
    await pill.waitFor({ state: 'detached', timeout: 30000 })
  } catch { /* могла смениться на ошибку */ }
  await page.waitForTimeout(1200)
  const ans = await page.evaluate(() => {
    const shell = document.querySelector('.agent-shell')
    const rows = [...shell.querySelectorAll('.agent-row.assistant .agent-text')]
    const last = rows[rows.length - 1]
    return {
      assistantRowCount: rows.length,
      lastText: last ? last.textContent.trim() : null,
    }
  })
  const tu = ans.lastText ? /\b(ты|тебя|тебя|твой|твоя|твоё|вам|вы)\b/iu.exec(ans.lastText) : null
  report.answerTy = {
    ...ans,
    matches: tu ? [...new Set([tu[0].toLowerCase()])] : [],
    usesTy: !!ans.lastText && /\b(ты|тебя|твой|твоя|твоё)\b/iu.test(ans.lastText),
    usesVy: !!ans.lastText && /\b(вы|вам|вас|ваш)\b/iu.test(ans.lastText),
  }
  await page.screenshot({ path: `${OUT}/ai-thread-answer.png` })

  // (д) 400: UI-гард (1 символ — кнопка неактивна) + прямой fetch короткого запроса.
  const uiGuard = await page.evaluate(() => {
    const shell = document.querySelector('.agent-shell')
    const input = shell.querySelector('.agent-input')
    return { hasInput: !!input }
  })
  if (uiGuard.hasInput) {
    await page.locator('.agent-input').fill('а')
    await page.waitForTimeout(300)
    report.badRequest = {
      submitDisabledForOneChar: await page
        .getByRole('button', { name: 'Отправить' })
        .isDisabled()
        .catch(() => null),
    }
    await page.locator('.agent-input').fill('')
  }
  const direct = await page.evaluate(async () => {
    const res = await fetch('/api/ai/act', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: 'а', context: {} }),
    })
    let body = null
    try { body = await res.json() } catch { body = await res.text().catch(() => null) }
    return { status: res.status, body }
  })
  report.badRequest = { ...(report.badRequest || {}), directShortQuery: direct }

  await ctx.close()
}

report.finishedAt = new Date().toISOString()
writeFileSync(`${OUT}/ai-live.json`, JSON.stringify(report, null, 1))
console.log(JSON.stringify(report, null, 1))
await browser.close()
