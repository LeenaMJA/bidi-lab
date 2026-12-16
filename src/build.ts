import { previousRun } from './evidence.js';
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { fixturePage, fixtures, locales, slug, variants } from './fixtures.js';
import { playground, checklist, shell } from './ui.js';

await mkdir('outputs/cases', { recursive: true });
await cp('public', 'outputs/assets', { recursive: true });
for (const [family, subset, name] of [
  ['inter', 'latin', 'inter'], ['newsreader', 'latin', 'newsreader'],
  ['noto-sans-arabic', 'arabic', 'arabic'],
]) {
  const base = `node_modules/@fontsource-variable/${family}`;
  await copyFile(`${base}/files/${family}-${subset}-wght-normal.woff2`, `outputs/assets/${name}.woff2`);
  await copyFile(`${base}/LICENSE`, `outputs/assets/${name}-LICENSE.txt`);
}
const ids = new Set<string>();
for (const fixture of fixtures) {
  if (!/^[a-z][a-z0-9-]*$/.test(fixture.id) || ids.has(fixture.id)) {
    throw new Error(`Invalid or duplicate fixture id: ${fixture.id}`);
  }
  ids.add(fixture.id);
  for (const locale of locales) {
    for (const variant of variants) {
      const file = slug(fixture.id, locale, variant);
      await writeFile(`outputs/cases/${file}.html`, fixturePage(fixture, locale, variant));
    }
  }
}

await writeFile('outputs/demo.html', await playground());
await writeFile('outputs/checklist.html', await checklist(await previousRun()));
// A standalone build can precede the first test run.
const start = await shell('report', 'Layout report', `<div class="intro"><div>
  <h1>Layout report</h1><p>Run <code>npm run demo</code> to generate the first report.</p>
  </div><a class="button" href="demo.html">Open playground</a></div>`);
try {
  await writeFile('outputs/index.html', start, { flag: 'wx' });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
}

await copyFile('node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-italic.woff2', 'outputs/assets/newsreader-italic.woff2');
await import('./build-extension.js');
await copyFile('Bidi.command', 'outputs/Bidi.command');
