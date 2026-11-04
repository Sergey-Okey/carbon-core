// Временный скрипт Пикселя (НЕ коммитить): контраст текста баннера согласия
// к ФАКТИЧЕСКИ composited фону под стеклом на живом лендинге + геометрия
// полосы. Запуск при поднятом dev-сервере 127.0.0.1:3005.
// Доказательства: C:\\Users\\serge\\AppData\\Local\\Temp\\carbon-agent-probe\
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

// placement → страница: landing мёрим на лендинге с пином #flow, app — на
// обычном экранном маршруте в default-лейауте (остров навигации под панелью).
const PAGE = {
  landing: 'http://127.0.0.1:3005/onboarding',
  app: 'http://127.0.0.1:3005/',
};
const OUT = String.raw`C:\Users\serge\AppData\Local\Temp\carbon-agent-probe`;
const TAG = process.argv[2] || 'before';
mkdirSync(OUT, { recursive: true });

const SENT_FULL =
  'Этот сайт использует cookie-файлы для обеспечения работы базовых функций и анализа трафика. Аналитические данные собираются только с вашего согласия. Подробности — в ';
const SENT_SHORT_TAIL = 'Политике';

function lum([r, g, b]) {
  const f = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(text, bg) {
  const l1 = lum(text), l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function parseColor(s) {
  const m = s.match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return [+m[1], +m[2], +m[3]];
}

async function insertReplica(page, placement) {
  return page.evaluate((placement) => {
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
    // реальный баннер на той же высоте наложился бы текстом в пиксель-сэмпл — прячем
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

async function removeReplica(page) {
  await page.evaluate(() => document.getElementById('consent-replica')?.remove());
}

async function sample(page, vp, out) {
  const meta = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const panel = q('#consent-replica .consent__panel');
    const title = q('#consent-replica .consent__title');
    const visibleText = (() => {
      for (const s of ['#consent-replica .consent__text--full', '#consent-replica .consent__text--short']) {
        const el = q(s);
        if (el && getComputedStyle(el).display !== 'none') return el;
      }
      return null;
    })();
    const link = visibleText.querySelector('.consent__link');
    const dec = q('#consent-replica .consent__button--decline');
    const acc = q('#consent-replica .consent__button--accept');
    const cs = (el) => getComputedStyle(el).color;
    const m = {
      panel: rect(panel),
      title: { rect: rect(title), color: cs(title), shown: getComputedStyle(title).display !== 'none' && getComputedStyle(title).position !== 'absolute' },
      text: { rect: rect(visibleText), color: cs(visibleText) },
      link: { rect: rect(link), color: cs(link) },
      decline: { rect: rect(dec), color: cs(dec.querySelector('.label')) },
      accept: { rect: rect(acc), color: cs(acc.querySelector('.label')) },
      panelBg: getComputedStyle(panel).backgroundColor,
      panelFilter: getComputedStyle(panel).backdropFilter || getComputedStyle(panel).webkitBackdropFilter,
      textSize: getComputedStyle(visibleText).fontSize,
    };
    // текстовый блок и кнопки: зазор по горизонтали (не «трётся» ли текст о кнопки)
    m.textActionsGap = m.decline.rect.x - (m.text.rect.x + m.text.rect.w);
    // для мобильной полосы: не перекрыты ли шевроны #flow панелью
    const chevrons = [...document.querySelectorAll('.fnode__chev')].map((b) => {
      const r = b.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let hits = 0;
      for (const dx of [-21, 0, 21]) for (const dy of [-21, 0, 21]) {
        const hit = document.elementFromPoint(cx + dx, cy + dy);
        if (hit === b || b.contains(hit)) hits += 1;
      }
      return { hits, top: r.top, bottom: r.bottom, inVp: r.top >= 0 && r.bottom <= innerHeight };
    });
    m.chevrons = chevrons;
    // скрыть текст для чистого сэмпла фона под ним
    for (const el of [title, link, dec.querySelector('.label'), acc.querySelector('.label'), visibleText]) el.style.color = 'transparent';
    return m;
  });
  const png = await page.locator('#consent-replica .consent__panel').screenshot({ type: 'png', timeout: 15000 });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('#consent-replica [style*="transparent"]')) el.style.color = '';
  });
  writeFileSync(`${OUT}\\${TAG}-panel-${vp.width}x${vp.height}-${out.theme}-${out.placement}.png`, png);
  const data = png.toString('base64');
  const px = await page.evaluate(async (b64) => {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    return { w: bmp.width, h: bmp.height, pixels: [...ctx.getImageData(0, 0, bmp.width, bmp.height).data] };
  }, data);
  const { w, pixels } = px;
  const worst = (region) => {
    const rx = region.rect.x - meta.panel.x, ry = region.rect.y - meta.panel.y;
    const x0 = Math.max(0, Math.round(rx)), y0 = Math.max(0, Math.round(ry));
    const x1 = Math.min(w - 1, Math.round(rx + region.rect.w - 1)), y1 = Math.round(ry + region.rect.h - 1);
    const tc = parseColor(region.color);
    let min = Infinity, minPx = null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4;
      if (pixels[i + 3] < 250) continue;
      const bg = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const r = ratio(tc, bg);
      if (r < min) { min = r; minPx = bg; }
    }
    return { ratio: +min.toFixed(2), worstBg: minPx };
  };
  const res = {
    panelH: Math.round(meta.panel.h),
    panelW: Math.round(meta.panel.w),
    panelTop: Math.round(meta.panel.y),
    textSize: meta.textSize,
    textActionsGap: Math.round(meta.textActionsGap),
    title: worst(meta.title),
    text: worst(meta.text),
    link: worst(meta.link),
    decline: worst(meta.decline),
    accept: worst(meta.accept),
    chevronsBlocked: meta.chevrons.filter((c) => c.inVp && c.hits < 9).length,
    chevronHits: meta.chevrons.map((c) => (c.inVp ? c.hits : null)).filter((v) => v !== null),
    bgFill: meta.panelBg,
    filter: meta.panelFilter,
  };
  for (const key of ['title', 'text', 'link', 'decline', 'accept'])
    out.min[key] = Math.min(out.min[key], res[key].ratio);
  out.panelHeights.push(res.panelH);
  out.textSizes.add(res.textSize);
  out.gaps.push(res.textActionsGap);
  out.chevronBlockedAny = Math.max(out.chevronBlockedAny, res.chevronsBlocked);
  out.samples.push(res);
}

