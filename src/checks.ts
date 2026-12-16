import type { Page } from 'playwright';

export type Finding = {
  check: 'direction' | 'overflow' | 'clipping' | 'overlap' | 'keyboard' | 'isolation' | 'icon';
  target: string;
  reason: string;
};

/** Run against a freshly loaded page containing one fixture, before any interaction. */
export async function inspect(page: Page, locale: 'en' | 'ar'): Promise<Finding[]> {
  const { findings, targets, tabBudget } = await page.evaluate((language) => {
    const html = document.documentElement;
    const fixture = document.querySelector<HTMLElement>('[data-fixture]');
    if (!fixture) throw new Error('Missing [data-fixture] on the test page');

    const findings: Finding[] = [];
    const expected = language === 'ar' ? 'rtl' : 'ltr';
    const visible = (el: Element) =>
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const label = (el: Element) =>
      el.getAttribute('data-name') || el.getAttribute('aria-label') || el.id ||
      el.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40) || el.localName;

    const pageDir = getComputedStyle(html).direction;
    const fixtureDir = getComputedStyle(fixture).direction;
    const mismatches = [];
    if (html.lang !== language) mismatches.push(`expected lang="${language}", found "${html.lang}"`);
    if (html.dir !== expected) mismatches.push(`expected dir="${expected}", found "${html.dir}"`);
    if (pageDir !== expected) mismatches.push(`page computes to ${pageDir} instead of ${expected}`);
    if (fixtureDir !== expected) mismatches.push(`fixture computes to ${fixtureDir} instead of ${expected}`);
    // Opt in only structural elements. Inputs and mixed text may need a different direction.
    for (const node of fixture.querySelectorAll('[data-match-dir]')) {
      const actual = getComputedStyle(node).direction;
      if (visible(node) && actual !== expected && actual !== fixtureDir) {
        mismatches.push(`${node.localName} computes to ${actual} instead of ${expected}`);
      }
    }
    if (mismatches.length) {
      findings.push({
        check: 'direction', target: 'Page',
        reason: `Has a direction mismatch (${mismatches.join(', ')}).`,
      });
    }

    // Scroll dimensions can miss content displaced past the start of the scroll range.
    // Also measure boxes on both sides, stopping at each nested clipping boundary.
    function excess(box: HTMLElement) {
      const rect = box.getBoundingClientRect();
      const left = rect.left + box.clientLeft;
      const top = rect.top + box.clientTop;
      const right = left + box.clientWidth;
      const bottom = top + box.clientHeight;
      let x = box.scrollWidth - box.clientWidth;
      let y = box.scrollHeight - box.clientHeight;
      function visit(parent: Element, horizontal: boolean, vertical: boolean) {
        for (const child of parent.children) {
          if (!visible(child)) continue;
          const bounds = child.getBoundingClientRect();
          if (horizontal) x = Math.max(x, left - bounds.left, bounds.right - right);
          if (vertical) y = Math.max(y, top - bounds.top, bounds.bottom - bottom);
          if (!(child instanceof HTMLElement)) continue;
          const style = getComputedStyle(child);
          const scanX = horizontal && style.overflowX === 'visible';
          const scanY = vertical && style.overflowY === 'visible';
          if (scanX || scanY) visit(child, scanX, scanY);
        }
      }
      visit(box, true, true);
      // clientWidth and scrollWidth round to whole CSS pixels.
      return { x: x > 1 ? Math.round(x) : 0, y: y > 1 ? Math.round(y) : 0 };
    }

    const viewportSpill = excess(html).x;
    const fixtureSpill = excess(fixture).x;
    if (viewportSpill || fixtureSpill) {
      const details = [];
      if (viewportSpill) details.push(`${viewportSpill}px beyond the viewport`);
      if (fixtureSpill) details.push(`${fixtureSpill}px beyond the fixture`);
      findings.push({
        check: 'overflow', target: fixture.getAttribute('data-name') || 'Fixture',
        reason: `Extends ${details.join(' and ')}.`,
      });
    }

    for (const box of fixture.querySelectorAll<HTMLElement>('[data-clip]')) {
      const style = getComputedStyle(box);
      if (!visible(box) || style.display === 'inline') continue;
      const { x, y } = excess(box);
      const details = [];
      if (x && ['clip', 'hidden'].includes(style.overflowX)) details.push(`${x}px horizontally`);
      if (y && ['clip', 'hidden'].includes(style.overflowY)) details.push(`${y}px vertically`);
      if (details.length) {
        findings.push({
          check: 'clipping', target: label(box), reason: `Clips content by ${details.join(' and ')}.`,
        });
      }
    }

    const peers = [...fixture.querySelectorAll('[data-collision]')].filter(visible);
    for (const [i, first] of peers.entries()) {
      const a = first.getBoundingClientRect();
      for (const second of peers.slice(i + 1)) {
        if (first.parentElement !== second.parentElement) continue;
        const b = second.getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) {
          findings.push({
            check: 'overlap', target: label(first),
          reason: `Overlaps the ${label(second)} by ${Math.round(w)} × ${Math.round(h)} px.`,
          });
        }
      }
    }

    for (const token of fixture.querySelectorAll('[data-isolate]')) {
      const { direction, unicodeBidi } = getComputedStyle(token);
      if (visible(token) && (direction !== 'ltr' || unicodeBidi !== 'isolate')) {
        findings.push({
          check: 'isolation', target: label(token),
          reason: `Needs isolated LTR text. Found direction ${direction} and unicode-bidi ${unicodeBidi}.`,
        });
      }
    }

    for (const icon of fixture.querySelectorAll('[data-icon]')) {
      if (!visible(icon)) continue;
      const mirror = icon.getAttribute('data-icon') === 'mirror' && expected === 'rtl';
      const transform = getComputedStyle(icon).transform;
      const matrix = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
      if (matrix.d <= 0 || (mirror ? matrix.a >= 0 : matrix.a <= 0)) {
        findings.push({
          check: 'icon', target: label(icon),
          reason: mirror ? 'Should point left in RTL.' : 'Should keep its original orientation.',
        });
      }
    }

    const targets = [...document.querySelectorAll('[data-tab]')]
      .map((el, index) => ({ el, index }))
      .filter(({ el }) => visible(el) && !el.matches(':disabled'))
      .map(({ el, index }) => ({ index, name: label(el) }));
    const tabBudget = [...document.querySelectorAll<HTMLElement>('*')].filter(el => el.tabIndex >= 0).length + 1;
    return { findings, targets, tabBudget };
  }, locale);

  // Never focus a target programmatically. A tabindex of -1 must fail if Tab skips it.
  const missing = new Map(targets.map(({ index, name }) => [index, name]));
  for (let i = 0; missing.size && i < tabBudget; i++) {
    await page.keyboard.press('Tab');
    const index = await page.evaluate(() =>
      [...document.querySelectorAll('[data-tab]')].findIndex(el => el === document.activeElement),
    );
    missing.delete(index);
  }
  for (const target of missing.values()) {
    findings.push({ check: 'keyboard', target, reason: 'Was skipped during Tab navigation.' });
  }
  return findings;
}
