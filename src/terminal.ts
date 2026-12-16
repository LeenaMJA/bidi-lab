import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { chromium, type BrowserContext, type CDPSession, type Page } from 'playwright';
import { changeDirection, type Change, type DirectionAction, type Scope } from './direction.js';
import { inspectDocument, isPublicSite, type Scan } from './scan.js';

const help = [
  'Open a public website in the new Chrome window, then enter a command here.',
  '  auto      Fix Arabic and English text direction',
  '  rtl       Right to left        ltr      Left to right',
  '  undo      Restore this page    inspect  Check this page',
  '  quit      Close this session   help     Show commands',
  'For one paragraph or field, select it in Chrome and type “rtl selection”,',
  '“ltr selection” or “auto selection”.',
].join('\n');
const openPage = 'Open a public HTTP or HTTPS page in the Bidi Lab window first.';

// Reuse an isolated JS world for undo until a real document load. All browser
// communication is through the local Playwright pipe, with no open debug port.
type Tab = { cdp: CDPSession; loader: string; id: number };
const sessions = new WeakMap<Page, Tab>();
async function world(page: Page) {
  let tab = sessions.get(page);
  const cdp = tab?.cdp ?? await page.context().newCDPSession(page);
  const { frameTree: { frame } } = await cdp.send('Page.getFrameTree');
  if (!tab || frame.loaderId !== tab.loader) {
    const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
      frameId: frame.id, worldName: 'Bidi Lab Terminal',
    });
    tab = { cdp, loader: frame.loaderId, id: executionContextId };
    sessions.set(page, tab);
  }
  return tab;
}

async function evaluate<T>(tab: Tab, expression: string): Promise<T> {
  const response = await tab.cdp.send('Runtime.evaluate', {
    contextId: tab.id, expression, returnByValue: true,
  });
  if (response.exceptionDetails) throw new Error('Page unavailable');
  return response.result.value;
}

function describe(change: Change, action: DirectionAction) {
  const message = {
    applied: action === 'auto' ? 'Auto-fix applied.' : action === 'rtl' ? 'Right to left applied.' : 'Left to right applied.',
    undone: 'Restored the page.',
    empty: 'No changes to undo.',
    unchanged: 'No supported text blocks found.',
    'no-selection': 'Select text or focus a writing field in Chrome, then try again.',
    blocked: openPage,
  }[change.status];
  return message + (change.limited ? ' Some text was skipped on this large page.' : '');
}

// Playwright can make every document report "visible". Use Chrome's active
// tab metadata when there are multiple tabs. A page target has a different ID
// from its tab, so only accept a unique URL in this temporary browser context.
async function activePage(pages: Page[]): Promise<Page | undefined> {
  if (pages.length < 2) return pages[0];
  const candidate = pages.find(page => isPublicSite(page.url()));
  if (!candidate) return;
  const cdp = await candidate.context().newCDPSession(candidate);
  try {
    const { targetInfo } = await cdp.send('Target.getTargetInfo');
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tabs = targetInfos.filter(info => info.browserContextId === targetInfo.browserContextId);
    const active = tabs.filter(info => String(info.embedderData?.tabActive) === 'true');
    if (active.length !== 1 || tabs.filter(t => t.url === active[0].url).length !== 1) return;
    const matches = pages.filter(page => page.url() === active[0].url);
    return matches.length === 1 ? matches[0] : undefined;
  } finally {
    await cdp.detach();
  }
}

export async function runCommand(context: BrowserContext, input: string): Promise<string> {
  const command = input.trim().toLowerCase();
  if (command === 'help' || command === '?') return help;
  if (!/^(?:(?:auto|rtl|ltr)(?: selection)?|undo|inspect)$/.test(command))
    return 'Use auto, rtl, ltr, undo, inspect, help or quit.';
  try {
    const pages = context.pages();
    const page = await activePage(pages);
    if (!page) return pages.length < 2 ? openPage :
      'Cannot identify a single active tab. Keep one Bidi Lab tab open and try again.';
    const url = page.url();
    if (!isPublicSite(url)) return openPage;
    const tab = await world(page);
    if (await activePage(context.pages()) !== page) return 'The active tab changed. Try again.';
    const active = 'document.visibilityState === "visible" && location.href === ' + JSON.stringify(url);
    if (command === 'inspect') {
      const scan = await evaluate<Scan | false>(tab, active + ' && (' + inspectDocument.toString() + ')()');
      if (!scan) return openPage;
      const kinds = [...new Set(scan.findings.map(item => item.kind))];
      return [scan.computed.toUpperCase() + ' layout', scan.width + ' × ' + scan.height,
        kinds.join(', ') || 'No visible issues flagged', ...(scan.truncated ? ['Scan limited'] : [])].join(' · ');
    }
    const [action, scope = 'page'] = command.split(' ') as [DirectionAction, Scope?];
    const args = JSON.stringify([action, scope, url]);
    const change = await evaluate<Change | false>(tab, active + ' && (' + changeDirection.toString() + ')(...' + args + ')');
    return change ? describe(change, action) : openPage;
  } catch {
    return 'The page changed or is unavailable. Wait for it to finish loading and try again.';
  }
}

async function main() {
  console.log('\nBidi Lab  ·  Terminal\nOpening a separate Chrome window…');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chrome', headless: false, viewport: null, args: ['--disable-extensions'],
  });
  const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: '\nbidi › ' });
  context.once('close', () => terminal.close());
  terminal.on('SIGINT', () => terminal.close());
  console.log(help);
  terminal.prompt();
  try {
    for await (const input of terminal) {
      if (/^(quit|exit|q)$/i.test(input.trim())) break;
      if (input.trim()) console.log(await runCommand(context, input));
      terminal.prompt();
    }
  } finally {
    terminal.close();
    await context.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error('Unable to run Bidi Lab. Check that Google Chrome is available and try again.');
    process.exitCode = 1;
  });
}