const browser = await chromium.launch();
const report = [];
for (const vp of [{ width: 1440, height: 900 }, { width: 900, height: 1000 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
  for (const theme of ['dark', 'light']) {
    for (const placement of ['landing', 'app']) {
      const page = await browser.newPage({ viewport: vp });
      await page.goto(PAGE[placement], { waitUntil: 'load', timeout: 120000 });
      await page.waitForTimeout(2500);
      // баннер реального приложения не должен мешать реплике: чистим cookie согласия
      const out = {
        vp: `${vp.width}x${vp.height}`, theme, placement,
        min: { title: Infinity, text: Infinity, link: Infinity, decline: Infinity, accept: Infinity },
        panelHeights: [], gaps: [], textSizes: new Set(), chevronBlockedAny: 0, samples: [],
      };
      await page.evaluate((t) => document.documentElement.classList.toggle('light-theme', t === 'light'), theme);
      const sh = await page.evaluate(() => document.documentElement.scrollHeight);
      const positions = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (sh - vp.height)));
      for (const y of positions) {
        try {
          await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
          await page.waitForTimeout(1300);
          await insertReplica(page, placement);
          await page.waitForTimeout(600);
          for (let s = 0; s < 2; s++) { await sample(page, vp, out); await page.waitForTimeout(900); }
          await removeReplica(page);
        } catch (err) {
          console.error(`${out.vp} ${theme} ${placement} pos ${y}: ${err.message.split('\n')[0]}`);
          try { await removeReplica(page); } catch {}
        }
      }
      out.panelHeights = [...new Set(out.panelHeights)];
      out.gaps = [...new Set(out.gaps)];
      out.textSizes = [...out.textSizes];
      out.min = Object.fromEntries(Object.entries(out.min).map(([k, v]) => [k, +v.toFixed(2)]));
      delete out.samples;
      report.push(out);
      console.log(JSON.stringify(out));
      await page.close();
    }
  }
}
writeFileSync(`${OUT}\\${TAG}-contrast-report.json`, JSON.stringify(report, null, 1));
await browser.close();
console.log('DONE');
