import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { inspectDocument, isPublicSite, type Scan } from '../src/scan.js';

const root = resolve('outputs/extension');
const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ channel: process.env.BIDI_CHROME ? 'chrome' : undefined, args: ['--disable-extensions'] });
});
after(async () => { await browser?.close(); });

const sample = `<!doctype html><html lang="ar" dir="ltr"><body>
<div id="private-title" style="width:900px">secret title</div>
<div style="width:20px;height:18px;white-space:nowrap;overflow:hidden">Clipping example</div>
<p dir="rtl">اتصل على +1 (202) 555-0142</p>
<div style="display:grid"><button class="account-secret" style="grid-area:1/1" tabindex="-1">hidden value</button>
<button style="grid-area:1/1">Next</button></div>
<form><input value="secret-email@example.test"><textarea>secret note</textarea></form>
</body></html>`;

async function localPage(t: TestContext, html = sample, url = 'https://shop.example.test/path?secret') {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  t.after(() => page.close());
  const outbound: string[] = [];
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    outbound.push(route.request().url());
    return route.abort();
  });
  await page.goto(url);
  t.after(() => { assert.deepEqual(outbound, []); });
  return page;
}

// Execute the actual serialized function in a separate JS world without loading an extension.
async function isolated(page: Page, source: string): Promise<Scan> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {frameId: frameTree.frame.id});
    const response = await cdp.send('Runtime.evaluate', {contextId: executionContextId,
      expression: '(' + source + ')()', returnByValue: true});
    if (response.exceptionDetails) throw new Error('Script refused this target');
    return response.result.value;
  } finally { await cdp.detach(); }
}

test('MV3 uses only activeTab and scripting, without automatic injection or network capabilities', async () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting']);
  for (const field of ['host_permissions', 'background', 'content_scripts', 'optional_permissions', 'optional_host_permissions', 'externally_connectable'])
    assert.ok(!(field in manifest));
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
  for (const file of [manifest.action.default_popup, ...Object.values(manifest.icons)] as string[])
    assert.ok((await readFile(resolve(root, file))).length);
  for (const file of ['popup.js', 'scan.js', 'direction.js']) {
    const source = await readFile(resolve(root, file), 'utf8');
    assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|sessionStorage|indexedDB|postMessage|sendMessage|innerHTML)\b/);
  }
});

test('preflight refuses local, internal, credentialed and restricted URLs and rechecks after navigation', async t => {
  for (const url of ['file:///tmp/a', 'chrome://settings', 'about:blank', 'data:text/html,hi',
    'https://chromewebstore.google.com/', 'https://chrome.google.com/webstore/detail/abc',
    'http://localhost:3000/', 'http://dev.localhost./', 'http://corp/', 'https://internal.lan/',
    'http://network.local./', 'http://127.1', 'http://[::1]/', 'https://user:pass@example.test/'])
    assert.equal(isPublicSite(url), false, url);
  for (const url of ['http://pages.example.test/', 'https://مثال.إختبار/page']) assert.ok(isPublicSite(url));
  const page = await localPage(t, sample, 'http://localhost/');
  await assert.rejects(isolated(page, inspectDocument.toString()), /refused/);
});

test('scanner detects all six categories on unmarked HTML without touching DOM, focus or scroll', async t => {
  const page = await localPage(t);
  await page.locator('input').focus();
  await page.evaluate(() => {
    document.body.dataset.mutations = '0';
    new MutationObserver((_records, observer) => {
      observer.disconnect();
      document.body.dataset.mutations = '1';
    }).observe(document, {subtree:true, attributes:true, childList:true, characterData:true});
  });
  const state = () => page.evaluate(() => [document.documentElement.outerHTML, scrollX, scrollY,
    document.activeElement?.localName, document.querySelector('input')?.value]);
  const previous = await state();
  const scan = await isolated(page, inspectDocument.toString());
  assert.deepEqual(await state(), previous);
  assert.equal(scan.width, 390);
  assert.equal(scan.lang, 'ar');
  assert.equal(scan.computed, 'ltr');
  assert.deepEqual([...new Set(scan.findings.map(f => f.kind))].sort(),
    ['Clipping','Direction','Keyboard','Mixed text','Overflow','Overlap']);
  assert.doesNotMatch(JSON.stringify(scan), /secret|example\.test|private-title|hidden value|555-0142|اتصل/);
});

