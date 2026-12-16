// Included inline by shell() so the report and playground also work over file://.
const all = <T extends HTMLElement = HTMLElement>(selector: string) =>
  Array.from(document.querySelectorAll<T>(selector));
const one = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;

function initialize() {
  const demo = document.body.dataset.page === 'demo';
  const choices = all('[data-id]');
  const locales = all('[data-locale]');
  const widths = all('[data-width]');
  const frame = one<HTMLIFrameElement>('iframe');
  const fallback = one('.layout').dataset.default ?? 'card-ar-390';
  let matrix = one('.layout').dataset.initial ?? 'before';

  function readState() {
    const [, id, locale, width, variant] = location.hash.match(/^#(.+)-(en|ar)-(\d+)(?:-(before|after))?$/) ?? [];
    if (!choices.some(el => el.dataset.id === id) || !locales.some(el => el.dataset.locale === locale) ||
      !widths.some(el => el.dataset.width === width)) {
      const parts = fallback.split('-');
      return [parts.slice(0, -2).join('-'), ...parts.slice(-2), 'after'];
    }
    return [id, locale, width, variant === 'before' ? 'before' : 'after'];
  }

  function draw() {
    const [id, locale, width, variant] = readState();
    const code = [id, locale, width].join('-');
    const selected = choices.find(el => el.dataset.id === id)!;
    const height = widths.find(el => el.dataset.width === width)!.dataset.height!;
    const name = selected.textContent!.trim();
    one('#component').textContent = name;
    for (const [attr, value] of Object.entries({ id, locale, width, variant, matrix, case: code })) {
      for (const el of all(`[data-${attr}]`)) el.setAttribute('aria-pressed', String(el.dataset[attr] === value));
    }
    for (const el of all('[data-stage]')) el.hidden = el.dataset.stage !== matrix;
    for (const el of all('[data-pair]')) el.hidden = el.dataset.pair !== code;
    const dimensions = `${width} × ${height} px`;
    one('#dimensions').textContent = dimensions;
    if (demo) {
      const src = `cases/${id}-${locale}-${variant}.html`;
      frame.title = `${name}, ${locale}, ${variant}, ${dimensions}`;
      frame.width = width;
      frame.height = height;
      if (frame.getAttribute('src') !== src) frame.src = src;
      one<HTMLAnchorElement>('#direct').href = src;
      one<HTMLAnchorElement>('#to-report').href = 'index.html#' + code;
      scaleFrame();
    } else {
      one<HTMLAnchorElement>('#to-demo').href = 'demo.html#' + code + '-after';
    }
  }

  function scaleFrame() {
    const area = one('.demo-stage');
    // Keep the actual iframe viewport. Fit the centered component, excluding its
    // empty outer gutters, so the desktop example remains readable on a phone.
    const [id] = readState();
    const content = Math.min(Number(frame.width), id === 'nav' ? 850 : 438);
    const scale = Math.min(1, area.clientWidth / content);
    frame.style.transform = `scale(${scale})`;
    area.style.height = Math.ceil((id === 'nav' ? 230 : 438) * scale + 68) + 'px';
    one('#dimensions').textContent = `${frame.width} × ${frame.height} px · ${Math.round(scale * 100)}%`;
  }

  const zoom = one<HTMLDialogElement>('#zoom');
  const picker = one<HTMLDialogElement>('#case-picker');
  const compact = matchMedia('(max-width: 980px)');
  if (picker) {
    const tools = one('#matrix-tools');
    const placeMatrix = () => {
      if (picker.open) picker.close();
      (compact.matches ? picker : one('.rail-content')).append(tools);
    };
    placeMatrix();
    compact.addEventListener('change', placeMatrix);
  }
  document.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest('button');
    if (!button) return;
    if (button.classList.contains('jump')) return picker.showModal();
    const data = button.dataset;
    if (data.matrix) {
      matrix = data.matrix;
      return draw();
    }
    if (data.open) {
      button.closest('dialog')?.close();
      return one<HTMLDialogElement>('#' + data.open).showModal();
    }
    if (data.zoom) {
      const image = one<HTMLImageElement>('#zoom img');
      image.src = data.zoom;
      image.alt = button.closest('.pane')!.querySelector('img')!.alt;
      one('#zoom h2').textContent = image.alt;
      one<HTMLAnchorElement>('#zoom a').href = data.full!;
      return zoom.showModal();
    }
    button.closest('dialog')?.close();
    if ('dismiss' in data) return;
    const [id, locale, width, variant] = readState();
    const code = data.case ?? [data.id ?? id, data.locale ?? locale, data.width ?? width].join('-');
    location.hash = code + (demo ? '-' + (data.variant ?? variant) : '');
  });
  window.addEventListener('hashchange', draw);
  if (demo) new ResizeObserver(scaleFrame).observe(one('.compare'));
  draw();
}

if (document.body.dataset.page === 'list') {
  const progress = () => {
    const done = all('input:checked').length;
    one('#progress').textContent = `${done} of ${all('input').length} reviewed`;
    one<HTMLProgressElement>('progress').value = done;
  };
  document.addEventListener('change', progress);
  progress();
} else if (document.querySelector('.layout')) {
  initialize();
}

one('.skip').onclick = event => {
  event.stopPropagation();
  one('#content').focus();
};
