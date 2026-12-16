# Bidi Lab · Text Direction

**Fix the reading direction inside the Chrome tab you have open.** The [Chrome extension guide](EXTENSION.md) covers loading the ready-built folder, privacy, undo and limitations. The toolbar runs independently of the optional developer toolkit.

## Run from Terminal on macOS

Open `outputs/Bidi.command` in place, or run `npm run terminal` in this project. The launcher uses the installed Google Chrome and local project dependencies. A fresh copy requires Node.js 22 or newer and `npm ci` once.

Browse to a public page in the temporary Chrome window that opens. Chrome selects the active tab in that window. If two tabs share the same URL, several windows are active or the browser cannot identify the tab, keep a single tab open and try again. A blank or restricted foreground tab never redirects a command to a background page. Switch back to Terminal and enter `auto`, `ltr`, `rtl`, `inspect` or `undo`. Add ` selection` to a direction command to change the selected paragraphs or a focused field. For example, use `rtl selection` to write in Arabic. Type `quit` to close that session. Save work first.

The Terminal tool uses the same local direction and inspection functions via Playwright. It launches its own temporary profile with extensions disabled, leaves your usual Chrome profile alone and never opens an external debugging port. It waits for commands. The current page can observe its own layout changes. Use the extension below for tabs in your regular browser.

## Use the extension

1. Open `chrome://extensions` in Chrome, turn on **Developer mode** and choose **Load unpacked**. Select `outputs/extension/` or the extracted standalone extension ZIP containing `manifest.json`. Pin **Bidi Lab – Text Direction**.
2. On a public web page, click its icon. Choose **Auto-fix text** for mixed paragraphs, **Left to right** or **Right to left**. To affect only one area, first select a paragraph or focus a field on the page, then choose **Selection or field** in the popup.
3. Reopen the popup and choose **Undo all** to restore the original direction. **Inspect this tab** is an optional read-only scan.

The popup uses only `activeTab` and `scripting`. It waits for an action, works locally and sends no page data. Changes are temporary. No website, server or command is needed to use the built extension.

To build from source with Node 22 or newer, run `npm ci && npm run build:extension`. Run `npm run browser` once before `npm run test:extension`. The browser tests disable extensions and simulate the Chrome APIs around the real popup and isolated functions. Chrome registration, toolbar permission grants and live-site behavior remain unverified.

## Optional developer toolkit

The original TypeScript and Playwright suite uses fictional Rihla examples to compare English and Arabic layout regressions. The [browser review and remaining manual checks](outputs/checklist.html) cover these fixtures.

### Developer setup

Use Node.js 22 or newer and npm. From the project root, install once with `npm ci`. For a fresh checkout, the complete command is

```sh
npm ci && npm run demo
```

After setup, run **`npm run demo`**. It ensures the pinned Chromium headless shell is available, builds the site, runs 32 cases and opens [the report](outputs/index.html). The first installation needs network access for npm and the browser download. On a headless machine set `CI=1` to suppress the desktop opener. The terminal prints the local report URL.

| Command | Result |
| --- | --- |
| `npm run browser` | Install the matching Chromium headless shell separately, useful before CI tests. |
| `npm run build` | Type-check and compile TypeScript, copy the local fonts and art, and generate the [playground](outputs/demo.html), fixtures and [manual review](outputs/checklist.html). Also build the standalone extension under `outputs/extension/`. A previous run's report stays intact. |
| `npm test` | Build, run the matrix and compare baselines without opening a window. If the matrix passes, run the focused browser, report, image-comparison and extension tests. |
| `npm run update` | Run the matrix and replace all eight reference PNGs if the expected findings match. Review changes before keeping them. |

The main regression runner exits successfully when every intentional defect is reproduced, all other cases are clean and each enabled screenshot comparison passes. It exits nonzero for missing or additional findings, failed comparisons or execution errors. A failed regression still produces a report. A browser startup or asset-loading error can stop a run before the report is written. Check the timestamp in the footer.

## A 60-second demo

1. **0–15 seconds** — Run `npm run demo`. Start on **Listing card**, **العربية**, **390**. The rating covers part of the Arabic title. The red outline marks the measured element. The fixed flex row puts the rating at the opposite end.
2. **15–30 seconds** — Select **1280**, then **English**. The overlap disappears. Select the red Arabic 390 cell in **Navigation** and compare both the forward arrow and the clock.
3. **30–45 seconds** — Select **Booking form**, then **Open in playground**. Compare Before and After with Tab. In the Arabic Before form, the confirm button is skipped. The corrected version accepts keyboard focus. Submitting the demo stays local.
4. **45–60 seconds** — Open **Mixed text** in the report and inspect the leading plus sign in the phone number. Switch the matrix to **After**. Open **All cases** for the complete results or **Visual baselines** for the pixel comparisons.

On smaller screens, choose **Test matrix** above the comparison to open the case picker. The matrix switch changes the cells. The comparison always shows both versions. Select a screenshot for an unannotated view and the original viewport PNG. The playground keeps the selected viewport inside an iframe. It centers the component, crops the surrounding empty space and scales the preview when needed. **Open fixture** uses the current browser window dimensions.