test('isolated RTL tokens are quiet, both viewport edges and scan limits are exercised', async t => {
  const page = await localPage(t, `<!doctype html><html lang="ar" dir="rtl"><body>
    <p>اتصل <bdi dir="ltr">+1 (202) 555-0142</bdi></p><button disabled>حفظ</button></body></html>`);
  assert.deepEqual((await page.evaluate(inspectDocument)).findings, []);
  await page.setContent('<!doctype html><html lang="en" dir="ltr"><div style="position:absolute;left:-10px;width:420px;height:22px"></div></html>');
  const spill = (await page.evaluate(inspectDocument)).findings;
  assert.ok(spill.some(f => f.kind === 'Overflow' && /left by 10 px and right by 20 px/.test(f.reason)));
  await page.setContent('<div>'.repeat(2100));
  const result = await page.evaluate(inspectDocument);
  assert.ok(result.truncated && result.scanned <= 2000);
  await page.setContent('<button tabindex="-1">Test</button>'.repeat(60));
  const many = await page.evaluate(inspectDocument);
  assert.ok(many.truncated && many.findings.length === 40);
});

async function toolbar(t: TestContext, tab: Page) {
  const popup = await browser.newPage({viewport:{width:378,height:600},serviceWorkers:'block'});
  t.after(() => popup.close());
  const requested: string[] = [];
  const errors: string[] = [];
  popup.on('pageerror', e => errors.push(e.message));
  await popup.route('**/*', async route => {
    const url = new URL(route.request().url());
    const name = url.pathname.slice(1);
    if (url.hostname !== 'popup.test' || !['popup.html','popup.css','popup.js','scan.js','direction.js','logo.svg','display.css','newsreader.woff2','newsreader-italic.woff2','inter.woff2','arabic.woff2'].includes(name)) {
      requested.push(url.href);
      return route.abort();
    }
    return route.fulfill({path: resolve(root, name), headers: {
      'Content-Security-Policy': manifest.content_security_policy.extension_pages,
    }});
  });
  const apiState = { active: tab.url(), mode: 'ok', queries: 0, injections: 0 };
  const cdp = await tab.context().newCDPSession(tab);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {frameId: frameTree.frame.id});
  await popup.exposeFunction('queryTab', (options: unknown) => {
    apiState.queries++;
    assert.deepEqual(options, {active:true, currentWindow:true});
    return [{id:41,url:apiState.active}];
  });
  await popup.exposeFunction('invoke', async (options: unknown, source: string, args: unknown[] = []) => {
    apiState.injections++;
    assert.deepEqual(options, {target:{tabId:41},world:'ISOLATED'});
    if (apiState.mode === 'denied') throw Error('secret browser error');
    if (apiState.mode === 'empty') return [];
    const response = await cdp.send('Runtime.evaluate', {
      contextId: executionContextId, expression: '(' + source + ')(...' + JSON.stringify(args) + ')',
      returnByValue: true,
    });
    if (response.exceptionDetails) throw new Error('Injection refused');
    return [{ result: response.result.value }];
  });
  await popup.addInitScript(() => {
    const api = window as any;
    api.chrome ??= {};
    api.chrome.tabs = { query: api.queryTab };
    api.chrome.scripting = { executeScript: ({ func, args, ...options }: any) => api.invoke(options, func.toString(), args) };
  });
  await popup.goto('https://popup.test/popup.html');
  popup.setDefaultTimeout(5000);
  const click = async (id = 'inspect') => {
    await popup.locator('#' + id).click();
    await popup.locator('#inspect:enabled').waitFor();
    assert.equal(await popup.evaluate(() => document.body.scrollWidth), 378);
    assert.ok(await popup.evaluate(() => document.body.scrollHeight <= 600));
  };
  t.after(() => {
    assert.deepEqual(requested, []);
    assert.deepEqual(errors, []);
  });
  assert.equal(apiState.queries, 0);
  return { popup, apiState, click };
}

