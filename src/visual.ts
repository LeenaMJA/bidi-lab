import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

type Comparison = {
  status: 'passed' | 'updated' | 'failed';
  reason: string;
  hasDiff: boolean;
};

// Make a size change visible in the diff, even on a white page.
function pixels(image: PNG, width: number, height: number): Buffer {
  if (image.width === width && image.height === height) return image.data;
  const padded = new PNG({ width, height });
  padded.data.fill(Buffer.from([255, 0, 255, 255]));
  PNG.bitblt(image, padded, 0, 0, image.width, image.height, 0, 0);
  return padded.data;
}

export async function compareScreenshot(
  actual: Buffer,
  baselinePath: string,
  diffPath: string,
  update: boolean,
): Promise<Comparison> {
  const current = PNG.sync.read(actual);
  if (update) {
    await mkdir(dirname(baselinePath), { recursive: true });
    await writeFile(baselinePath, actual);
    return { status: 'updated', reason: 'Baseline saved.', hasDiff: false };
  }

  let baseline: Buffer;
  try {
    baseline = await readFile(baselinePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { status: 'failed', reason: 'Missing screenshot baseline.', hasDiff: false };
  }

  const expected = PNG.sync.read(baseline);
  const resized = expected.width !== current.width || expected.height !== current.height;
  const width = Math.max(expected.width, current.width);
  const height = Math.max(expected.height, current.height);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(
    pixels(expected, width, height), pixels(current, width, height),
    diff.data, width, height, { threshold: 0.15, includeAA: false },
  );

  const total = width * height;
  const failed = resized || changed > total * 0.001;
  const reason = resized
    ? `Expected ${expected.width} × ${expected.height} px, received ${current.width} × ${current.height} px.`
    : `${changed} of ${total} pixels changed (limit 0.1%).`;
  if (failed) {
    await mkdir(dirname(diffPath), { recursive: true });
    await writeFile(diffPath, PNG.sync.write(diff));
  }
  return { status: failed ? 'failed' : 'passed', reason, hasDiff: failed };
}