## Expected results

Each case is one component × one locale × one viewport × one version. The mobile-width viewport is 390 × 844 CSS pixels. Desktop is 1280 × 800. Eight Before cases fail deliberately. All 16 After cases should pass.

| Component | Failing Before cases | What changes |
| --- | --- | --- |
| Navigation | Arabic at both widths | Remove a narrow-screen minimum width, mirror the next arrow in RTL and preserve the clock. |
| Booking form | English at 390, Arabic at both widths | Remove the narrow label clip, inherit layout direction and restore the Arabic submit button to the Tab sequence. |
| Listing card | Arabic at 390 | Replace a physically right-positioned rating with two flex items that follow the inline axis. |
| Mixed text | Arabic at both widths | Isolate the full phone number with `<bdi dir="ltr">`. Keep times, prices and URLs in separate LTR runs. |

The report counts failing **cases**. A single case can have multiple findings. Before and After are two source variants from the same build. Saved visual baselines provide a separate comparison across runs.

## Architecture

- `src/fixtures.ts` defines the localized markup, viewport list and component registry. `public/fixtures.css` uses logical properties, with intentional faults grouped at the end. `public/interactions.js` supplies the small local interactions. All artwork is local SVG.
- `src/build.ts` generates standalone documents under `outputs/cases/`. Each has its own HTML language and direction. This keeps the report controls out of the geometry and Tab checks.
- `src/run.ts` opens a fresh Playwright page and context for each case. It waits for fonts and image decoding, captures the initial viewport, records annotation positions, then calls `inspect` in `src/checks.ts`. The report draws highlights separately from screenshot pixels.
- `src/contract.ts` checks the exact set and multiplicity of expected check/target pairs. It does not require a particular pixel measurement. A second failure in an intentionally broken case still fails the run.
- `src/visual.ts` compares selected fixed crops against `baselines/`. `src/report.ts`, `src/ui.ts` and `src/client.ts` create the HTML views. [results.json](outputs/results.json) contains each finding, locale, viewport, variant, screenshot path and expectation mismatch.
- `work/build/` contains compiled code. `outputs/` contains generated files. Keep its assets, cases, screenshots, HTML and JSON together when moving a report. The runner overwrites the current run, so copy the output directory to preserve history.

## What the checks can and cannot tell you

| Check | Detection | Limits |
| --- | --- | --- |
| Direction | Exact `html.lang` and `html.dir`, computed direction on HTML, the fixture wrapper and visible `[data-match-dir]` elements. | Locale tags are exact. Unmarked descendants, translation quality, reading order and shaping require review. |
| Overflow | Compares horizontal scroll dimensions and visible element bounds with both the document and fixture. Includes the negative start edge. | Allows vertical scrolling. Nested clipping boundaries stop traversal on that axis. Shadows, pseudo-elements and intentional outsets can be ambiguous. |
| Clipping | Looks for excess content on either hidden or clipped axis of a visible, non-inline `[data-clip]` box. | Mark the actual clipping container. Intentional ellipsis, masks, line clamps, individual glyph ink and obscuring layers need review. |
| Overlap | Intersects bounding rectangles of visible `[data-collision]` siblings with the same parent. | Only mark peers that must stay apart. Rotations, transparent padding, different parents and deliberate overlays can mislead a rectangle test. |
| Keyboard | Sends real Tab presses from an untouched page and records which visible, enabled `[data-tab]` controls receive focus. | Tests a bounded traversal of static light DOM. It cannot establish logical order, reverse navigation, focus visibility, activation, screen reader usability or hidden/missing controls. |
| Isolation | Requires computed LTR direction and `unicode-bidi: isolate` for marked `[data-isolate]` tokens. | This contract is for known LTR tokens. It cannot establish the visual order of punctuation, the quality of wrapping or correct copying. |
| Icons | Checks the sign of the SVG's own transform matrix for `data-icon="mirror"` and `data-icon="keep"`. | Assumes simple horizontal CSS transforms on the marked icon. Ancestor transforms, path changes, rotations and the icon's intended meaning need inspection. |
| Visual | Compares the visible fixture crop of the fixed listing card and mixed text at both widths in both locales. | Checks only the initial state and the selected crop. Translation, meaning, movement outside the crop and tiny pixel changes can escape comparison. |

Geometry tolerates 1 CSS pixel to account for rounding. Overlap must exceed that tolerance on both axes. Markers define coverage. Removing a marker or hiding a control can remove it from inspection.

## Repeatable screenshots

`package-lock.json` pins Playwright 1.66.0, Inter 5.3.2 and Noto Sans Arabic 5.3.1 from Fontsource. The redesigned interface uses Newsreader 5.3.1 for display text. Fixture documents still use only Inter and Noto Sans Arabic. The build copies local WOFF2 files and licenses. Chromium uses DPR 1, sRGB, no font hinting, light mode, UTC, reduced motion, hidden screenshot carets and disabled screenshot animations. The browser locale is `en-US` or `ar-SA`. Both viewports use desktop input settings.