test('real popup stays idle until requested, restricts targets, clears stale results and handles denial', async t => {
  const tab = await localPage(t);
  const { popup, apiState, click } = await toolbar(t, tab);
  apiState.active = 'chrome://settings';
  for (const action of ['inspect', 'auto', 'ltr', 'rtl', 'undo']) {
    await click(action);
    assert.equal(apiState.injections, 0);
    assert.match(await popup.locator('#status').innerText(), /public/);
  }
  apiState.active = tab.url();
  await click();
  assert.equal(apiState.injections, 1);
  assert.ok(await popup.locator('li').count() >= 6);
  await tab.setContent('<!doctype html><html lang="en" dir="ltr"><p>Clean</p></html>');
  await click();
  assert.equal(await popup.locator('li').count(), 0);
  assert.match(await popup.locator('#summary').innerText(), /No visible issues/);
  for (const mode of ['empty', 'denied']) {
    apiState.mode = mode;
    for (const action of ['inspect', 'rtl']) {
      await click(action);
      assert.ok(await popup.locator('#results').isHidden());
      assert.match(await popup.locator('#status').innerText(), /restricted/);
      assert.doesNotMatch(await popup.locator('body').innerText(), /secret/);
    }
  }
});

test('packaged popup repairs the active document, keeps inspection separate and undoes across popup reopen', async t => {
  const tab = await localPage(t, `<!doctype html><html lang="ar" dir="ltr"><body>
    <p dir="ltr">مرحبا بالعالم</p><p dir="rtl">English test</p></body></html>`);
  const { popup, apiState, click } = await toolbar(t, tab);
  const dirs = () => tab.locator('html,p').evaluateAll(nodes => nodes.map(el => getComputedStyle(el).direction));
  const original = await tab.content();
  await popup.locator('label').last().click();
  assert.equal(apiState.queries, 0);
  await click('rtl');
  assert.match(await popup.locator('#status').innerText(), /Select a paragraph/);
  assert.equal(await tab.content(), original);
  await tab.locator('p').first().selectText();
  await click('rtl');
  assert.deepEqual(await dirs(), ['ltr','rtl','rtl']);
  await popup.locator('label').first().click();
  await click('ltr');
  assert.deepEqual(await dirs(), ['ltr','ltr','ltr']);
  await click('auto');
  assert.deepEqual(await dirs(), ['rtl','rtl','ltr']);
  await click('inspect');
  assert.ok(await popup.locator('#results').isVisible());
  assert.match(await popup.locator('#summary').innerText(), /No visible issues/);
  assert.deepEqual(await dirs(), ['rtl','rtl','ltr']);
  await click('back');
  assert.ok(await popup.locator('#intro').isVisible());
  assert.equal(apiState.injections, 5);
  await popup.reload();
  assert.equal(apiState.queries, 5);
  await click('undo');
  assert.match(await popup.locator('#status').innerText(), /cleared/);
  assert.equal(await tab.content(), original);
  apiState.active += '-new';
  await click('rtl');
  assert.match(await popup.locator('#status').innerText(), /Page changed/);
  assert.equal(await tab.content(), original);
  assert.doesNotMatch(await popup.locator('body').innerText(), /secret|مرحبا|English test|example.test/);
});

test('the generic inspector flags the four broken Arabic fixtures and clears on their fixes', async t => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  t.after(() => page.close());
  await page.route('**/*', route => {
    const {hostname, pathname} = new URL(route.request().url());
    if (hostname !== 'layout.example.test' || !/^\/(cases|assets)\/[\w.-]+$/.test(pathname)) return route.abort();
    return route.fulfill({ path: resolve('outputs', pathname.slice(1)) });
  });
  for (const [fixture, kind] of Object.entries({nav:'Overflow', form:'Keyboard', card:'Overlap', mixed:'Mixed text'})) {
    for (const version of ['before','after']) {
      await page.goto(`https://layout.example.test/cases/${fixture}-ar-${version}.html`);
      await page.evaluate(() => document.fonts.ready);
      const {findings} = await isolated(page, inspectDocument.toString());
      if (version === 'before') assert.ok(findings.some(f => f.kind === kind), fixture + ' ' + JSON.stringify(findings));
      else assert.deepEqual(findings, [], fixture + ' ' + JSON.stringify(findings));
    }
  }
});
