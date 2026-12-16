import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { fixtures, locales } from './fixtures.js';
import { inspectTokens } from './review-input.js';
import { measure } from './review-layout.js';

// The empty userDataDir creates a disposable profile. Never point this at an existing browser profile.
export async function reviewChrome() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chrome', headless: true, viewport: null, locale: 'en-US',
    args: ['--window-size=1280,1400', '--disable-extensions', '--lang=en-US'],
  });
  try {
    const page = context.pages()[0];
    const url = (id: string, lang: string) => pathToFileURL(resolve(`outputs/cases/${id}-${lang}-after.html`)).href;
    await page.goto(url('form', 'ar'));
    const before = await page.evaluate(() => ({ width: innerWidth, scale: devicePixelRatio }));
    const settings = await context.newPage();
    settings.setDefaultTimeout(8000);
    await settings.goto('chrome://settings/appearance');
    await settings.getByRole('combobox', {name: 'Font size', exact:true}).selectOption({label:'Very large'});
    await settings.locator('#zoomLevel').selectOption({label:'200%'});
    await page.bringToFront();
    await page.waitForFunction(scale => devicePixelRatio === scale * 2, before.scale, {timeout:5000});
    const actual = await page.evaluate(() => ({ width: innerWidth, scale: devicePixelRatio,
      font: parseFloat(getComputedStyle(document.documentElement).fontSize) }));
    assert.ok(Math.abs(actual.width * 2 - before.width) <= 1 && actual.font > 16);
    let tokens = 0;
    for (const {id} of fixtures) for (const locale of locales) {
      await page.goto(url(id, locale));
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => devicePixelRatio), actual.scale);
      if (id === 'card') await page.locator('[aria-controls]').click();
      if (id === 'form') await page.locator('form button').click();
      await measure(page, id + ' ' + locale + ' Chrome 200%');
      if (id === 'mixed') tokens += await inspectTokens(page);
      if (locale === 'ar' && (id === 'mixed' || id === 'card')) {
        // At real browser zoom an explicit CSS-pixel clip cuts off half the native surface.
        const cdp = await context.newCDPSession(page);
        const {data} = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        await cdp.detach();
        const image = Buffer.from(data, 'base64');
        assert.ok(image.readUInt32BE(16) >= actual.width * actual.scale - 1, 'zoom screenshot is cropped');
        await writeFile(`outputs/review/zoom-${id}.png`, image);
      }
    }
    return {
      engine: 'Chrome', version: context.browser()!.version(),
      notes: [
        `Built-in 200% page zoom and Very large default text in an isolated profile. CSS viewport ${before.width} → ${actual.width} px, DPR ${before.scale} → ${actual.scale}, root font ${actual.font} px. All fixed components in both languages fit horizontally, including submitted forms and expanded cards.`,
        `${tokens} isolated tokens in the mixed-text examples had character boxes in LTR order on each line. This measures positions, not pronunciation or human readability.`,
      ],
    };
  } finally { await context.close(); }
}
