export type Scan = {
  lang: string;
  dir: string;
  computed: string;
  width: number;
  height: number;
  scanned: number;
  truncated: boolean;
  findings: {
    kind: 'Direction' | 'Overflow' | 'Clipping' | 'Overlap' | 'Mixed text' | 'Keyboard';
    target: string;
    reason: string;
  }[];
};

// A name check cannot determine which address a public-looking domain resolves to.
export function isPublicSite(raw: string): boolean {
  try {
    const { hostname, protocol, pathname, username, password } = new URL(raw);
    const host = hostname.toLowerCase().replace(/\.+$/, '');
    return !username && !password && /^https?:$/.test(protocol) && host.includes('.') && !host.includes(':') &&
      !/^[\d.]+$/.test(host) &&
      !/\.(localhost|local|localdomain|home|arpa|lan|internal|intranet|corp|onion|private)$/.test(host) &&
      host !== 'chromewebstore.google.com' &&
      !(host === 'chrome.google.com' && /^\/webstore(\/|$)/i.test(pathname));
  } catch {
    return false;
  }
}

// Chrome serializes only this function for executeScript. Keep every helper inside it.
export function inspectDocument(): Scan {
  // Repeat isPublicSite in the actual target in case the tab navigated after the click.
  const { hostname, protocol, pathname, username, password } = new URL(location.href);
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  if (username || password || !/^https?:$/.test(protocol) || !host.includes('.') || host.includes(':') ||
      /^[\d.]+$/.test(host) ||
      /\.(localhost|local|localdomain|home|arpa|lan|internal|intranet|corp|onion|private)$/.test(host) ||
      host === 'chromewebstore.google.com' ||
      (host === 'chrome.google.com' && /^\/webstore(\/|$)/i.test(pathname))) {
    throw new Error('Choose a public HTTP or HTTPS page.');
  }

  const root = document.documentElement;
  const rawLang = (root.getAttribute('lang') || '').trim();
  const rawDir = (root.getAttribute('dir') || '').trim().toLowerCase();
  // Never echo arbitrary attribute values, text, URLs, form data, IDs or classes.
  const lang = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/i.test(rawLang) ? rawLang : '';
  const dir = /^(rtl|ltr|auto)$/.test(rawDir) ? rawDir : '';
  const computed = getComputedStyle(root).direction;
  const width = document.compatMode === 'BackCompat' ? innerWidth : root.clientWidth || innerWidth;
  const height = document.compatMode === 'BackCompat' ? innerHeight : root.clientHeight || innerHeight;
  const result: Scan = { lang, dir, computed, width, height, scanned: 0, truncated: false, findings: [] };
  function report(kind: Scan['findings'][number]['kind'], target: string, reason: string) {
    if (result.findings.length < 40) result.findings.push({ kind, target, reason });
    else result.truncated = true;
  }

  if (!lang) report('Direction', 'html', rawLang ? 'Check the unsupported language tag.' : 'Missing lang attribute.');
  if (!dir) report('Direction', 'html', rawDir ? 'Invalid dir attribute.' : 'No explicit dir attribute.');
  if (dir && dir !== 'auto' && dir !== computed)
    report('Direction', 'html', `Declared ${dir} but computed ${computed}. Check CSS overrides.`);
  const expected = /^ar(-|$)/i.test(lang) ? 'rtl' : /^en(-|$)/i.test(lang) ? 'ltr' : '';
  if (expected && expected !== computed)
    report('Direction', 'html', `This language usually reads ${expected}. Check the computed ${computed} direction.`);
  if (document.body && getComputedStyle(document.body).direction !== computed)
    report('Direction', 'body', 'The body and document have different directions. Check which should apply.');
  if (root.scrollWidth > width + 1)
    report('Overflow', 'html', `Document exceeds the viewport by ${root.scrollWidth - width} px horizontally.`);

  // Count siblings during traversal instead of walking an unbounded sibling list for each path.
  const tags = new Set(('body main header footer section article aside div p span nav ol ul li dl dt dd ' +
    'h1 h2 h3 h4 h5 h6 a button form input select textarea label details summary table tr td th ' +
    'img picture figure strong em small b bdi').split(' '));
  const counters = new WeakMap<Element, Map<string, number>>();
  const paths = new WeakMap<Element, string>();
  function path(el: Element, parent: Element): string {
    const counts = counters.get(parent) ?? new Map<string, number>();
    counters.set(parent, counts);
    const tag = el instanceof HTMLFormElement ? 'form' : el.localName;
    const count = (counts.get(tag) || 0) + 1;
    const index = (counts.get('*') || 0) + 1;
    counts.set(tag, count);
    counts.set('*', index);
    const part = tags.has(tag) ? `${tag}:nth-of-type(${count})` : `*:nth-child(${index})`;
    const prefix = paths.get(parent)?.split(' > ').slice(-3).join(' > ');
    const target = prefix ? `${prefix} > ${part}` : part;
    paths.set(el, target);
    return target;
  }

  const controls = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"]';
  const token = /https?:\/\/|www\.|\+\d[\d ().-]{6,}\d|\b\d{1,2}:\d\d\b|(?:[$€£]|\b(?:USD|EUR|SAR|AED|GBP|CAD)\b)\s*\d|\d\s*(?:USD|EUR|SAR|AED|GBP|CAD)\b/i;
  function checkText(el: HTMLElement, target: string, rtl: boolean) {
    let inspected = 0;
    let hasText = false;
    for (let child = el.firstChild; child; child = child.nextSibling) {
      if (++inspected > 32) { result.truncated = true; break; }
      if (!(child instanceof Text)) continue;
      if (child.length > 512) result.truncated = true;
      const sample = child.substringData(0, 512);
      if (/\S/.test(sample)) hasText = true;
      if ((rtl || /[\u0590-\u08ff]/.test(sample)) && token.test(sample)) {
        report('Mixed text', target, 'Possible LTR token in RTL or mixed text. Check punctuation and directional isolation.');
        break;
      }
    }
    return hasText;
  }

  if (!document.body) return result;
  const clipped = new WeakSet<Element>();
  const inert = new WeakSet<Element>();
  const groups = new WeakMap<Element, { target: string; rect: DOMRect }[]>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (result.scanned >= 2000 || result.findings.length >= 40) { result.truncated = true; break; }
    result.scanned++;
    const el = node as Element;
    const parent = el.parentElement;
    if (!parent) continue;
    const target = path(el, parent);
    // Named form fields can shadow methods and properties of their containing form.
    if (!(el instanceof HTMLElement) || el instanceof HTMLFormElement) continue;
    if (inert.has(parent) || el.inert) inert.add(el);
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true })) continue;
    const style = getComputedStyle(el);
    if (clipped.has(parent) || style.overflowX !== 'visible') clipped.add(el);
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= height ||
        rect.right <= 0 || rect.left >= width) continue;

    if (!clipped.has(parent)) {
      const edges = [];
      if (rect.left < -1) edges.push(`left by ${Math.round(-rect.left)} px`);
      if (rect.right > width + 1) edges.push(`right by ${Math.round(rect.right - width)} px`);
      if (edges.length) report('Overflow', target, `Extends beyond the viewport on the ${edges.join(' and ')}.`);
    }

    // Skip form values, editable areas and their content-dependent scroll dimensions.
    let hasText = false;
    if (!el.matches('input, textarea, select, option') && !el.isContentEditable) {
      const dx = /^(hidden|clip)$/.test(style.overflowX) ? el.scrollWidth - el.clientWidth : 0;
      const dy = /^(hidden|clip)$/.test(style.overflowY) ? el.scrollHeight - el.clientHeight : 0;
      if (dx > 1 || dy > 1)
        report('Clipping', target, `Content exceeds a clipped edge by ${Math.max(dx, dy)} px ${dx >= dy ? 'horizontally' : 'vertically'}. Check for intentional truncation.`);
      hasText = checkText(el, target, style.direction === 'rtl');
    }
    const control = el.matches(controls);
    if (!inert.has(el) && !el.matches(':disabled, [aria-disabled="true"]')) {
      if (el.tabIndex > 0)
        report('Keyboard', target, 'Positive tabindex may change the reading sequence. Verify Tab order.');
      if (control && el.tabIndex < 0)
        report('Keyboard', target, 'Outside the normal Tab sequence. Check for intentional composite navigation.');
    }

    // Compare only nearby sibling controls or text boxes, excluding nested decoration.
    if (!control && (!hasText || style.display === 'inline')) continue;
    const peers = groups.get(parent) ?? [];
    for (const peer of peers) {
      const x = Math.min(rect.right, peer.rect.right) - Math.max(rect.left, peer.rect.left);
      const y = Math.min(rect.bottom, peer.rect.bottom) - Math.max(rect.top, peer.rect.top);
      if (x > 2 && y > 2)
        report('Overlap', target, `Intersects ${peer.target} by ${Math.round(x)} × ${Math.round(y)} px. Check if intentional.`);
    }
    if (peers.length === 32) { peers.shift(); result.truncated = true; }
    peers.push({ target, rect });
    groups.set(parent, peers);
  }
  return result;
}
