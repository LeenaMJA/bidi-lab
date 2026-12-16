import assert from 'node:assert/strict';
import { after, before, test, type TestContext } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { changeDirection } from '../src/direction.js';

let browser: Browser;
before(async () => {
  browser = await chromium.launch({ channel: process.env.BIDI_CHROME ? 'chrome' : undefined, args: ['--disable-extensions'] });
});
after(async () => { await browser?.close(); });

const site = 'https://reader.example.test/story?secret';
async function fixture(t: TestContext, html: string, url = site) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const requests: string[] = [];
  await page.route('**/*', route => {
    const request = route.request();
    if (request.url() === url && request.isNavigationRequest() && request.frame() === page.mainFrame())
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' + html });
    requests.push(request.url());
    return route.abort();
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(requests, []);
  });
  await page.goto(url);
  assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');

  // Each toolbar click serializes a fresh function into the same isolated world.
  // Reuse that world across clicks, but create a new one after a reload.
  const cdp = await page.context().newCDPSession(page);
  async function connect() {
    const { frameTree } = await cdp.send('Page.getFrameTree');
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id });
    return async (action: Parameters<typeof changeDirection>[0], scope: 'page' | 'selection' = 'page', expected = url) => {
      const args = JSON.stringify([action, scope, expected]);
      const response = await cdp.send('Runtime.evaluate', {
        expression: `(${changeDirection.toString()})(...${args})`,
        contextId: executionContextId, returnByValue: true,
      });
      assert.equal(response.exceptionDetails, undefined, response.exceptionDetails?.exception?.description);
      const result = response.result.value as ReturnType<typeof changeDirection>;
      assert.doesNotMatch(JSON.stringify(result), /secret|example\.test|مرحبا|English|123456/);
      return result;
    };
  }
  const directions = (selector: string) =>
    page.locator(selector).evaluateAll(nodes => nodes.map(node => getComputedStyle(node).direction));
  return { page, directions, connect, run: await connect() };
}

test('manual page direction beats conflicting CSS in both directions and undo restores the originals', async t => {
  const { page, run, directions } = await fixture(t, `<html dir="rtl" lang="ar" style="direction: rtl !important">
    <body dir="ltr" style="direction: rtl; color: teal">
      <p style="direction: rtl !important; text-align: right !important">مرحبا</p>
      <p dir="ltr" style="text-align: left">English</p></body></html>`);
  const state = () => page.locator('html,body,p').evaluateAll(nodes => nodes.map(el => {
    const { style } = el as HTMLElement;
    const declarations = Object.fromEntries([...style].map(name =>
      [name, [style.getPropertyValue(name), style.getPropertyPriority(name)]]));
    return {
      lang: el.getAttribute('lang'), dir: el.getAttribute('dir'), declarations, text: el.textContent,
      direction: getComputedStyle(el).direction, align: getComputedStyle(el).textAlign,
    };
  }));
  const before = await state();
  for (const mode of ['ltr', 'rtl', 'ltr'] as const) {
    const result = await run(mode);
    assert.equal(result.status, 'applied');
    assert.ok(result.count > 0);
    assert.deepEqual(await directions('html,body,p'), [mode, mode, mode, mode]);
  }
  assert.equal((await run('undo', 'selection')).status, 'undone');
  assert.deepEqual(await state(), before);
  assert.equal((await run('undo')).status, 'empty');
});

test('auto places Arabic and English on their own starting edges while preserving isolates, code and text', async t => {
  const { page, run, directions } = await fixture(t, `<html lang="en" dir="ltr"><body>
    <p style="text-align:left">مرحبا <bdi dir="ltr">+123456</bdi></p>
    <p dir="rtl" style="text-align:right">English <bdi dir="rtl">مرحبا</bdi></p>
    <pre dir="ltr"><code>مرحبا</code></pre></body></html>`);
  const content = () => page.locator('body').textContent();
  const original = await content();
  const preserved = await directions('bdi,pre,code');
  assert.equal((await run('auto')).status, 'applied');
  assert.deepEqual(await directions('p'), ['rtl', 'ltr']);
  const edges = await page.locator('p').evaluateAll(nodes => nodes.map(node => {
    const block = node.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    const line = range.getBoundingClientRect();
    return line.left - block.left < block.right - line.right ? 'left' : 'right';
  }));
  assert.deepEqual(edges, ['right', 'left']);
  assert.deepEqual(await directions('bdi,pre,code'), preserved);
  assert.equal(await content(), original);
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('p'), ['ltr', 'rtl']);
});

