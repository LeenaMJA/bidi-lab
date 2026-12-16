import { failed, type Result, type Run } from './contract.js';
import { fixtures, locales, variants, viewports } from './fixtures.js';
import { badge, controls, escape, fixtureButton, icon, shell, title, variantSwitch } from './ui.js';

const code = (r: Result) => `${r.fixture}-${r.locale}-${r.viewport.width}`;
const size = (r: Result) => `${r.viewport.width} × ${r.viewport.height}`;
const label = (r: Result) => `${fixtures.find(f => f.id === r.fixture)!.name}, ${r.locale.toUpperCase()}, ${size(r)}, ${r.variant}`;
const status = (r: Result) => failed(r) ? 'Failed' : 'Passed';

function matrix(results: Result[]) {
  return `<section class="matrix" id="matrix">
    <div class="side-head"><h2>Test matrix</h2>${variantSwitch('matrix')}</div>
    <div class="grid">
      <div class="matrix-line labels"><span></span>${locales.map(l => `<span class="lang" style="grid-column:span ${viewports.length}">${l === 'ar' ? 'Arabic' : 'English'}</span>`).join('')}</div>
      <div class="matrix-line measures"><span></span>${locales.flatMap(() => viewports.map(v => `<span title="${v.width} × ${v.height}">${v.width}</span>`)).join('')}</div>
      ${fixtures.map(f => `<div class="matrix-line row">${fixtureButton(f.id, f.name)}
        ${results.filter(r => r.fixture === f.id).map(r => `
          <button class="cell ${failed(r) ? 'bad' : 'good'}" data-case="${code(r)}" data-stage="${r.variant}"
            title="${label(r)} · ${status(r)}" aria-label="${label(r)}, ${status(r)}"><span>${icon(failed(r) ? 'close' : 'tick', 13)}</span></button>`).join('')}
      </div>`).join('')}
    </div>
    <div class="legend"><span><i class="pass-dot"></i>Passed</span><span><i class="fail-dot"></i>Failed</span></div>
  </section>`;
}

function visualPanel(results: Result[]) {
  const visual = results.filter(r => r.visual);
  if (!visual.length) return '';
  const passed = visual.filter(r => r.visual?.status === 'passed').length;
  const updated = visual.filter(r => r.visual?.status === 'updated').length;
  return `<button class="visual" data-open="baselines">${icon('image',18)}
    <span>Visual baselines</span>
    ${updated ? 'Saved' : badge(passed === visual.length, `${passed}/${visual.length}`)}
    ${icon('next',16)}</button>`;
}

function reasons(r: Result) {
  return r.findings.map(f => `<div class="finding">
    <strong class="red">${icon('close', 15)}${title(f.check)}</strong>
    <p><bdi>${escape(title(f.target))}</bdi> ${escape(f.reason[0].toLowerCase() + f.reason.slice(1))}</p>
  </div>`).join('') + (r.visual?.status === 'failed' ? `
    <div class="finding"><strong class="red">${icon('close', 15)}Visual change</strong>
    <p>${escape(r.visual.reason)} ${diffLinks(r)}</p></div>` : '');
}

function diffLinks(r: Result) {
  return r.visual?.diff ? `<a href="${r.visual.reference}" target="_blank">Reference</a> · <a href="${r.visual.diff}" target="_blank">Diff</a>` : '';
}

function pane(r: Result, wasBroken: boolean) {
  const fix = fixtures.find(f => f.id === r.fixture)!.fix;
  const resolved = r.variant === 'after' && wasBroken;
  const summary = resolved ? 'What changed' : 'No issues detected';
  const detail = resolved ? fix : 'All applicable checks passed at this width.';
  const highlights = r.highlights.map(b => `<i class="highlight" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.width * 100}%;height:${b.height * 100}%"></i>`).join('');
  return `<section class="pane ${failed(r) ? 'has-issue' : 'is-clean'}">
    <div class="pane-head"><h3>${title(r.variant)}</h3>${badge(!failed(r), status(r))}
      <button class="icon-button" data-zoom="${r.preview}" data-full="${r.screenshot}" aria-label="Expand ${r.variant} screenshot" title="Expand screenshot">${icon('expand', 17)}</button>
    </div>
    <button class="stage" data-zoom="${r.preview}" data-full="${r.screenshot}" aria-label="Enlarge ${label(r)}">
      <span class="shot"><img alt="${label(r)}" src="${r.preview}">${highlights}</span>
    </button>
    <div class="notes">
      ${reasons(r) || `<div class="finding"><strong class="green">${icon('tick', 15)}${summary}</strong><p>${escape(detail)}</p></div>`}
      ${r.unexpected.length ? `<p class="alert">Expectation mismatch · ${escape(r.unexpected.join(', '))}</p>` : ''}
    </div>
  </section>`;
}

