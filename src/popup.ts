import { inspectDocument, isPublicSite, type Scan } from './scan.js';
import { changeDirection, type Change, type DirectionAction, type Scope } from './direction.js';

declare const chrome: {
  tabs: {
    query(options: { active: true; currentWindow: true }): Promise<{ id?: number; url?: string }[]>;
  };
  scripting: {
    executeScript<Args extends unknown[], Result>(options: {
      target: { tabId: number };
      world: 'ISOLATED';
      func: (...args: Args) => Result;
      args?: Args;
    }): Promise<{ result?: Result }[]>;
  };
};

const byId = (id: string) => document.getElementById(id)!;
const list = byId('findings');
const status = byId('status');
const inspectLabel = byId('inspect').querySelector('span')!;
const scope = () => document.querySelector<HTMLInputElement>('input[name=scope]:checked')!.value as Scope;
const scopeHint = () => scope() === 'page'
  ? 'Changes last until you undo or reload this page.'
  : 'First select text or click inside a field on the page.';
document.querySelector('.tabs')!.addEventListener('change', () => {
  status.textContent = '';
  byId('hint').textContent = scopeHint();
});

function controls() {
  list.replaceChildren();
  byId('results').hidden = true;
  byId('intro').hidden = false;
  inspectLabel.textContent = 'Inspect this tab';
}
byId('back').addEventListener('click', () => {
  controls();
  byId('auto').focus();
});

function show(scan: Scan) {
  const count = scan.findings.length;
  byId('language').textContent = scan.lang || 'No tag';
  byId('direction').textContent = scan.dir && scan.dir !== scan.computed
    ? `${scan.dir} → ${scan.computed}` : `${scan.computed.toUpperCase()} layout`;
  byId('size').textContent = `${scan.width} × ${scan.height} px`;
  byId('summary').textContent = count
    ? `${count} ${count === 1 ? 'item' : 'items'} to review`
    : 'No visible issues flagged';
  byId('scope').textContent = `${scan.scanned} elements visited. ` + (scan.truncated
    ? 'Scan limit reached. Some content was skipped.'
    : 'These are clues from one viewport. Verify them by hand.');
  for (const finding of scan.findings) {
    const item = document.createElement('li');
    for (const [tag, text] of [['strong', finding.kind], ['p', finding.reason], ['code', finding.target]]) {
      const node = document.createElement(tag);
      node.textContent = text;
      item.append(node);
    }
    list.append(item);
  }
  byId('results').hidden = false;
  byId('intro').hidden = true;
  inspectLabel.textContent = 'Inspect again';
  byId('summary').focus();
}

function feedback(result: Change, action: DirectionAction) {
  const mode = action === 'auto' ? 'Auto-fix' : action === 'ltr' ? 'Left to right' : 'Right to left';
  const messages = {
    applied: `${mode} applied to ${result.count} ${result.count === 1 ? 'element' : 'elements'}.`,
    undone: 'Direction changes cleared on this page.',
    empty: 'No changes to undo on this page.',
    unchanged: 'No supported text blocks found on this page.',
    'no-selection': 'Select a paragraph or focus a text field, then reopen Bidi Lab and choose Selection or field.',
    blocked: 'Page changed or unavailable. Reopen Bidi Lab on a public web page.',
  };
  status.classList.toggle('done', result.status === 'applied' || result.status === 'undone');
  status.textContent = messages[result.status] + (result.limited ? ' Large page. Some text was skipped.' : '');
}

// Opening the popup or changing scope alone never touches the tab.
async function invoke(action: DirectionAction | 'inspect') {
  const selected = scope();
  const buttons = document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input');
  const trigger = byId(action);
  for (const el of buttons) el.disabled = true;
  status.classList.remove('done');
  status.textContent = '';
  controls();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !tab.url || !isPublicSite(tab.url)) {
      status.textContent = 'Choose a public HTTP or HTTPS page. Avoid private or signed-in pages.';
      return;
    }
    const target = { tabId: tab.id };
    if (action === 'inspect') {
      const [frame] = await chrome.scripting.executeScript({
        target, world: 'ISOLATED', func: inspectDocument,
      });
      if (!frame?.result) throw new Error('No result');
      show(frame.result);
    } else {
      const [frame] = await chrome.scripting.executeScript({
        target, world: 'ISOLATED', func: changeDirection, args: [action, selected, tab.url],
      });
      if (!frame?.result) throw new Error('No result');
      feedback(frame.result, action);
    }
  } catch {
    // Browser error strings can include URLs. Never display or log them.
    status.textContent = 'This page is unavailable or restricted. Open a public website and try again.';
  } finally {
    for (const el of buttons) el.disabled = false;
    if (byId('results').hidden) trigger.focus({ preventScroll: true });
  }
}
for (const action of ['ltr', 'rtl', 'auto', 'undo', 'inspect'] as const)
  byId(action).addEventListener('click', () => void invoke(action));
