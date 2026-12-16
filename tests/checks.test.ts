import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { inspect } from '../src/checks.js';

let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function probe(body: string, locale: 'en' | 'ar' = 'en',
  attrs = locale === 'ar' ? 'lang="ar" dir="rtl"' : 'lang="en" dir="ltr"') {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  try {
    await page.setContent(`<!doctype html><html ${attrs}><body style="margin:0">${body}</body></html>`);
    return (await inspect(page, locale)).map(({ check, target }) => [check, target]);
  } finally {
    await page.close();
  }
}

test('requires matching language, explicit direction and correct fixture direction', async () => {
  const sample = '<main data-fixture>Text</main>';
  const failure = [['direction', 'Page']];
  assert.deepEqual(await probe(sample, 'en', 'lang="en"'), failure);
  assert.deepEqual(await probe(sample, 'ar', 'lang="en" dir="rtl"'), failure);
  assert.deepEqual(await probe('<main data-fixture style="direction:ltr">نص</main>', 'ar'), failure);
  assert.deepEqual(await probe('<main data-fixture><form data-match-dir dir="ltr"></form></main>', 'ar'), failure);
  assert.deepEqual(await probe('<main data-fixture><input dir="ltr"></main>', 'ar'), []);
  assert.deepEqual(await probe(sample, 'ar'), []);
});

test('detects negative left overflow even when scrollWidth does not grow', async () => {
  const sample = '<main data-fixture data-name="Header"><div style="position:relative;left:-12px">X</div></main>';
  assert.deepEqual(await probe(sample), [['overflow', 'Header']]);
});

test('distinguishes clipped text from visible text extending into available space', async () => {
  const sample = (overflow: string) => `<main data-fixture>
    <div data-clip data-name="Fare" style="width:12px;white-space:nowrap;overflow:${overflow}">USD 129.00</div>
  </main>`;
  assert.deepEqual(await probe(sample('hidden')), [['clipping', 'Fare']]);
  assert.deepEqual(await probe(sample('visible')), []);
});

test('only reports intersecting marked siblings, ignoring nested and decorative layers', async () => {
  const sample = `<main data-fixture style="display:grid">
    <div data-collision data-name="Title" style="grid-area:1/1"><span data-collision>Title</span></div>
    <div data-collision style="grid-area:1/1">Badge</div>
    <div style="grid-area:1/1">Decoration</div>
    <div data-collision style="grid-area:1/2">Adjacent</div>
  </main>`;
  assert.deepEqual(await probe(sample), [['overlap', 'Title']]);
});

test('Tab skips the excluded button but still reaches the next enabled control', async () => {
  const sample = `<main data-fixture>
    <button data-tab disabled>Disabled</button><button data-tab hidden>Hidden</button>
    <button data-tab tabindex="-1">Skipped</button><button data-tab>Next</button>
  </main>`;
  assert.deepEqual(await probe(sample), [['keyboard', 'Skipped']]);
});

test('RTL requires isolated tokens and selective icon mirroring', async () => {
  const sample = `<main data-fixture>
    <bdi data-isolate dir="ltr">12:30</bdi>
    <span data-isolate style="direction:ltr">13:30</span>
    <svg data-icon="mirror" data-name="Next" width="16" height="16"></svg>
    <svg data-icon="keep" data-name="Clock" width="16" height="16" style="transform:scaleX(-1)"></svg>
  </main>`;
  assert.deepEqual(await probe(sample, 'ar'), [
    ['isolation', '13:30'], ['icon', 'Next'], ['icon', 'Clock'],
  ]);
});
