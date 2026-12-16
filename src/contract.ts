import type { Finding } from './checks.js';
import type { Locale, Variant, Viewport } from './fixtures.js';
import type { compareScreenshot } from './visual.js';

export interface Result {
  fixture: string;
  locale: Locale;
  viewport: Viewport;
  variant: Variant;
  findings: Finding[];
  screenshot: string;
  preview: string;
  highlights: { x: number; y: number; width: number; height: number }[];
  visual?: Awaited<ReturnType<typeof compareScreenshot>> & { diff?: string; reference?: string };
  unexpected: string[];
}
export interface Run {
  browser: string;
  system: string;
  timestamp: string;
  results: Result[];
}

// Deliberate defects are a strict multiset of (check, target) pairs.
// New failures in a broken example should still fail the command.
function expectedFor({ variant, fixture, locale, viewport }: Result): string[] {
  if (variant === 'after') return [];
  const narrow = viewport.width <= 520;
  const rtl = locale === 'ar';
  switch (fixture) {
    case 'nav':
      return rtl ? ['icon:arrow', 'icon:clock', ...(narrow ? ['overflow:Navigation'] : [])] : [];
    case 'form':
      return [...(rtl ? ['direction:Page', 'keyboard:Confirm'] : []),
        ...(narrow ? ['clipping:Confirmation label'] : [])];
    case 'card':
      return rtl && narrow ? ['overlap:Listing title'] : [];
    case 'mixed':
      return rtl ? ['isolation:Phone'] : [];
    default:
      return [];
  }
}
export function discrepancies(result: Result) {
  const expected = expectedFor(result);
  const errors: string[] = [];
  for (const { check, target } of result.findings) {
    const key = `${check}:${target}`;
    const index = expected.indexOf(key);
    if (index === -1) errors.push(`Unexpected ${key}`);
    else expected.splice(index, 1);
  }
  if (result.visual?.status === 'failed') errors.push(result.visual.reason);
  return [...errors, ...expected.map(key => `Missing ${key}`)];
}
export const failed = (result: Result) => result.findings.length > 0 || result.visual?.status === 'failed';
