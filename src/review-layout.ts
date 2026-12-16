import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { Browser, Page } from 'playwright';
import { fixtures, locales, type Locale } from './fixtures.js';

async function fixture(page: Page, id: string, locale: Locale) {
  await page.goto(pathToFileURL(resolve(`outputs/cases/${id}-${locale}-after.html`)).href);
  await page.evaluate(async () => {
    await Promise.all(Array.from(document.images, image => image.decode()));
    await document.fonts.ready;
  });
}

export async function measure(page: Page, where: string) {
  const errors = await page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1) problems.push('page overflow');
    for (const el of document.querySelectorAll('main,main *')) {
      if (!el.getClientRects().length || !(el instanceof HTMLElement || el instanceof SVGSVGElement)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1) problems.push(el.localName + ' beyond viewport');
      // Single-line input fields scroll inside their own edit area.
      if (el.clientWidth && !(el instanceof HTMLInputElement) && el.scrollWidth > el.clientWidth + 1) {
        problems.push(el.localName + ' content too wide');
      }
    }
    for (const el of document.querySelectorAll('[data-collision]')) {
      const a = el.getBoundingClientRect();
      for (const peer of el.parentElement!.querySelectorAll(':scope > [data-collision]')) {
        if (peer === el) continue;
        const b = peer.getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) problems.push('collision');
      }
    }
    for (const el of document.querySelectorAll('img, [data-icon]')) {
      const tf = getComputedStyle(el).transform;
      const m = tf === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(tf);
      const flip = el.getAttribute('data-icon') === 'mirror' && root.dir === 'rtl';
      if (m.a !== (flip ? -1 : 1) || m.d !== 1) problems.push('icon or art direction');
    }
    return problems;
  });
  assert.deepEqual(errors, [], where + ' ' + errors.join(', '));
}

export async function reviewLayout(browser: Browser, engine: string) {
  const notes: string[] = [];
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const widths = [320, 390, 520, 521, 650, 651, 768, 1024, 1280];
  let count = 0;
  try {
    for (const { id } of fixtures) for (const locale of locales) {
      const name = id + '-' + locale;
      await fixture(page, id, locale);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 844 });
        await measure(page, name + ' at ' + width);
        count++;
      }
      await page.setViewportSize({ width: 640, height: 844 });
      await page.evaluate(() => { document.body.style.zoom = '2'; });
      await measure(page, name + ' CSS zoom');
      await page.setViewportSize({ width: 320, height: 844 });
      await page.evaluate(() => {
        document.body.style.zoom = '';
        const node = document.querySelector('.headline h1, form button span, nav button, .mixed p');
        if (node) node.append((document.dir === 'rtl' ? ' شقق فندقية بإطلالة على الجبال ' : ' A much longer translation ') +
          'RIHLAALULA123456789000');
      });
      await measure(page, name + ' long label');
      await page.evaluate(async () => {
        const sizes = Array.from(document.querySelectorAll<HTMLElement>('body,body *'),
          el => ({ el, px: parseFloat(getComputedStyle(el).fontSize) }));
        for (const { el, px } of sizes) el.style.fontSize = px * 2 + 'px';
        await document.fonts.ready;
      });
      await measure(page, name + ' long label at double text size');
      if (engine === 'chromium' && id === 'card' && locale === 'ar') {
        await page.screenshot({ path: 'outputs/review/large-text.png', fullPage: true });
      }
      await fixture(page, id, locale);
      await page.addStyleTag({ content: 'html,body,button,input { font-family: sans-serif !important }' });
      await measure(page, name + ' system font');
    }
    notes.push(`${count} default layouts at ${widths.join(', ')} CSS px, checking horizontal fit, marked collisions and icon/art transform signs.`);
    notes.push('All fixed fixtures in both locales at 200% CSS zoom on a 640 px viewport, plus 320 px with long text, doubled font sizes with long text, and generic sans-serif fallback separately.');
    if (engine === 'chromium') {
      await page.setViewportSize({width: 390, height: 520});
      await fixture(page, 'form', 'ar');
      await page.keyboard.press('Tab');
      await page.screenshot({path:'outputs/review/focus.png'});
      for (const locale of locales) {
        await fixture(page, 'mixed', locale);
        await page.screenshot({path:`outputs/review/tokens-${locale}.png`});
      }
    }
  } finally {
    await page.close();
  }
  if (engine === 'chromium') {
    const touch = await browser.newPage({viewport:{width:320,height:740}, isMobile:true, hasTouch:true});
    let targets = 0;
    try {
      for (const locale of locales) for (const {id} of fixtures) {
        await fixture(touch, id, locale);
        await measure(touch, 'emulated touch ' + id);
        for (const control of await touch.locator('button,input').all()) {
          const box = await control.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 44, 'undersized ' + await control.getAttribute('data-name'));
          await control.tap();
          if (await control.getAttribute('aria-pressed') !== null) assert.equal(await control.getAttribute('aria-pressed'), 'true');
          if (await control.getAttribute('aria-expanded') !== null) assert.ok(await touch.locator('#amenities').isVisible());
          targets++;
        }
        await measure(touch, 'tapped ' + id);
      }
    } finally {
      await touch.close();
    }
    notes.push(`${targets} controls measured at least 44 × 44 CSS px and received emulated taps at 320 px. Pressed and expanded states checked.`);
  }
  return notes;
}