function dialogs(results: Result[]) {
  const table = (visual: boolean) => {
    const rows = results.filter(r => !visual || r.visual);
    const heading = visual ? 'Visual baselines' : 'All cases';
    const id = visual ? 'baselines' : 'all-results';
    return `<dialog id="${id}" aria-label="${heading}">
      <div class="side-head"><h2>${heading}</h2><button class="icon-button" data-dismiss aria-label="Close">${icon('close')}</button></div>
      <div class="table-wrap"><table><thead><tr><th>Fixture</th><th>Viewport</th><th>Version</th><th>Result</th><th>Details</th><th>Image</th></tr></thead>
      <tbody>${rows.map(r => `
        <tr><td><button data-case="${code(r)}">${fixtures.find(f => f.id === r.fixture)!.name}</button><span class="locale-code">${r.locale.toUpperCase()}</span></td>
        <td>${size(r)}</td><td>${title(r.variant)}</td>
        <td>${visual && r.visual?.status === 'updated' ? 'Updated' : badge(visual ? r.visual?.status === 'passed' : !failed(r), visual ? title(r.visual!.status) : status(r))}</td>
        <td>${visual ? escape(r.visual!.reason) + ' ' + diffLinks(r) : reasons(r) || 'No issues detected'}
          ${r.unexpected.length ? '<p class="alert">' + escape(r.unexpected.join(', ')) + '</p>' : ''}</td>
        <td><a href="${visual ? r.visual?.reference ?? r.preview : r.screenshot}" target="_blank">PNG ${icon('outside', 13)}</a></td></tr>
      `).join('')}</tbody></table></div>
    </dialog>`;
  };
  return `${table(false)}${table(true)}<dialog id="zoom" aria-label="Screenshot">
    <div class="side-head"><h2>Screenshot</h2><button class="icon-button" data-dismiss aria-label="Close">${icon('close')}</button></div>
    <div class="stage"><img alt=""></div><a target="_blank" rel="noopener">Full viewport PNG ${icon('outside', 14)}</a>
  </dialog>`;
}

export function report({ results, browser, system, timestamp }: Run) {
  const unexpected = results.filter(r => r.unexpected.length);
  const selected = unexpected[0] ?? results.find(r => code(r) === 'card-ar-390') ?? results[0];
  const counts = variants.map(stage => results.filter(r => r.variant === stage && failed(r)).length);
  const [beforeCount, afterCount] = counts;
  return shell('report', 'Layout report', `
    <div class="intro">
      <div>
        <h1>Layout <em>report</em></h1>
        <p class="run-stats">${results.length} cases <i></i> ${beforeCount} failed before ${icon('arrow', 16)}
          <b class="${afterCount ? 'red' : 'green'}">${afterCount} failed after</b></p>
      </div>
      <div class="actions">
        <button class="button" data-open="all-results">${icon('layers',17)} All cases</button>
        <a class="button solid" download="bidi-lab.json" href="results.json">${icon('download', 16)}Export JSON</a>
      </div>
    </div>
    ${unexpected.length ? `<p class="alert">${unexpected.length} unexpected results · Review the highlighted cases</p>` : ''}
    <div class="layout" data-default="${code(selected)}" data-initial="${unexpected[0]?.variant ?? 'before'}">
      <section class="compare">
        ${controls(true)}
        <div aria-live="polite">${results.filter(r => r.variant === 'before').map(before => {
          const after = results.find(r => code(r) === code(before) && r.variant === 'after')!;
          return `<div class="pair" data-pair="${code(before)}" hidden>
            ${pane(before, false)}${pane(after, failed(before))}
          </div>`;
        }).join('')}</div>
        <div class="demo-foot"><span id="dimensions"></span><a id="to-demo" href="demo.html">Open in playground ${icon('outside', 15)}</a></div>
      </section>
    </div>
    <footer class="run-info">${icon('browser',16)} Chromium ${browser} · ${system} · DPR 1
      <time datetime="${timestamp}">${timestamp.slice(0, 16).replace('T', ' ')} UTC</time></footer>
    <dialog id="case-picker" aria-label="Test matrix"><button class="icon-button" data-dismiss aria-label="Close">${icon('close')}</button></dialog>
    ${dialogs(results)}`, `<div id="matrix-tools">${matrix(results)}${visualPanel(results)}</div>`);
}
