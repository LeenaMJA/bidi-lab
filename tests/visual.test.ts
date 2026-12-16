import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { PNG } from 'pngjs';
import { compareScreenshot } from '../src/visual.js';

async function files(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'layout-visual-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const baseline = join(root, 'baselines', 'card.png');
  const diff = join(root, 'diffs', 'card.png');
  const compare = (input: Buffer, update = false) =>
    compareScreenshot(input, baseline, diff, update);
  return { baseline, diff, compare };
}

function screenshot(blackPixels = 0, width = 100): Buffer {
  const image = new PNG({ width, height: 10 });
  image.data.fill(255);
  image.data.fill(Buffer.from([0, 0, 0, 255]), 0, blackPixels * 4);
  return PNG.sync.write(image);
}

test('only an explicit update creates a baseline', async (t) => {
  const { baseline, compare } = await files(t);
  const missing = await compare(screenshot());
  assert.equal(missing.status, 'failed');
  assert.equal(missing.hasDiff, false);
  await assert.rejects(readFile(baseline), { code: 'ENOENT' });
  assert.equal((await compare(screenshot(), true)).status, 'updated');
  assert.equal((await compare(screenshot())).status, 'passed');
});

test('allows exactly 0.1% change and writes a diff above it', async (t) => {
  const { baseline, diff, compare } = await files(t);
  await compare(screenshot(), true);
  assert.equal((await compare(screenshot(1))).status, 'passed');
  await assert.rejects(readFile(diff), { code: 'ENOENT' });
  const result = await compare(screenshot(2));
  assert.equal(result.status, 'failed');
  assert.equal(result.hasDiff, true);
  assert.equal(PNG.sync.read(await readFile(diff)).width, 100);
  assert.deepEqual(await readFile(baseline), screenshot());
});

test('a size change fails even on blank images and yields a full-size diff', async (t) => {
  const { diff, compare } = await files(t);
  await compare(screenshot(), true);
  const result = await compare(screenshot(0, 101));
  assert.equal(result.status, 'failed');
  assert.match(result.reason, /100 × 10.*101 × 10/);
  assert.equal(PNG.sync.read(await readFile(diff)).width, 101);
});
