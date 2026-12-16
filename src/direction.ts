export type DirectionAction = 'auto' | 'rtl' | 'ltr' | 'undo';
export type Scope = 'page' | 'selection';
export type Change = {
  status: 'applied' | 'undone' | 'empty' | 'unchanged' | 'no-selection' | 'blocked';
  count: number;
  limited?: boolean;
};

// Chrome serializes this function without its module. Keep helpers and the URL
// recheck inside the function. No content script, polling or page-world bridge.
export function changeDirection(action: DirectionAction, scope: Scope, expectedURL: string): Change {
  const { hostname, protocol, pathname, username, password } = new URL(location.href);
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  if (location.href !== expectedURL || username || password || !/^https?:$/.test(protocol) ||
      !host.includes('.') || host.includes(':') || /^[\d.]+$/.test(host) ||
      /\.(localhost|local|localdomain|home|arpa|lan|internal|intranet|corp|onion|private)$/.test(host) ||
      host === 'chromewebstore.google.com' ||
      (host === 'chrome.google.com' && /^\/webstore(\/|$)/i.test(pathname)) ||
      !['auto', 'rtl', 'ltr', 'undo'].includes(action) || !['page', 'selection'].includes(scope) ||
      !(document.documentElement instanceof HTMLHtmlElement) || !(document.body instanceof HTMLBodyElement)) {
    return { status: 'blocked', count: 0 };
  }

  const properties = ['direction', 'text-align', 'unicode-bidi'];
  function snapshot(el: HTMLElement) {
    return {
      dir: el.getAttribute('dir'),
      hadStyle: el.hasAttribute('style'),
      css: properties.map(key => ({
        value: el.style.getPropertyValue(key), priority: el.style.getPropertyPriority(key),
      })),
    };
  }
  type Snapshot = ReturnType<typeof snapshot>;
  type Patch = { before: Snapshot; after: Snapshot };
  // This global belongs to the extension's isolated world in this document.
  // It survives closing the toolbar popup. Do not store originals on the page.
  const world = globalThis as typeof globalThis & { __bidiLabChanges?: Map<HTMLElement, Patch> };
  const patches = world.__bidiLabChanges ??= new Map<HTMLElement, Patch>();
  function restore(el: HTMLElement, patch: Patch) {
    const { before, after } = patch;
    const current = snapshot(el);
    // Leave properties alone if the site changed them after the user's click.
    if (current.dir === after.dir && before.dir !== after.dir) {
      if (before.dir === null) el.removeAttribute('dir');
      else el.setAttribute('dir', before.dir);
    }
    properties.forEach((key, i) => {
      const now = current.css[i], set = after.css[i], old = before.css[i];
      if (now.value !== set.value || now.priority !== set.priority) return;
      if (old.value === set.value && old.priority === set.priority) return;
      el.style.setProperty(key, old.value, old.priority);
    });
    if (!before.hadStyle && el.getAttribute('style') === '') el.removeAttribute('style');
    patches.delete(el);
  }
  let restored = 0;
  for (const [el, patch] of patches) {
    if (el.ownerDocument !== document || !el.isConnected) patches.delete(el);
    else if (action === 'undo' || scope === 'page') {
      restore(el, patch);
      restored++;
    }
  }
  if (action === 'undo') return { status: restored ? 'undone' : 'empty', count: restored };

  const targets = new Set<HTMLElement>();
  const skip = 'head,script,style,noscript,template,[hidden],[inert],iframe,svg,math,canvas,object,' +
    'pre,code,kbd,samp,bdi,bdo,select,button,[role="button"],[contenteditable="false"]';
  const textField = 'textarea,input:not([type]),input[type="text" i],input[type="search" i]';
  const body = document.body;
  const html = document.documentElement;
  const whole = scope === 'page';
  const active = document.activeElement;
  const selection = window.getSelection();
  const range = !whole && selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  const language = html.lang.trim().toLowerCase().split('-')[0];
  const base = action !== 'auto' ? action : language === 'ar' ? 'rtl' : language === 'en' ? 'ltr' : '';
  let limited = false;

  function paragraph(node: Node) {
    const first = node.parentElement;
    if (!first || first.closest(skip + ',input,textarea') || first.isContentEditable) return;
    for (let el: HTMLElement | null = first; el && el !== body; el = el.parentElement) {
      if (!(el instanceof HTMLElement) || el instanceof HTMLFormElement) return;
      const display = getComputedStyle(el).display;
      if (display === 'none') return;
      if (display === 'inline' || display === 'contents') continue;
      // Do not reverse a whole grid or toolbar just to align one label.
      if (!/flex|grid/.test(display)) targets.add(el);
      return;
    }
    // A bare body is never a safe fallback for a selection.
    if (whole && first === body) targets.add(body);
  }

  if (!whole && active instanceof HTMLElement && !(active instanceof HTMLFormElement) &&
      active.matches('input,textarea')) {
    if (active.matches(textField) && !active.closest(skip)) targets.add(active);
  } else if (!whole && active instanceof HTMLElement && !(active instanceof HTMLFormElement) &&
             active.isContentEditable && active !== body && active !== html && !active.closest(skip)) {
    // Styling children would change the HTML the editor can save or submit.
    targets.add(active);
  } else if (whole || range) {
    if (whole && base && (action !== 'auto' || html.dir !== base ||
        getComputedStyle(html).direction !== base || getComputedStyle(body).direction !== base)) {
      targets.add(html);
      targets.add(body);
    }
    const root = range?.commonAncestorContainer ?? body;
    let visited = 1;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        // Count skipped branches and fields as well. Yield once to end the walk.
        if (++visited > 12000 || targets.size >= 1500) {
          limited = true;
          return NodeFilter.FILTER_ACCEPT;
        }
        if (range && !range.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
        if (node instanceof Element && !(node instanceof HTMLFormElement)) {
          if (node.matches(skip)) return NodeFilter.FILTER_REJECT;
          // Leave text controls and rich editor internals entirely to Chrome.
          if (node instanceof HTMLElement && (node.matches('input,textarea') || node.isContentEditable)) {
            if (whole && (node.matches(textField) || node.isContentEditable)) targets.add(node);
            return NodeFilter.FILTER_REJECT;
          }
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node: Node | null = root; node; node = walker.nextNode()) {
      if (limited) break;
      if (node instanceof Text && !node.parentElement?.isContentEditable &&
          !(node.parentElement instanceof HTMLTextAreaElement)) {
        if ((range?.startContainer === node && range.startOffset === node.length) ||
            (range?.endContainer === node && !range.endOffset)) continue;
        if (/\S/.test(node.substringData(0, 512))) paragraph(node);
      }
    }
  }

  if (!targets.size) {
    if (restored) return { status: 'undone', count: restored };
    return { status: whole ? 'unchanged' : 'no-selection', count: 0, limited };
  }

  // Batch the CSS writes before checking for conflicting author rules.
  for (const el of targets) {
    const prior = patches.get(el);
    if (prior) restore(el, prior);
    const before = snapshot(el);
    const direction = (el === html || el === body) && base ? base : action;
    el.setAttribute('dir', direction);
    if (direction === 'auto') el.style.removeProperty('direction');
    else el.style.setProperty('direction', direction, 'important');
    el.style.setProperty('text-align', 'start', 'important');
    const multi = el instanceof HTMLTextAreaElement || el.isContentEditable;
    el.style.setProperty('unicode-bidi', direction === 'auto' && multi ? 'plaintext' : 'isolate', 'important');
    patches.set(el, { before, after: snapshot(el) });
  }
  if (action === 'auto') {
    // Let Chrome's first-strong algorithm handle digits, leading punctuation,
    // form values and later typing. Override CSS only when it defeats dir=auto.
    const conflicts = new Map<HTMLElement, string>();
    for (const el of targets) {
      if (el.dir !== 'auto') continue;
      const natural = el.matches(':dir(rtl)') ? 'rtl' : 'ltr';
      if (getComputedStyle(el).direction !== natural) conflicts.set(el, natural);
    }
    for (const [el, natural] of conflicts) {
      el.style.setProperty('direction', natural, 'important');
      patches.get(el)!.after = snapshot(el);
    }
  }
  return { status: 'applied', count: targets.size, limited };
}