test('selection covers only the paragraphs touched, even for a range starting inside an inline element', async t => {
  const { page, run, directions } = await fixture(t, `<html dir="ltr"><body>
    <p>Before</p><p>One <em>two</em></p><p>Three four</p><p>After</p></body></html>`);
  assert.equal((await run('rtl', 'selection')).status, 'no-selection');
  assert.deepEqual(await directions('html,body,p'), Array(6).fill('ltr'));
  const selection = await page.evaluate(() => {
    const start = document.querySelector('em')!.firstChild!;
    const end = document.querySelectorAll('p')[2].firstChild!;
    getSelection()!.setBaseAndExtent(start, 1, end, 3);
    return getSelection()!.toString();
  });
  assert.equal((await run('rtl', 'selection')).status, 'applied');
  assert.deepEqual(await directions('html,body,p'), ['ltr','ltr','ltr','rtl','rtl','ltr']);
  assert.equal(await page.evaluate(() => getSelection()!.toString()), selection);
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('html,body,p'), Array(6).fill('ltr'));
});

test('focused field changes direction without editing the value, caret, focus or neighboring fields', async t => {
  const { page, run, directions } = await fixture(t, `<html dir="ltr"><body>
    <input value="English"><textarea>secret مرحبا 123456</textarea><input type="password" value="secret"></body></html>`);
  const field = page.locator('textarea');
  await field.focus();
  await field.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(3, 3));
  const state = () => field.evaluate(el => {
    const input = el as HTMLTextAreaElement;
    return [input.value, input.selectionStart, input.selectionEnd, document.activeElement === input];
  });
  const original = await state();
  assert.equal((await run('rtl', 'selection')).status, 'applied');
  assert.deepEqual(await directions('body,input,textarea'), ['ltr','ltr','rtl','ltr']);
  assert.deepEqual(await state(), original);
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('body,input,textarea'), Array(4).fill('ltr'));
  assert.deepEqual(await state(), original);
  await page.locator('input[type=password]').focus();
  assert.equal((await run('rtl', 'selection')).status, 'no-selection');
  assert.deepEqual(await directions('body,input,textarea'), Array(4).fill('ltr'));
});

test('an editor with a collapsed caret can be fixed without changing its neighbors or markup', async t => {
  const { page, directions, run } = await fixture(t, `<html dir="ltr"><body><p>English</p>
    <div contenteditable="true"><strong>مرحبا</strong> 123456</div><div>After</div></body></html>`);
  const editor = page.locator('[contenteditable]');
  await editor.focus();
  await editor.evaluate(el => getSelection()!.collapse(el.firstChild!.firstChild!, 1));
  const state = () => editor.evaluate(el => [
    el.innerHTML, el === document.activeElement,
    getSelection()!.anchorNode === el.firstChild!.firstChild, getSelection()!.anchorOffset,
  ]);
  const before = await state();
  assert.equal((await run('rtl', 'selection')).status, 'applied');
  assert.deepEqual(await directions('body,p,div'), ['ltr', 'ltr', 'rtl', 'ltr']);
  assert.deepEqual(await state(), before);
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('body,p,div'), Array(4).fill('ltr'));
  assert.deepEqual(await state(), before);
});

test('auto on a focused text field follows the first strong character as typing changes', async t => {
  const { page, directions, run } = await fixture(t, '<html dir="ltr"><body><input type="text"></body></html>');
  const field = page.locator('input');
  await field.focus();
  assert.equal((await run('auto', 'selection')).status, 'applied');
  for (const [text, direction] of [['123 مرحبا', 'rtl'], ['123 English', 'ltr'], ['مرحبا', 'rtl']]) {
    await field.selectText();
    await page.keyboard.insertText(text);
    assert.deepEqual(await directions('body,input'), ['ltr', direction]);
  }
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('body,input'), ['ltr', 'ltr']);
});

