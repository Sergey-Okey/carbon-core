// Временный скрипт Пикселя (НЕ коммитить): разбор высоты мобильной полосы
// баннера согласия по составляющим + детали шевронов в пине #flow.
// Запуск при поднятом dev-сервере 127.0.0.1:3005.
import { chromium } from 'playwright';

const OUT_DIR = String.raw`C:\Users\serge\AppData\Local\Temp\carbon-agent-probe`;
const TAG = process.argv[2] || 'before';
const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync(OUT_DIR, { recursive: true });

async function insertReplica(page, placement) {
  return page.evaluate((placement) => {
    if (document.querySelector('vite-error-overlay')) throw new Error('vite overlay');
    let consentHash = null;
    let buttonHash = null;
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        const sel = r.selectorText || '';
        const mv = sel.match(/\[data-v-([0-9a-f]+)\]/);
        if (!mv) continue;
        if (!consentHash && sel.includes('.consent__panel')) consentHash = mv[1];
        if (!buttonHash && sel.includes('.app-button')) buttonHash = mv[1];
      }
    }
    if (!consentHash || !buttonHash) throw new Error('scope hashes not found');
    for (const el of document.querySelectorAll('.consent__panel')) el.style.display = 'none';
    const attr = (el, h) => el.setAttribute(`data-v-${h}`, '');
    const SENT =
      'Этот сайт использует cookie-файлы для обеспечения работы базовых функций и анализа трафика. Аналитические данные собираются только с вашего согласия. Подробности — в ';
    const wrap = document.createElement('div');
    wrap.id = 'consent-replica';
    wrap.className = `consent consent--${placement}`;
    attr(wrap, consentHash);
    const panel = document.createElement('section');
    panel.className = 'consent__panel';
    attr(panel, consentHash);
    const copy = document.createElement('div');
    copy.className = 'consent__copy';
    attr(copy, consentHash);
    const title = document.createElement('h2');
    title.className = 'consent__title';
    title.textContent = 'Настройки файлов cookie';
    attr(title, consentHash);
    const mkText = (mod, anchor) => {
      const p = document.createElement('p');
      p.className = `consent__text consent__text--${mod}`;
      p.append(SENT);
      const link = document.createElement('a');
      link.className = 'consent__link';
      link.href = '/privacy';
      link.textContent = anchor;
      attr(link, consentHash);
      p.append(link, '.');
      attr(p, consentHash);
      return p;
    };
    copy.append(title, mkText('full', 'Политике конфиденциальности'), mkText('short', 'Политике'));
    const actions = document.createElement('div');
    actions.className = 'consent__actions';
    attr(actions, consentHash);
    const mk = (cls, variant, label) => {
      const b = document.createElement('button');
      b.className = `app-button variant-${variant} size-md consent__button ${cls}`;
      attr(b, consentHash); attr(b, buttonHash);
      const span = document.createElement('span');
      span.className = 'label';
      span.textContent = label;
      attr(span, buttonHash);
      b.append(span);
      return b;
    };
    actions.append(mk('consent__button--decline', 'secondary', 'Без cookie'));
    actions.append(mk('consent__button--accept', 'primary', 'Разрешить'));
    panel.append(copy, actions);
    wrap.append(panel);
    document.body.append(wrap);
    return true;
  }, placement);
}

const browser = await chromium.launch();
const report = [];
for (const vp of [{ width: 390, height: 844 }]) {
  for (const theme of ['dark', 'light']) {
    for (const placement of ['landing', 'app']) {
      const page = await browser.newPage({ viewport: vp });
      await page.goto('http://127.0.0.1:3005/onboarding', { waitUntil: 'load', timeout: 120000 });
      await page.waitForTimeout(2500);
      await page.evaluate((t) => document.documentElement.classList.toggle('light-theme', t === 'light'), theme);
      const sh = await page.evaluate(() => document.documentElement.scrollHeight);
      const positions = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (sh - vp.height)));
      for (const y of positions) {
        try {
          await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
          await page.waitForTimeout(1300);
          await insertReplica(page, placement);
          await page.waitForTimeout(600);
          const geo = await page.evaluate(() => {
            const q = (s) => document.querySelector(s);
            const panel = q('#consent-replica .consent__panel');
            const cs = getComputedStyle(panel);
            const copy = q('#consent-replica .consent__copy');
            const text = q('#consent-replica .consent__text--short');
            const actions = q('#consent-replica .consent__actions');
            const btn = q('#consent-replica .consent__button--accept');
            const range = document.createRange();
            range.selectNodeContents(text);
            const rects = [...range.getClientRects()];
            const lines = Math.max(...rects.map((r) => Math.round(r.width))) > 0
              ? text.getClientRects().length
              : 0;
            const chevrons = [...document.querySelectorAll('.fnode__chev')].map((b) => {
              const r = b.getBoundingClientRect();
              const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
              let hits = 0;
              for (const dx of [-21, 0, 21]) for (const dy of [-21, 0, 21]) {
                const hit = document.elementFromPoint(cx + dx, cy + dy);
                if (hit === b || b.contains(hit)) hits += 1;
              }
              return { hits, top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), inVp: r.top >= 0 && r.bottom <= innerHeight };
            });
            return {
              panelH: +panel.getBoundingClientRect().height.toFixed(1),
              panelBottomGap: parseFloat(cs.bottom),
              padTop: cs.paddingTop, padBottom: cs.paddingBottom,
              panelGap: cs.gap,
              copyH: +copy.getBoundingClientRect().height.toFixed(1),
              textH: +text.getBoundingClientRect().height.toFixed(1),
              textLines: (text.innerText.match(/\n/g) || []).length + 1,
              actionsH: +actions.getBoundingClientRect().height.toFixed(1),
              btnH: +btn.getBoundingClientRect().height.toFixed(1),
              panelTop: +panel.getBoundingClientRect().top.toFixed(1),
              innerH: innerHeight,
              chevrons,
            };
          });
          report.push({ vp: `${vp.width}x${vp.height}`, theme, placement, y, ...geo });
          await page.evaluate(() => document.getElementById('consent-replica')?.remove());
        } catch (err) {
          console.error(`${theme} ${placement} pos ${y}: ${err.message.split('\n')[0]}`);
        }
      }
      await page.close();
    }
  }
}
writeFileSync(`${OUT_DIR}\\${TAG}-mobile-geo.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.map((r) => ({ t: r.theme, p: r.placement, y: r.y, panelH: r.panelH, textLines: r.textLines, textH: r.textH, actionsH: r.actionsH, panelTop: r.panelTop, blocked: r.chevrons.filter((c) => c.inVp && c.hits < 9).length, hits: r.chevrons.filter((c) => c.inVp).map((c) => c.hits) })), null, 1));
await browser.close();
console.log('DONE');
