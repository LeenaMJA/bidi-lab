# Bidi Lab · Text Direction

A Chrome toolbar extension for reading and writing Arabic and English on the page you have open. It runs locally. No separate site, server, account or API key is needed.

## Get started

The extension is packaged separately and has not been installed. To use it in Chrome 123 or newer, follow these steps.

1. Unzip `bidi-lab-direction.zip` or use the ready-built `outputs/extension` folder in the project.
2. In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. The source folder named `extension` outside `outputs` is incomplete.
3. In Chrome’s extensions menu, pin **Bidi Lab – Text Direction**. Open a public, signed-out web page and click the toolbar icon. Opening the popup leaves the page alone.
4. Choose **Auto-fix text** for mixed paragraphs, **Left to right** for English, or **Right to left** for Arabic. You can close the popup and continue using the page.
5. To change one area, select text or click inside a writing field **before** opening the popup. Choose **Selection or field**, then a direction. If the page loses the selection when the toolbar opens, try selecting it again. A missing selection never triggers a page-wide fix.
6. Use **Undo all** in the toolbar to clear the changes in this document. Reloading also starts fresh, but can lose unsaved work. Remove the extension from `chrome://extensions` when finished.

## What changes

| Control | Effect |
| --- | --- |
| Auto-fix text | Uses the browser’s first strong character in each supported block or field to set its base direction. Leading digits and punctuation usually give way to the first letter. On whole pages tagged `ar` or `en`, it also corrects a missing or conflicting document direction using that language. |
| Left to right / Right to left | Applies the chosen direction and start alignment. Whole page includes the HTML root and body, which can move navigation, columns and other elements that inherit direction. Use selection scope to avoid changing the rest of the page. |
| Selection or field | Applies to the containing text blocks, a focused text/search input, a textarea or a supported editable host. Even selecting one word affects its block. An editor is handled as one field to keep formatting out of the draft. |
| Undo all | Restores previous `dir`, `direction`, `text-align` and `unicode-bidi` values and priorities on surviving targets. Preserves properties changed to different values by the site in the meantime. A new whole-page action replaces earlier fixes. Selection changes can accumulate. |
| Inspect this tab | Runs the optional read-only layout scan. Choose **Direction controls** to return. Inspection never applies a fix. |

## Limits

- The extension changes presentation on the current document. It does not translate, rewrite text, edit input values, change the keyboard language or save preferences. A site may replace corrected elements or react to direction changes. On dynamic sites, reapply a fix when needed. Single-page navigation can keep some changes until Undo or a full reload.
- A paragraph starting with an English name may need **Right to left** even if most words are Arabic. The automatic option cannot guarantee punctuation, phone number, URL or price order inside a paragraph. It does not insert or reorder characters. A site forcing direction with CSS may require another click after changing scripts in a field.
- Applies to ordinary main-document HTML. No access to iframe documents, shadow tree contents, browser controls, canvas text or PDF internals. Code blocks, explicit bidi isolates, password, telephone, URL and email fields are skipped as direct targets. Inherited direction and the site’s own styles may still affect their appearance. Some inline text, flex and grid containers, and rich editors that manage their own selection or internal layout may resist correction.
- Each repair examines up to 12,000 nodes and 1,500 targets, and checks at most the first 512 characters of a plain text node for non-whitespace. An incomplete pass is indicated in the popup. Select a specific area to narrow a second pass. A direction change cannot repair arbitrary clipping, overlap, interaction or keyboard bugs.

## Privacy and scope

- The only manifest permissions are `activeTab` and `scripting`. On an action click, the popup queries the active tab and executes one function in the isolated world of its main frame. No background service, automatic content scripts, persistent host access, screenshots, clipboard, history, disk storage, telemetry, remote code or network calls. Assets are bundled. The popup policy blocks outbound connections.
- Only choose public, signed-out HTTP(S) pages. The popup and injected functions reject local names, IP literals, embedded credentials, common private suffixes, settings pages and Chrome Web Store pages. Fixes also check that the URL did not change during the request. The extension cannot know if an ordinary hostname leads to a private service, or if a page is signed in. Chrome may block additional targets.
- Corrections keep undo information in the extension’s isolated memory for this document. They return only a status and count, with a flag for partial scans. The page’s scripts can observe and respond to changes in its own DOM. The extension never sends page data off the device.
- Inspection uses layout measurements, selected attributes and short samples of ordinary text in memory. The popup receives language and direction metadata, viewport dimensions, measurements, structural paths, counts and generic findings. Paths omit IDs, classes, page text and URLs. Closing the popup discards inspection results.

## Optional inspection results

| Finding | What it can mean |
| --- | --- |
| Direction | Missing or unsupported HTML language tag, missing or invalid direction, conflicting CSS, or an unusual English/Arabic direction. A missing explicit direction can be intentional. |
| Overflow | The document is wider than its viewport, or a visible box crosses a viewport edge by more than 1 CSS pixel. Carousels can produce false positives. |
| Clipping | Scroll dimensions exceed a hidden or clipped box by more than 1 px. Check ellipses and intentional masks. |
| Overlap | Two nearby sibling controls or text boxes intersect by more than 2 px along both axes. Verify stacking, overlays and decoration. |
| Mixed text | A recognizable URL, time, phone or price appears within RTL or mixed text. The heuristic cannot judge actual reading order, all numeral systems or all Unicode isolation patterns. |
| Keyboard | A positive tabindex or a control outside the ordinary Tab sequence merits review. A roving tabindex may be intentional. Real keyboard reachability, focus order and screen reader speech remain untested by the popup. |

The scanner inspects visible main-document HTML in the current viewport plus document-level width. It excludes iframe contents, shadow roots and canvas pixels. It visits at most 2,000 elements and returns at most 40 findings. Text sampling uses up to 32 direct child nodes and 512 characters per text node. Overlap comparisons use up to 32 prior candidate siblings. The popup reports truncation. A quiet scan cannot certify a page, translation, keyboard workflow or accessibility conformance.

## Development and verification

Use Node 22 or newer. From the source project, run `npm ci` followed by `npm run build:extension` to build the Chrome folder alone. The toolbar markup and manifest live in `extension/`. TypeScript in `src/popup.ts` handles user actions, `src/direction.ts` changes and restores direction, `src/scan.ts` performs inspection and `src/build-extension.ts` packages the local scripts, fonts, licenses and icons.

For tests, run `npm run browser` once, then `npm run test:extension`. With a local Chrome binary, use `BIDI_CHROME=1 npm run test:extension`. Browser extensions are disabled throughout. Playwright supplies local content at intercepted URLs and tests the packaged popup under its content policy with stand-ins for the Chrome tab and injection APIs. The serialized functions operate on real DOM nodes in an isolated JavaScript world. Tests include rendered alignment, CSS conflicts, selection, field typing, unchanged drafts and values, undo, site edits, reload, target limits, blocked pages and inspection. These commands never register the extension.

### Unverified until loaded by a user

On a public page, verify the actual Chrome toolbar permission grant and whether selection and field focus survive opening the popup. Check that **Undo all** works after closing and reopening it. Try a second site and a restricted page. Inspect the popup’s Network panel for external requests. Check text order, punctuation, caret behavior, copy and paste, and screen reader speech with your own content and settings. The automated tests do not exercise a live site or installed extension.