test('auto after manual overrides author CSS and undo leaves later site edits in place', async t => {
  const { page, directions, run } = await fixture(t, `<html dir="ltr"><head>
    <style>p { direction: ltr !important }</style></head><body><p>مرحبا</p></body></html>`);
  assert.equal((await run('ltr')).status, 'applied');
  assert.deepEqual(await directions('p'), ['ltr']);
  assert.equal((await run('auto')).status, 'applied');
  assert.deepEqual(await directions('p'), ['rtl']);
  await page.locator('p').evaluate(el => {
    const block = el as HTMLElement;
    block.dir = 'ltr';
    block.style.textAlign = 'center';
    block.style.color = 'teal';
    block.textContent = 'English';
  });
  assert.equal((await run('undo')).status, 'undone');
  assert.deepEqual(await directions('p'), ['ltr']);
  assert.deepEqual(await page.locator('p').evaluate(el => {
    const block = el as HTMLElement;
    return [block.dir, block.style.textAlign, block.style.color, block.textContent, block.style.unicodeBidi];
  }), ['ltr', 'center', 'teal', 'English', '']);
});

test('fixes and undo state expire with the document, even when the URL stays the same', async t => {
  const { page, directions, connect, run } = await fixture(t, '<html dir="ltr"><body><p>English</p></body></html>');
  assert.equal((await run('rtl')).status, 'applied');
  await page.reload();
  const fresh = await connect();
  assert.equal((await fresh('undo')).status, 'empty');
  assert.deepEqual(await directions('html,body,p'), ['ltr','ltr','ltr']);
});

test('isolated function refuses changed URLs and nonpublic pages before any edits', async t => {
  for (const [actual, expected] of [[site, site + '-other'], ['http://localhost/', 'http://localhost/']]) {
    const { page, run } = await fixture(t, '<html dir="ltr"><body><p>English</p></body></html>', actual);
    const before = await page.content();
    assert.equal((await run('rtl', 'page', expected)).status, 'blocked');
    assert.equal(await page.content(), before);
  }
});

test('Auto reconciles page and body direction with language and leaves mixed paragraphs independent', async t => {
  for (const [language, wrong, expected] of [['en-CA','rtl','ltr'], ['ar-SA','ltr','rtl']]) {
    const { page, run, directions } = await fixture(t, `<html lang="${language}" dir="${wrong}">
      <body style="direction:${wrong} !important"><p>123 مرحباً</p><p>123 English</p></body></html>`);
    assert.equal((await run('auto')).status, 'applied');
    assert.deepEqual(await directions('html,body,p'), [expected,expected,'rtl','ltr']);
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    await run('undo');
    assert.deepEqual(await directions('html,body,p'), [wrong,wrong,wrong,wrong]);
  }
});

test('page and selected-editor repairs leave rich text draft HTML and password attributes intact', async t => {
  const { page, run } = await fixture(t, `<html dir="ltr" lang="en"><body>
    <div contenteditable="true"><p>مرحبا <strong>123456</strong></p><p>English</p></div>
    <input type="password" value="secret"></body></html>`);
  const editor = page.locator('[contenteditable]');
  const contents = () => page.evaluate(() => [
    document.querySelector('div')!.innerHTML, document.querySelector('input')!.outerHTML,
  ]);
  const original = await contents();
  await editor.focus();
  await page.locator('strong').selectText();
  assert.equal((await run('rtl', 'selection')).status, 'applied');
  assert.deepEqual(await contents(), original);
  for (const mode of ['ltr','auto','rtl','undo'] as const) {
    await run(mode);
    assert.deepEqual(await contents(), original);
  }
});

test('a large form respects the target limit and supports undo', async t => {
  const { page, run } = await fixture(t, '<html><body><form>' + '<input>'.repeat(1550) + '</form></body></html>');
  const result = await run('auto');
  assert.equal(result.limited, true);
  assert.equal(result.count, 1500);
  assert.equal(await page.locator('input[dir]').count(), 1500);
  await run('undo');
  assert.equal(await page.locator('input[dir]').count(), 0);
});
