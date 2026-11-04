// Временный скрипт: контраст текста баннера согласия к ФАКТИЧЕСКИ composited
// фону под стеклянной плашкой на живом лендинге. Запускать при поднятом
// dev-сервере 127.0.0.1:3005. Удалить после использования.
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3005/onboarding';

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

async function insertReplica(page) {
  return page.evaluate(() => {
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
    const attr = (el, h) => el.setAttribute(`data-v-${h}`, '');
    const wrap = document.createElement('div');
    wrap.id = 'consent-replica';
    wrap.className = 'consent consent--landing';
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
    const text = document.createElement('p');
    text.className = 'consent__text';
    text.append('Мы используем файлы cookie, чтобы предоставлять и улучшать наши услуги, анализировать использование сайта, а также, если вы согласны, настраивать или персонализировать вашу работу с сервисами и предлагать вам наши услуги. Вы можете ознакомиться с нашей ');
    const link = document.createElement('a');
    link.className = 'consent__link';
    link.href = '/privacy';
    link.textContent = 'Политикой использования файлов cookie';
    attr(link, consentHash);
    text.append(link);
    text.append(' здесь.');
    attr(text, consentHash);
    copy.append(title, text);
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
    const before = document.documentElement.scrollHeight;
    document.body.append(wrap);
    const after = document.documentElement.scrollHeight;
    return { before, after };
  });
}

async function removeReplica(page) {
  return page.evaluate(() => {
    document.getElementById('consent-replica')?.remove();
    return document.documentElement.scrollHeight;
  });
}

async function sample(page) {
  // Собираем цвета текста и геометрию, затем скрываем текст и снимаем
  // поверхность плашки целиком.
  const meta = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const panel = q('.consent-replica-root, #consent-replica .consent__panel');
    const title = q('#consent-replica .consent__title');
    const text = q('#consent-replica .consent__text');
    const link = q('#consent-replica .consent__link');
    const dec = q('#consent-replica .consent__button--decline');
    const acc = q('#consent-replica .consent__button--accept');
    const cs = (el) => getComputedStyle(el).color;
    const out = {
      panel: rect(panel),
      title: { rect: rect(title), color: cs(title) },
      text: { rect: rect(text), color: cs(text) },
      link: { rect: rect(link), color: cs(link) },
      decline: { rect: rect(dec), color: cs(dec.querySelector('.label')) },
      accept: { rect: rect(acc), color: cs(acc.querySelector('.label')) },
      panelFilter: getComputedStyle(panel).backdropFilter || getComputedStyle(panel).webkitBackdropFilter,
      panelBg: getComputedStyle(panel).backgroundColor,
    };
    for (const el of [title, link, dec.querySelector('.label'), acc.querySelector('.label')]) el.style.color = 'transparent';
    text.style.color = 'transparent';
    return out;
  });
  const png = await page.locator('#consent-replica .consent__panel').screenshot({
    type: 'png',
    timeout: 15000,
  });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('#consent-replica [style*="transparent"]')) el.style.color = '';
    document.querySelector('#consent-replica .consent__text').style.color = '';
  });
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
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = (y * w + x) * 4;
        if (pixels[i + 3] < 250) continue; // отсечь скруглённые углы/полупрозрачные края
        const bg = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const r = ratio(tc, bg);
        if (r < min) { min = r; minPx = bg; }
      }
    }
    return { ratio: +min.toFixed(2), worstBg: minPx };
  };
  return {
    title: worst(meta.title),
    text: worst(meta.text),
    link: worst(meta.link),
    decline: worst(meta.decline),
    accept: worst(meta.accept),
    filter: meta.panelFilter,
    bgFill: meta.panelBg,
  };
}

const browser = await chromium.launch();
for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  for (const theme of ['dark', 'light']) {
    let scrollBaseline = null;
    const page = await browser.newPage({ viewport: vp });
    await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
    await page.waitForTimeout(2500);
    await page.evaluate((t) => {
      document.documentElement.classList.toggle('light-theme', t === 'light');
    }, theme);
    const sh = await page.evaluate(() => document.documentElement.scrollHeight);
    const positions = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (sh - vp.height)));
    let worst = null;
    const each = {};
    for (const key of ['title', 'text', 'link', 'decline', 'accept']) each[key] = Infinity;
    for (const y of positions) {
      try {
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
        await page.waitForTimeout(1300);
        const ins = await insertReplica(page);
        await page.waitForTimeout(600);
        for (let s = 0; s < 2; s++) {
          const r = await sample(page);
          for (const key of Object.keys(each)) each[key] = Math.min(each[key], r[key].ratio);
          await page.waitForTimeout(900);
        }
        await removeReplica(page);
        if (y === positions[0]) scrollBaseline = { plain: ins.before, withBanner: ins.after };
      } catch (err) {
        console.error(`position ${y} failed: ${err.message.split('\n')[0]}`);
        try { await removeReplica(page); } catch {}
      }
    }
    const endSh = await page.evaluate(() => document.documentElement.scrollHeight);
    console.log(JSON.stringify({
      vp: `${vp.width}x${vp.height}`, theme,
      scrollHeight: { ...scrollBaseline, end: endSh },
      minContrast: each,
    }, null, 1));
    await page.close();
  }
}
await browser.close();
