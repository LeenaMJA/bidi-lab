export const locales = ['en', 'ar'] as const;
export const variants = ['before', 'after'] as const;
export const viewports = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
export type Locale = typeof locales[number];
export type Variant = typeof variants[number];
export type Viewport = typeof viewports[number];
export const direction = (locale: Locale) => locale === 'ar' ? 'rtl' : 'ltr';
export const slug = (id: string, locale: Locale, variant: Variant) => `${id}-${locale}-${variant}`;

type Fixture = {
  id: string;
  name: string;
  fix: string;
  visual: boolean;
  render: (locale: Locale, broken: boolean) => string;
};

const paths = {
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  save: '<path d="M20.5 5.5a5.6 5.6 0 0 0-8 0l-.5.5-.5-.5a5.66 5.66 0 0 0-8 8L12 22l8.5-8.5a5.6 5.6 0 0 0 0-8Z"/>',
  star: '<path fill="currentColor" d="m12 2 3 6.5 7 .9-5.2 5 .9 7.1-5.7-3.3-6 3.3 1-7.1-5-5 7-.9Z"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m17 7-3 7-7 3 3-7Z"/>',
  envelope: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 6 9 7 9-7"/>',
  ticket: '<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5ZM15 6v2m0 3v2m0 3v2"/>',
};
function icon(name: keyof typeof paths) {
  return `<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    data-icon="${name === 'arrow' ? 'mirror' : 'keep'}" data-name="${name}">${paths[name]}</svg>`;
}

function navigation(locale: Locale) {
  const ar = locale === 'ar';
  return `<nav data-match-dir class="panel nav" aria-label="${ar ? 'الرئيسية' : 'Main'}">
    <strong>${icon('compass')}${ar ? 'رحلة' : 'Rihla'}</strong>
    <button data-tab data-collision data-name="Stays" aria-pressed="true">${ar ? 'الإقامات' : 'Stays'}</button>
    <button data-tab data-collision data-name="Trips" aria-pressed="false">${ar ? 'رحلاتي' : 'Trips'}</button>
    <button data-tab data-collision data-name="History" aria-pressed="false">${icon('clock')}${ar ? 'السجل' : 'History'}</button>
    <button data-tab data-collision class="action" data-name="Explore" aria-pressed="false">${ar ? 'استكشف' : 'Explore'}${icon('arrow')}</button>
  </nav>`;
}

function form(locale: Locale, broken: boolean) {
  const ar = locale === 'ar';
  return `<form data-match-dir class="panel booking">
    <h1>${ar ? 'بيانات الحجز' : 'Booking details'}</h1>
    <label>${ar ? 'اسم الضيف' : 'Guest name'}<input data-tab required data-name="Guest name" dir="auto" value="${ar ? 'نور سالم' : 'Noor Salem'}"></label>
    <label>${ar ? 'البريد الإلكتروني' : 'Email address'}<input data-tab required type="email" data-name="Email" dir="ltr" value="noor@example.test"></label>
    <button class="action" data-tab data-name="Confirm" ${broken && ar ? 'tabindex="-1"' : ''}>
      <span data-clip data-name="Confirmation label">${ar ? 'تأكيد بيانات الحجز' : 'Confirm booking details'}</span>${icon('arrow')}
    </button>
    <output hidden>${ar ? 'تم تأكيد البيانات' : 'Details confirmed'}</output>
  </form>`;
}

function listing(locale: Locale) {
  const ar = locale === 'ar';
  return `<article data-match-dir class="panel listing">
    <div class="photo">
      <img width="720" height="336" alt="${ar ? 'فيلا بين النخيل عند الغروب' : 'A villa among palms at sunset'}" src="../assets/oasis.svg">
      <button data-tab data-name="Save" aria-label="${ar ? 'حفظ' : 'Save'}" aria-pressed="false">${icon('save')}</button>
    </div>
    <div class="inner">
      <div class="headline">
        <h1 data-collision data-name="Listing title">${ar ? 'واحة النخيل' : 'Palm Oasis'}</h1>
        <span data-collision data-name="rating" class="rating" dir="ltr">${icon('star')}4.9</span>
      </div>
      <p class="location">${icon('pin')}${ar ? 'العُلا، السعودية' : 'AlUla, Saudi Arabia'}</p>
      <footer>
        <span data-collision data-name="Price"><bdi data-isolate data-name="Price" dir="ltr">SAR 850</bdi> ${ar ? 'لليلة' : '/ night'}</span>
        <button data-tab data-collision data-name="Details" class="action" aria-expanded="false" aria-controls="amenities">
          ${ar ? 'عرض التفاصيل' : 'View details'} ${icon('arrow')}
        </button>
      </footer>
      <p id="amenities" hidden>${ar ? 'غرفتان مع مسبح خاص وإطلالة على الجبال' : 'Two rooms, a private pool and mountain views'}</p>
    </div>
  </article>`;
}

function mixed(locale: Locale, broken: boolean) {
  const ar = locale === 'ar';
  const value = (name: string, token: string) => {
    const props = `data-isolate data-name="${name}"`;
    return broken && ar && name === 'Phone' ? `<span ${props}>${token}</span>` : `<bdi dir="ltr" ${props}>${token}</bdi>`;
  };
  return `<article data-match-dir class="panel mixed">
    <h1>${icon('ticket')}${ar ? 'ملخص الرحلة' : 'Trip summary'}</h1>
    <p>${ar ? 'يبدأ تسجيل الوصول الساعة' : 'Check-in starts at'} ${value('Time', '3:30 PM')}${ar ? '، وتبلغ التكلفة الإجمالية' : ', with a total of'} ${value('Total', 'SAR 1,700.00')}.</p>
    <p>${ar ? 'لتعديل الحجز، تفضّل بزيارة' : 'To change your booking, visit'} ${value('URL', 'https://rihla.example/stays/AL-42?ref=7')}.</p>
    <p>${ar ? 'للمساعدة، اتصل بنا على' : 'For help, call'} ${value('Phone', '+1 (202) 555-0142')}.</p>
  </article>`;
}

export const fixtures: Fixture[] = [
  { id: 'nav', name: 'Navigation', render: navigation, visual: false,
    fix: 'Wrap the links on narrow screens. Mirror the forward arrow in RTL and keep the clock upright.' },
  { id: 'form', name: 'Booking form', render: form, visual: false,
    fix: 'Let the label wrap, inherit the page direction and return the confirm button to the Tab sequence.' },
  { id: 'card', name: 'Listing card', render: listing, visual: true,
    fix: 'Keep the rating in the flex row at the inline end. It moves left in RTL and leaves space for the title.' },
  { id: 'mixed', name: 'Mixed text', render: mixed, visual: true,
    fix: 'Wrap the phone number in <bdi dir="ltr"> so the plus sign and punctuation stay with the digits.' },
];

export function fixturePage(fixture: Fixture, locale: Locale, variant: Variant) {
  const broken = variant === 'before';
  const override = broken && fixture.id === 'form' ? 'dir="ltr"' : '';
  return `<!doctype html><html lang="${locale}" dir="${direction(locale)}"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${fixture.name} · ${locale} · ${variant}</title>
    <link rel="stylesheet" href="../assets/fonts.css">
    <link rel="stylesheet" href="../assets/fixtures.css">
  </head><body class="${variant}">
    <main data-fixture="${fixture.id}" data-name="${fixture.name}" ${override}>${fixture.render(locale, broken)}</main>
    <script src="../assets/interactions.js" defer></script>
  </body></html>`;
}