Reference images were captured on macOS arm64 with Chromium 160.0.8195.19. OS text rasterization and browser revisions can change pixels. Use a consistent host for CI. Pixelmatch excludes detected antialiasing and uses a per-pixel threshold of 0.15. A size change or more than 0.1% changed pixels fails. A missing baseline fails without creating one. An image mismatch links to the reference and a diff in the report.

After an intentional design change, inspect the failing PNGs and diff first. Run `npm run update`, review the modified files in `baselines/`, then run `npm test` again. The update writes all selected references. Keep the reviewed PNGs with the source.

## Add a component

1. In `src/fixtures.ts`, add an entry to `fixtures`. Give it a unique lowercase ID starting with a letter, followed by letters, digits or hyphens. The renderer receives the locale and a boolean indicating Before. The generator supplies the HTML document and `[data-fixture]` wrapper.

   ```ts
   {
     id: 'next-step',
     name: 'Next step',
     visual: false,
     fix: 'Keep the action in the natural Tab order.',
     render: (locale, broken) => {
       const skip = broken && locale === 'ar' ? 'tabindex="-1"' : '';
       return `<button data-match-dir data-tab data-name="Next" ${skip}>
         ${locale === 'ar' ? 'التالي' : 'Next'}
       </button>`;
     },
   }
   ```

2. Add logical styles in `public/fixtures.css`. Scope any injected CSS bug to `.before`. Apply the markers in the table to the elements that express the component's requirements. Use unique, stable `data-name` values for measured targets in both languages.
3. In `expectedFor` in `src/contract.ts`, add `case 'next-step': return rtl ? ['keyboard:Next'] : [];` inside the switch. The guard above the switch always expects a clean After state. A component without intentional defects needs no exception.
4. Run `npm test`. The registry generates both versions for both languages and widths. To add visual coverage, set `visual: true`, inspect the initial missing-reference failures, update baselines and rerun. Add a focused test under `tests/` for any new check.

## Browser review and manual checks

The [interactive checklist](outputs/checklist.html) separates browser evidence from the tasks that still need a person or physical device. The browser review covers the fixed examples. Its results never tick a human checkbox. Expand **Results by browser** for the measurements and exceptions or open [the evidence JSON](outputs/review/evidence.json).

Run `npm run review:browsers` once to obtain the Playwright test engines. Then use one of these commands.

- `npm run review` runs the extended Chromium, Firefox and WebKit checks.
- `npm run review -- --chrome` also verifies real 200% browser zoom and Very large default text in an installed Chrome binary. It uses a disposable profile and disables extensions. This optional test relies on the English Chrome Appearance settings UI. Changes to that UI or managed browser policies may require a manual zoom check.

The browser review refreshes `outputs/checklist.html` and writes screenshots and results under `outputs/review/`. A normal build reuses evidence only when the reviewed fixture sources, dependency lock and review probes match its recorded fingerprint. The standard `npm test` command still requires only the pinned Chromium shell.

### What the recorded run established

| Area | Verified on this Mac | Still needs review |
| --- | --- | --- |
| Language and layout | Localized markup, direction, spacing and line wrapping inspected on fixed examples. Chromium, Firefox and WebKit each exercised 72 layouts across nine widths from 320 to 1280 px. | A fluent Arabic reader should compare meaning, shaping, diacritics and sentence order across line breaks. |
| Mixed text | Exact selections, in-memory plain text and character positions for phone, URL, price and time at 320 and 1280 px. Also checked at Chrome's native 200% zoom. | Copy into an external plain-text editor, compare punctuation and query strings, then move the caret across script boundaries. The system clipboard was left alone. |
| Icons and focus | Inspected paired images and checked transforms. The forward arrow mirrors. Clock, heart, rating star and scene keep their orientation. The Arabic guest field has a visible outline with space below the label. | Judge meaning, contrast and optical alignment with actual user fonts and high-contrast settings. |
| Interaction | Each engine checked 18 localized controls, names, roles, computed focus outlines, activation, both scripts, basic caret movement and form validation. Chromium and Firefox followed the expected Tab order both ways. On macOS Playwright WebKit, plain Tab skipped buttons. Option+Tab and Shift+Option+Tab reached them in order. | Verify VoiceOver or NVDA language switching, error speech, pressed and expanded states, confirmation and keyboard settings on the target system. |
| Responsive states | Verified 200% CSS zoom, doubled text with long labels, fallback font layout and both sides of the 520 and 650 px breakpoints. Chrome native zoom changed 1280 to 640 CSS px and DPR 1 to 2. All eight component/locale combinations fit. | Check real long translations, native error bubbles and readability at the user's preferred zoom and text settings. |
| Devices | Chromium emulated touch on all 18 controls at 320 px. Each measured at least 44 × 44 CSS px. | Try iOS Safari and Android Chrome on hardware, including rotation, tap accuracy, selection handles and the software keyboard. Playwright WebKit is an engine test. |

The review reproduced horizontal spill from long titles, narrow navigation and confirmation labels at larger text sizes. The fixes allow wrapping, constrain grid tracks and reserve space for the rating. Coarse-pointer controls have larger targets. Editing or invalidating a confirmed booking now clears the stale success message. The original deliberate failures and the eight reference images are preserved.
