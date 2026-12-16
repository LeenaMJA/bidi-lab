import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { record, revision, type Evidence } from './evidence.js';
import { reviewChrome } from './review-chrome.js';
import { reviewInput } from './review-input.js';
import { reviewLayout } from './review-layout.js';
import { checklist } from './ui.js';

const runs: Evidence['runs'] = [];
await mkdir('outputs/review', { recursive: true });
await writeFile('outputs/checklist.html', await checklist());
for (const [engine, type] of Object.entries({chromium, firefox, webkit})) {
  const browser = await type.launch();
  try {
    const notes = [...await reviewLayout(browser, engine), ...await reviewInput(browser, engine)];
    console.log(engine, browser.version(), ...notes);
    runs.push({engine, version: browser.version(), notes});
  } finally { await browser.close(); }
}
if (process.argv.includes('--chrome')) {
  const chrome = await reviewChrome();
  console.log(chrome);
  runs.push(chrome);
}
const evidence: Evidence = { revision: await revision(), completed: new Date().toISOString(), runs };
await writeFile(record, JSON.stringify(evidence, null, 2) + '\n');
await writeFile('outputs/checklist.html', await checklist(evidence));
console.log('Browser checks complete. Human review remains open in outputs/checklist.html.');
