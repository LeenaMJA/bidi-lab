import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export type Evidence = {
  revision: string;
  completed: string;
  runs: { engine: string; version: string; notes: string[] }[];
};
export const record = 'outputs/review/evidence.json';

export async function revision() {
  const hash = createHash('sha256');
  for (const path of ['src/fixtures.ts', 'public/fixtures.css', 'public/fonts.css', 'public/interactions.js',
    'public/oasis.svg', 'package-lock.json', 'src/review.ts', 'src/review-layout.ts', 'src/review-input.ts', 'src/review-chrome.ts']) {
    hash.update(await readFile(path));
  }
  return hash.digest('hex');
}

// A plain build may reuse matching browser evidence, never results for changed fixtures.
export async function previousRun() {
  try {
    const evidence: Evidence = JSON.parse(await readFile(record, 'utf8'));
    if (evidence.revision === await revision()) return evidence;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
