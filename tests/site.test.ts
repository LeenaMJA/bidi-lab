import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { PNG } from 'pngjs';
import type { Run } from '../src/contract.js';
import { fixtures, locales, variants, viewports } from '../src/fixtures.js';

const url = (file: string) => pathToFileURL(resolve('outputs', file)).href;
let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('the report exposes every case, screenshot and comparison', async () => {
  const run: Run = JSON.parse(await readFile('outputs/results.json', 'utf8'));
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url('index.html'));
  const count = fixtures.length * locales.length * viewports.length * variants.length;
  assert.equal(run.results.length, count);
  assert.equal(await page.locator('#all-results tbody tr').count(), count);
  assert.equal(await page.locator('#baselines tbody tr').count(),
    fixtures.filter(f => f.visual).length * locales.length * viewports.length);
  for (const r of run.results) {
    const { width, height } = PNG.sync.read(await readFile(resolve('outputs', r.screenshot)));
    assert.deepEqual([width, height], [r.viewport.width, r.viewport.height]);
    assert.equal(r.unexpected.length, 0);
  }
  await page.locator('[data-matrix="after"]').click();
  assert.equal(await page.locator('.cell.bad:visible').count(), 0);
  await page.locator('.cell[data-case="form-ar-390"]:visible').click();
  await page.locator('[data-pair="form-ar-390"]').waitFor();
  assert.match(await page.locator('.pair:visible').innerText(), /Keyboard/);
  await page.locator('.pair:visible .icon-button').first().click();
  await page.locator('dialog#zoom').waitFor();
  assert.equal(await page.locator('#zoom a').getAttribute('href'), 'screens/form-ar-before-390.png');
  await page.keyboard.press('Escape');
  await page.locator('[data-open="all-results"]').click();
  await page.locator('#all-results').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-open="baselines"]').click();
  await page.locator('#baselines').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test('horizontal RTL overflow keeps the arrow annotation aligned with the screenshot', async () => {
  const run: Run = JSON.parse(await readFile('outputs/results.json', 'utf8'));
  const nav = run.results.find(r => r.fixture === 'nav' && r.locale === 'ar' &&
    r.viewport.width === 390 && r.variant === 'before')!;
  const image = PNG.sync.read(await readFile(resolve('outputs', nav.preview)));
  // The forward arrow is the lower icon. Its white stroke passes through the center.
  const arrow = nav.highlights.reduce((a, b) => a.y > b.y ? a : b);
  const x = Math.floor((arrow.x + arrow.width / 2) * image.width);
  const y = Math.floor((arrow.y + arrow.height / 2) * image.height);
  const start = 4 * (y * image.width + x);
  assert.ok(image.data.subarray(start, start + 4).every(channel => channel > 200));
});

test('playground switches the actual document, viewport and version, and keeps controls interactive', async () => {
  const page = await browser.newPage();
  await page.goto(url('demo.html') + '#card-ar-390-before');
  const frame = page.frameLocator('iframe');
  await frame.locator('html[lang="ar"][dir="rtl"] .before .listing').waitFor();
  await page.locator('[data-variant="after"]').click();
  await frame.locator('.after .listing').waitFor();
  await frame.locator('[data-name="Details"]').click();
  assert.ok(await frame.locator('#amenities').isVisible());
  await page.locator('[data-locale="en"]').click();
  await frame.locator('html[lang="en"][dir="ltr"] .listing').waitFor();
  await page.locator('[data-width="1280"]').click();
  await page.frames()[1].waitForFunction(() => innerWidth === 1280 && innerHeight === 800);
  await page.locator('[data-id="form"]').click();
  await frame.locator('form button').click();
  assert.ok(await frame.locator('output').isVisible());
  assert.equal(await page.locator('#to-report').getAttribute('href'), 'index.html#form-en-1280');
  await page.close();
});

test('the report, demo and checklist fit phone and desktop widths', async () => {
  const page = await browser.newPage();
  for (const file of ['index.html', 'demo.html', 'checklist.html']) {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url(file));
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, file);
    }
  }
  await page.locator('input').first().check();
  assert.match(await page.locator('#progress').innerText(), /^1 of/);
  await page.close();
});
