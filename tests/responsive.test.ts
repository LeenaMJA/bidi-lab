import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
import type { Run } from '../src/contract.js';

const url = (file: string) => pathToFileURL(resolve('outputs', file)).href;

test('page shells fit and visible control labels are readable at four widths', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  for (const file of ['index.html', 'demo.html', 'checklist.html']) {
    await page.goto(url(file));
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const issues = await page.evaluate(async () => {
        await document.fonts.ready;
        const errors = document.documentElement.scrollWidth > innerWidth ? ['page overflow'] : [];
        for (const el of document.querySelectorAll<HTMLElement>('button, a, summary, label')) {
          if (el.closest('dialog') || !el.checkVisibility({ visibilityProperty: true }) || !el.innerText.trim()) continue;
          if (el.clientWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
            errors.push(el.innerText);
        }
        return errors;
      });
      assert.deepEqual(issues, [], `${file} at ${width}px: ${issues.join(', ')}`);
    }
  }
});

test('every comparison keeps its panes separate and annotations aligned with the image', async t => {
  const run: Run = JSON.parse(await readFile('outputs/results.json', 'utf8'));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto(url('index.html'));
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const r of run.results.filter(r => r.variant === 'before')) {
      const key = `${r.fixture}-${r.locale}-${r.viewport.width}`;
      await page.evaluate(hash => { location.hash = hash; }, key);
      const pair = page.locator(`[data-pair="${key}"]:visible`);
      await pair.waitFor({ timeout: 3000 });
      const panes = await pair.locator('.pane').evaluateAll(async nodes => Promise.all(nodes.map(async pane => {
        const image = pane.querySelector('img')!;
        await image.decode();
        const box = image.getBoundingClientRect();
        const marks = [...pane.querySelectorAll('.highlight')].map(el => {
          const rect = el.getBoundingClientRect();
          return [rect.x - box.x, rect.y - box.y, rect.width, rect.height];
        });
        return { rect: pane.getBoundingClientRect().toJSON(), width: box.width, height: box.height, marks };
      })));
      const where = `${key} at ${width}px`;
      assert.equal(panes.length, 2, where);
      const [a, b] = panes.map(p => p.rect);
      assert.ok(Math.min(a.right, b.right) <= Math.max(a.left, b.left) + 1 ||
        Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top) + 1, where);
      for (const pane of panes) assert.ok(pane.width && pane.height && pane.rect.left >= -1 && pane.rect.right <= width + 1, where);
      const before = panes[0];
      assert.equal(before.marks.length, r.highlights.length, where);
      r.highlights.forEach(({ x, y, width: w, height: h }, i) => {
        const expected = [x * before.width, y * before.height, w * before.width, h * before.height];
        assert.ok(expected.every((px, j) => Math.abs(px - before.marks[i][j]) <= 1), where);
      });
    }
  }
});

test('compact matrix supports keyboard selection and moves back into the desktop rail', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  await page.goto(url('index.html'));
  const trigger = page.locator('.jump');
  await trigger.press('Enter');
  await page.locator('#case-picker[open] [data-matrix="after"]').press('Space');
  await page.locator('.cell[data-case="mixed-ar-390"]:visible').press('Enter');
  await page.locator('[data-pair="mixed-ar-390"]').waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.ok(await trigger.evaluate(el => document.activeElement === el));
  await page.locator('[data-open="all-results"]').click();
  assert.ok(await page.locator('#all-results .table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.keyboard.press('Escape');
  await trigger.click();
  await page.setViewportSize({width: 1200, height: 800});
  await page.locator('.rail [data-case="mixed-ar-390"][data-stage="after"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
});
