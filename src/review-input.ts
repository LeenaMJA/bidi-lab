import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright';
import { locales, type Locale } from './fixtures.js';

const names = {
  nav: { en: ['Stays', 'Trips', 'History', 'Explore'], ar: ['الإقامات', 'رحلاتي', 'السجل', 'استكشف'] },
  form: { en: ['Guest name', 'Email address', 'Confirm booking details'], ar: ['اسم الضيف', 'البريد الإلكتروني', 'تأكيد بيانات الحجز'] },
  card: { en: ['Save', 'View details'], ar: ['حفظ', 'عرض التفاصيل'] },
};
const tokens = ['3:30 PM', 'SAR 1,700.00', 'https://rihla.example/stays/AL-42?ref=7', '+1 (202) 555-0142'];

async function open(page: Page, id: string, locale: Locale) {
  await page.goto(pathToFileURL(resolve(`outputs/cases/${id}-${locale}-after.html`)).href);
  await page.evaluate(() => document.fonts.ready);
}

// Start from a fresh document in each direction. No programmatic focus during traversal.
async function traverse(page: Page, key: string, count: number) {
  const sequence: number[] = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press(key);
    const { index, outline } = await page.evaluate(() => {
      const active = document.activeElement!;
      const style = getComputedStyle(active);
      return {
        index: [...document.querySelectorAll('[data-tab]')].indexOf(active),
        outline: active.matches(':focus-visible') && style.outlineStyle === 'solid' &&
          parseFloat(style.outlineWidth) >= 2 && style.outlineColor !== 'rgba(0, 0, 0, 0)',
      };
    });
    if (index >= 0) {
      assert.ok(outline, `Missing computed focus outline on control ${index} via ${key}`);
      sequence.push(index);
    }
  }
  return sequence;
}

async function activate(page: Page, id: keyof typeof names) {
  const buttons = page.getByRole('button');
  if (id === 'nav') {
    for (const [index, key] of ['Enter', 'Space', 'Enter', 'Space'].entries()) {
      await buttons.nth(index).press(key);
      assert.equal(await page.getByRole('button', { pressed: true }).count(), 1);
      assert.equal(await buttons.nth(index).getAttribute('aria-pressed'), 'true');
    }
  } else if (id === 'card') {
    const [save, details] = await buttons.all();
    for (const [key, state] of [['Space', true], ['Enter', false]] as const) {
      await save.press(key);
      assert.equal(await save.getAttribute('aria-pressed'), String(state));
      await details.press(key);
      assert.equal(await details.getAttribute('aria-expanded'), String(state));
      assert.equal(await page.locator('#amenities').isVisible(), state);
    }
  } else {
    const [guest, email] = await page.getByRole('textbox').all();
    const success = page.locator('output');
    await guest.fill('');
    await buttons.press('Enter');
    assert.ok(await guest.evaluate((el: HTMLInputElement) => el.validity.valueMissing));
    assert.ok(await success.isHidden());
    for (const [text, dir] of [['نور سالم', 'rtl'], ['Noor Salem', 'ltr']]) {
      await guest.fill('');
      await page.keyboard.insertText(text);
      assert.equal(await guest.inputValue(), text);
      assert.equal(await guest.evaluate(el => getComputedStyle(el).direction), dir);
      const arrows = dir === 'rtl' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
      for (const [step, key] of arrows.entries()) {
        await page.keyboard.press(key);
        const caret = await guest.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]);
        const expected = text.length - 1 + step;
        assert.deepEqual(caret, [expected, expected]);
      }
    }
    await buttons.press('Space');
    assert.ok(await success.isVisible());
    await email.fill('invalid');
    assert.ok(await success.isHidden(), 'Stale confirmation after editing');
    await buttons.press('Enter');
    assert.ok(await email.evaluate((el: HTMLInputElement) => el.validity.typeMismatch));
    assert.ok(await success.isHidden());
    await email.fill('guest@example.test');
    await email.press('Enter');
    assert.ok(await success.isVisible());
  }
}

export async function inspectTokens(page: Page) {
  const selected = await page.locator('[data-isolate]').evaluateAll(elements => {
    // Keep the selected plain text local. No clipboard API or copy/paste shortcut.
    const plain = document.createElement('textarea');
    const selection = window.getSelection()!;
    return elements.map(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      plain.value = selection.toString();
      selection.removeAllRanges();
      const node = el.firstChild!;
      let last: DOMRect | undefined;
      for (let i = 0; i < plain.value.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getBoundingClientRect();
        if (last && (rect.top < last.top - 1 ||
            (Math.abs(rect.top - last.top) <= 1 && rect.x < last.x - 1))) {
          throw new Error(`Unexpected character placement in ${el.getAttribute('data-name')} at ${i}`);
        }
        last = rect;
      }
      return plain.value;
    });
  });
  assert.deepEqual(selected, tokens);
  return selected.length;
}

export async function reviewInput(browser: Browser, engine: string): Promise<string[]> {
  let controls = 0;
  let skips = 0;
  let selections = 0;
  for (const locale of locales) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: locale === 'ar' ? 'ar-SA' : 'en-US' });
    page.setDefaultTimeout(4000);
    try {
      for (const id of ['nav', 'form', 'card'] as const) {
        const labels = names[id][locale];
        const order = labels.map((_, i) => i);
        for (const reverse of [false, true]) {
          await open(page, id, locale);
          const expected = reverse ? order.slice().reverse() : order;
          const modifier = reverse ? 'Shift+' : '';
          let actual = await traverse(page, modifier + 'Tab', order.length);
          if (engine.toLowerCase() === 'webkit' && actual.length !== order.length) {
            // macOS WebKit can restrict unmodified Tab to text fields by default.
            assert.deepEqual(actual, id === 'form' ? expected.filter(i => i < 2) : []);
            skips += order.length - actual.length;
            await open(page, id, locale);
            actual = await traverse(page, modifier + 'Alt+Tab', order.length);
          }
          assert.deepEqual(actual, expected, `${locale} ${id} ${modifier}Tab sequence`);
        }
        for (const [index, name] of labels.entries()) {
          const role = id === 'form' && index < 2 ? 'textbox' : 'button';
          const control = page.getByRole(role, { name, exact: true });
          assert.equal(await control.count(), 1, `Expected a unique ${role} named ${name}`);
          assert.ok(await control.evaluate((el, i) => document.querySelectorAll('[data-tab]')[i] === el, index));
          controls++;
        }
        await activate(page, id);
      }
      await open(page, 'mixed', locale);
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await inspectTokens(page);
        selections += tokens.length;
      }
    } finally {
      await page.close();
    }
  }
  const keyboard = skips
    ? `Plain Tab and Shift+Tab skipped ${skips} button stops combined. Option+Tab and Shift+Option+Tab reached all controls in order.`
    : 'Tab and Shift+Tab reached all controls in order.';
  return [
    `${controls} controls across English and Arabic at 390 px with expected accessible names, roles and computed focus outlines. ${keyboard}`,
    'Enter and Space exercised navigation selection, save, details and form submission. Checked automatic input direction and one-step caret movement in each script, invalid fields, confirmation and clearing after edits.',
    `${selections} exact selections of time, price, URL and phone across both locales at 320 and 1280 px. Character bounds followed LTR order within lines. Text transferred to an in-memory textarea without using the OS clipboard.`,
  ];
}
