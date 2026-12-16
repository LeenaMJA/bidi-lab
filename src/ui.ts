import type { Evidence } from './evidence.js';
import { readFile } from 'node:fs/promises';
import { fixtures, locales, viewports, direction } from './fixtures.js';

const glyphs = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="m12 7 0 .2M12 11v5"/>',
  report: '<path d="M4 20h16M6 16v-5m6 5V4m6 12V8"/>',
  demo: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M10 9v12"/>',
  list: '<path d="m3 6 2 2 4-5M3 15l2 2 4-5M13 6h8m-8 9h8"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4q0 1 1 1h14q1 0 1-1v-4"/>',
  browser: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="M12 8h9M8.5 14 4 6m11.5 8-4.5 8"/>',
  tick: '<path d="m5 12 4 4 10-10"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  outside: '<path d="M14 4h6v6m-10 4L20 4m-10 1H5q-1 0-1 1v13q0 1 1 1h13q1 0 1-1v-5"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  desktop: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
  mobile: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18.5h2"/>',
  nav: '<path d="M3 6h18M3 12h18M3 18h12"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h4"/>',
  card: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M3 12h18m-14 4h5"/>',
  mixed: '<path d="M3 6V4h13v2M9.5 4v16M7 20h5m1-9h8m-4 0v9m-2 0h4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 14-4-4-10 11"/>',
  settings: '<path d="M3 6h8m4 0h6M3 18h12m4 0h2M3 12h3m4 0h11"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
};
export function icon(name: string, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${glyphs[name as keyof typeof glyphs] ?? glyphs.demo}</svg>`;
}
export const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const title = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);
export const widthIcon = (width: number) => icon(width < 600 ? 'mobile' : 'desktop', 16);
export const badge = (ok: boolean, text: string) =>
  `<span class="badge ${ok ? 'good' : 'bad'}">${icon(ok ? 'tick' : 'close', 14)}${text}</span>`;

const links = [
  ['index.html', 'report', 'Report'],
  ['demo.html', 'demo', 'Playground'],
  ['checklist.html', 'list', 'Manual review'],
];
export async function shell(page: string, heading: string, content: string, sidebar = '') {
  const script = await readFile(new URL('client.js', import.meta.url), 'utf8');
  return `<!doctype html><html lang="en" dir="ltr"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${heading} · Bidi Lab</title>
    <link rel="stylesheet" href="assets/fonts.css"><link rel="stylesheet" href="assets/display.css">
    <link rel="stylesheet" href="assets/ui.css"><link rel="icon" href="assets/logo.svg">
  </head><body data-page="${page}">
    <button class="skip" type="button">Skip to content</button>
    <aside class="rail">
      <a class="brand" href="index.html"><img src="assets/logo.svg" width="40" height="40" alt="">Bidi Lab</a>
      <nav aria-label="Sections">${links.map(([href, id, label]) =>
        `<a href="${href}" ${page === id ? 'aria-current="page"' : ''}>${icon(id, 20)}${label}</a>`).join('')}</nav>
      <div class="rail-content">${sidebar}</div>
      <div class="landscape"></div>
    </aside>
    <main id="content" tabindex="-1"><div class="wrap">${content}</div></main>
    <script type="module">${script}</script>
  </body></html>`;
}

export function controls(report = false) {
  return `<div class="controls">
    <h2><span id="component"></span></h2>
    ${report ? '<button class="jump" aria-haspopup="dialog">' + icon('grid', 16) + ' Test matrix</button>' : ''}
    <div class="options">
      <div class="switch locales" role="group" aria-label="Locale">${locales.map(locale =>
        `<button data-locale="${locale}" title="${locale === 'ar' ? 'Arabic' : 'English'} · ${direction(locale).toUpperCase()}">
        ${locale === 'ar' ? '<bdi lang="ar" dir="rtl">العربية</bdi>' : 'English'} <small>${direction(locale).toUpperCase()}</small></button>`
      ).join('')}</div>
      <div class="switch sizes" role="group" aria-label="Viewport">${viewports.map(({ width, height }) =>
        `<button data-width="${width}" data-height="${height}" title="${width} × ${height} px">${widthIcon(width)}${width}</button>`
      ).join('')}</div>
    </div>
  </div>`;
}

export function variantSwitch(attr: 'variant' | 'matrix') {
  return `<div class="switch" role="group" aria-label="${attr === 'matrix' ? 'Matrix results' : 'Fixture version'}">
    <button data-${attr}="before">Before</button><button data-${attr}="after">After</button>
  </div>`;
}

export function fixtureButton(id: string, name: string) {
  return `<button data-id="${id}">${icon(id, 17)}<span>${escape(name)}</span></button>`;
}

export function playground() {
  const picker = `<section class="picker">
    <h2 class="kicker">Components</h2>
    <div class="fixture-list">${fixtures.map(f => fixtureButton(f.id, f.name)).join('')}</div>
    <div class="version"><h2>Version</h2>${variantSwitch('variant')}</div>
  </section>`;
  return shell('demo', 'Playground', `
    <div class="intro"><div><h1>Playground</h1>
      <p>Try each component in English and Arabic.</p></div>
      <a class="button solid" id="direct" href="#" target="_blank" rel="noopener">Open fixture ${icon('outside', 16)}</a>
    </div>
    <div class="layout">
      <section class="compare">
        ${controls()}
        <div class="stage demo-stage"><iframe title="Interactive fixture" src="about:blank"></iframe></div>
        <div class="demo-foot"><span id="dimensions"></span><a id="to-report" href="index.html">Compare in report ${icon('arrow', 16)}</a></div>
      </section>
    </div>`, picker);
}

const manual = [
  ['Arabic language and reading order', 'Ask a fluent reader to open all four Arabic After examples. Compare meaning with English, then check joined letters, diacritics, line endings and reading order at both widths.'],
  ['Clipboard and caret', 'In Mixed text, select only each token and paste it into plain text. Compare +1 (202) 555-0142, SAR 1,700.00, 3:30 PM and the full URL including ?ref=7. Move the caret across the boundaries in both directions.'],
  ['Icon meaning and visual alignment', 'Compare both languages. The forward arrow should follow the reading direction. Check the clock hands, favorite heart, star and villa stay recognizable. Look for awkward baselines, spacing or wrapping with your usual fonts.'],
  ['Screen reader and keyboard', 'Open the fixture in a new tab. With VoiceOver or NVDA and both language voices enabled, traverse forward and backward. Check language changes, focus visibility, labels, pressed and expanded states, invalid email feedback and confirmation after Enter or Space. On macOS WebKit also try Option+Tab and Shift+Option+Tab.'],
  ['Zoom and alternate states', 'In your own browser, set 200% zoom, increase default text and use realistic long translations. Check the expanded card, error bubble, corrected submission and selected states. Verify controls remain readable and reachable.'],
  ['Real devices and Safari', 'Try iOS Safari and Android Chrome in portrait and landscape. Test taps, selection handles and the on-screen keyboard. Check the active input and confirm button remain reachable. Repeat with your preferred fallback fonts.'],
];
function checked(evidence: Evidence) {
  const chrome = evidence.runs.some(run => run.engine === 'Chrome');
  const engines = evidence.runs.map(r => escape(r.engine === 'webkit' ? 'WebKit' : title(r.engine))).join(' · ');
  const webkit = evidence.runs.find(r => r.engine === 'webkit')?.notes.find(n => n.includes('Option+Tab'));
  return `<section class="evidence">
    <details>
      <summary><span class="evidence-icon">${icon('tick')}</span>
        <span><strong>Browser checks complete</strong><span class="engines">${engines}</span></span>
        <span class="more">Results by browser ${icon('next', 17)}</span>
      </summary>
      <div class="evidence-content">
        <p>Fixed examples in English and Arabic · ${escape(evidence.completed.slice(0,16).replace('T',' '))} UTC</p>
        <div class="captures"><a href="review/focus.png">Focus ring</a><a href="review/tokens-ar.png">Arabic tokens</a>
          <a href="review/tokens-en.png">English tokens</a><a href="review/large-text.png">Long title</a>
          ${chrome ? '<a href="review/zoom-card.png">Card at 200%</a><a href="review/zoom-mixed.png">Text at 200%</a>' : ''}
        </div>
        ${evidence.runs.map(r => `<h3>${escape(r.engine === 'webkit' ? 'WebKit' : title(r.engine))} ${escape(r.version)}</h3>
          <ul>${r.notes.map(note => `<li>${escape(note)}</li>`).join('')}</ul>`).join('')}
        <a href="review/evidence.json">Open JSON ${icon('outside',14)}</a>
      </div>
    </details>
    ${webkit ? '<p class="platform-note"><b>WebKit</b> skipped buttons with plain Tab. Option+Tab and Shift+Option+Tab reached every control.</p>' : ''}
  </section>`;
}
export function checklist(evidence?: Evidence) {
  const progress = `<section class="review-progress">
    <h2 class="kicker">Your progress</h2>
    <div id="progress" role="status"></div>
    <progress aria-label="Manual review progress" max="${manual.length}" value="0"></progress>
    <p>Check off each item after testing it yourself. Progress resets on reload.</p>
  </section>`;
  return shell('list', 'Manual review', `
    <div class="intro"><div><h1>Manual <em>review</em></h1>
      <p>Verify the details that need a person or a physical device.</p></div>
      <a class="button solid" href="demo.html" target="_blank" rel="noopener">Open playground ${icon('outside', 16)}</a>
    </div>
    ${evidence ? checked(evidence) : '<section class="evidence"><p>Run <code>npm run review</code> to regenerate the browser checks for these fixtures.</p></section>'}
    <section class="review">
      <h2>Review checklist</h2>
      <div class="tasks">${manual.map(([name, detail]) => `<label><input type="checkbox" autocomplete="off"><span><strong>${name}</strong>${detail}</span></label>`).join('')}</div>
    </section>`, progress);
}
