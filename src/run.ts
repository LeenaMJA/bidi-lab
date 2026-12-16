import { execFile } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { inspect } from './checks.js';
import { discrepancies, failed, type Result, type Run } from './contract.js';
import { fixtures, locales, slug, variants, viewports } from './fixtures.js';
import { report } from './report.js';
import { compareScreenshot } from './visual.js';

const update = process.argv.includes('--update');
const fileURL = (name: string) => pathToFileURL(resolve('outputs', name)).href;
const key = (r: Result) => `${slug(r.fixture, r.locale, r.variant)}-${r.viewport.width}`;

// Sample the unmodified viewport once. The compact preview and the baseline are
// the same exact pixels, cropped to the outer fixture box (including padding).
async function capture(page: Page, result: Result) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(request.url()));
  const name = slug(result.fixture, result.locale, result.variant);
  await page.goto(fileURL(`cases/${name}.html`));
  const box = await page.evaluate(async () => {
    const loaded = await Promise.all([
      document.fonts.load('400 16px Inter', 'A'),
      document.fonts.load('700 16px Noto', 'ع'),
      ...Array.from(document.images, img => img.decode()),
    ]);
    if (!loaded[0].length || !loaded[1].length) throw new Error('Pinned font unavailable');
    await document.fonts.ready;
    const rect = document.querySelector('[data-fixture]')!.getBoundingClientRect();
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    const width = Math.min(innerWidth, Math.ceil(rect.right)) - x;
    const height = Math.min(innerHeight, Math.ceil(rect.bottom)) - y;
    const rtlScroll = document.dir === 'rtl' && document.documentElement.scrollWidth > innerWidth;
    if (width <= 0 || height <= 0) return { x: 0, y: 0, width: innerWidth, height: innerHeight, rtlScroll };
    return { x, y, width, height, rtlScroll };
  });
  if (errors.length) throw new Error(`${name}: ${errors.join(', ')}`);
  // Chromium offsets ordinary RTL screenshots when scrollWidth exceeds innerWidth.
  // RTL starts on the right, so keep the rightmost viewport of a full-page capture.
  const capture = await page.screenshot({
    fullPage: box.rtlScroll, omitBackground: true, animations: 'disabled', caret: 'hide',
  });
  let screen: PNG = PNG.sync.read(capture);
  if (box.rtlScroll) {
    const viewport = new PNG(result.viewport);
    PNG.bitblt(screen, viewport, screen.width - viewport.width, 0, viewport.width, viewport.height, 0, 0);
    await writeFile(`outputs/${result.screenshot}`, PNG.sync.write(viewport));
    screen = viewport;
  } else {
    await writeFile(`outputs/${result.screenshot}`, capture);
  }
  const image = new PNG({ width: box.width, height: box.height });
  PNG.bitblt(screen, image, box.x, box.y, image.width, image.height, 0, 0);
  const png = PNG.sync.write(image);
  await writeFile(`outputs/${result.preview}`, png);

  // Record annotation positions before Tab can scroll or change the layout.
  const positions = await page.evaluate(({ box, width, height }) =>
    [...document.querySelectorAll('[data-name]:not([data-fixture])')]
      .map(el => {
        const rect = el.getBoundingClientRect();
        return { name: el.getAttribute('data-name'), bounds: {
          x: (rect.x - box.x) / width, y: (rect.y - box.y) / height,
          width: rect.width / width, height: rect.height / height,
        } };
      }), { box, width: image.width, height: image.height });
  result.findings = await inspect(page, result.locale);
  result.highlights = positions.filter(p => result.findings.some(f => f.target === p.name)).map(p => p.bounds);
  if (errors.length) throw new Error(`${name}: ${errors.join(', ')}`);
  return png;
}

await mkdir('outputs/screens', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
const run: Run = { browser: browser.version(), system: `${process.platform} ${process.arch}`,
  timestamp: new Date().toISOString(), results: [] };
const snapshots = new Map<Result, Buffer>();
try {
  for (const fixture of fixtures) {
    for (const locale of locales) {
      for (const viewport of viewports) {
        for (const variant of variants) {
          const id = `${slug(fixture.id, locale, variant)}-${viewport.width}`;
          const result: Result = {
            fixture: fixture.id, locale, viewport, variant, findings: [], unexpected: [], highlights: [],
            screenshot: `screens/${id}.png`, preview: `screens/${id}-crop.png`,
          };
          const page = await browser.newPage({
            viewport, screen: viewport, deviceScaleFactor: 1, locale: locale === 'ar' ? 'ar-SA' : 'en-US',
            timezoneId: 'UTC', colorScheme: 'light', reducedMotion: 'reduce', forcedColors: 'none',
            isMobile: false, hasTouch: false, serviceWorkers: 'block',
          });
          try {
            const png = await capture(page, result);
            run.results.push(result);
            if (fixture.visual && variant === 'after') snapshots.set(result, png);
          } finally {
            await page.close();
          }
        }
      }
    }
  }
} finally {
  await browser.close();
}

// Never bless images when the semantic/geometry contract has failed.
const canUpdate = update && run.results.every(r => !discrepancies(r).length);
for (const [result, png] of snapshots) {
  const id = key(result);
  const diff = `screens/${id}-diff.png`;
  const baseline = `baselines/${id}.png`;
  const comparison = await compareScreenshot(png, baseline, `outputs/${diff}`, canUpdate);
  result.visual = comparison;
  if (comparison.hasDiff) result.visual.diff = diff;
  if (comparison.status !== 'failed' || comparison.hasDiff) {
    result.visual.reference = `screens/${id}-reference.png`;
    await copyFile(baseline, `outputs/${result.visual.reference}`);
  }
}
for (const result of run.results) {
  result.unexpected = discrepancies(result);
  const status = result.unexpected.length ? 'UNEXPECTED' : failed(result) ? 'FAIL (seeded)' : 'PASS';
  const reasons = result.findings.map(f => `${f.check} (${f.target})`);
  console.log(status.padEnd(15), key(result).padEnd(24), reasons.join(', '), result.unexpected.join(', '));
}
await writeFile('outputs/results.json', JSON.stringify(run, null, 2));
for (const variant of variants) {
  const group = run.results.filter(r => r.variant === variant);
  console.log(`${variant}: ${group.filter(failed).length}/${group.length} failed`);
}
const unexpected = run.results.filter(r => r.unexpected.length);
console.log(`${unexpected.length} unexpected cases. ${snapshots.size} visual checks ${canUpdate ? 'updated' : 'run'}.`);
if (unexpected.length) process.exitCode = 1;
await writeFile('outputs/index.html', await report(run));
console.log(fileURL('index.html'));
if (process.argv.includes('--open') && !process.env.CI) {
  const open = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  execFile(open, [resolve('outputs/index.html')], error => {
    if (error) console.warn('Open the report using the file link above.');
  });
}
