import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCommand } from '../src/terminal.js';

test('terminal commands affect only the active public document and support undo', async t => {
  const browser = await chromium.launch({ channel: process.env.BIDI_CHROME ? 'chrome' : undefined, args: ['--disable-extensions'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="en" dir="ltr"><body><p>مرحبا</p><p>Private draft</p></body></html>' })
    : route.abort());
  const page = await context.newPage();
  await page.goto('https://reading.example.test/story?secret');
  const original = await page.content();
  const dirs = () => page.locator('html,p').evaluateAll(nodes => nodes.map(el => getComputedStyle(el).direction));
  const run = async (cmd: string) => {
    assert.doesNotMatch(await runCommand(context, cmd), /secret|مرحبا|Private draft/);
  };
  await run('inspect');
  assert.equal(await page.content(), original);
  await run('rtl');
  assert.deepEqual(await dirs(), ['rtl', 'rtl', 'rtl']);
  await run('ltr');
  assert.deepEqual(await dirs(), ['ltr', 'ltr', 'ltr']);
  await run('auto');
  assert.deepEqual(await dirs(), ['ltr', 'rtl', 'ltr']);
  await run('undo');
  assert.equal(await page.content(), original);
  await page.locator('p').last().selectText();
  await run('rtl selection');
  assert.deepEqual(await dirs(), ['ltr', 'ltr', 'rtl']);
  await run('undo');
  assert.equal(await page.content(), original);

  const other = await context.newPage();
  await page.bringToFront();
  // Real Chrome marks the active tab even when Playwright reports two visible documents.
  const meta = await context.newCDPSession(page);
  const { targetInfos } = await meta.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const supportsActive = targetInfos.some(info => String(info.embedderData?.tabActive) === 'true');
  await meta.detach();
  if (process.env.BIDI_CHROME) assert.ok(supportsActive);
  await run('rtl');
  assert.equal(await page.locator('html').getAttribute('dir'), supportsActive ? 'rtl' : 'ltr');
  await run('undo');
  assert.equal(await page.content(), original);
  await other.bringToFront();
  await run('rtl');
  assert.equal(await page.content(), original);
  await other.goto('https://second.example.test/');
  await other.bringToFront();
  await run('rtl');
  assert.equal(await page.content(), original);
  assert.equal(await other.locator('html').getAttribute('dir'), supportsActive ? 'rtl' : 'ltr');
  await run('undo');
  // Two tabs with the same URL cannot be mapped uniquely to browser targets.
  await other.goto(page.url());
  await run('rtl');
  assert.equal(await page.content(), original);
  assert.equal(await other.content(), original);
  await other.goto('https://localhost/');
  await run('rtl');
  assert.equal(await page.content(), original);
  await other.close();
  await page.goto('https://localhost/');
  const local = await page.content();
  await run('rtl');
  assert.equal(await page.content(), local);
});
