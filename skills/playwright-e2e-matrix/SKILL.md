---
description: Capture before/after UI regression screenshots across a viewport matrix using a self-contained HTML harness + headless Chromium. Use when reviewing a CSS/layout fix and you need evidence the change looks correct on mobile + tablet + desktop without spinning up the whole app.
allowed-tools: Bash, Read, Write, Edit
---

# playwright-e2e-matrix — visual regression evidence on a matrix

A pattern for proving a UI fix actually fixes the bug, on every screen size that mattered. Not a framework — two files: one self-contained HTML harness that toggles `before` vs `after` styles by URL param, and one Node script that drives headless Chromium across a viewport list and writes screenshots + a metrics JSON.

Extracted from the EClaw codebase, where every UI PR ships with a `docs/review/<bug-slug>-YYYYMMDD/` folder containing exactly this: a harness, a capture script, a matrix-results.json, and a stitched contact-sheet PNG. The pattern lets a reviewer judge a layout fix in 30 seconds without booting the app.

## When to use this skill

- You are reviewing a CSS / flex / layout bug and want side-by-side before/after evidence.
- The bug only reproduces at certain viewport sizes (typical mobile WebView issues — landscape iPad, narrow Android, 412×892 portrait, etc.).
- You need numerical metrics, not just pixels — e.g. "is the comments-list height now > 200px on a 360-wide viewport?".
- You want the evidence committed to the repo alongside the fix so reviewers and future you can re-run it.

## When NOT to use this skill

- For full app E2E (login, multi-page flows) — use Playwright Test or a real E2E framework.
- For unit tests of pure logic — use Jest / Vitest.
- For one-off "does it work?" checks — open the dev server and look.

## File layout

```
docs/review/<bug-slug>-YYYYMMDD/
├── harness.html          ← self-contained reproduction, ?mode=before|after
├── capture-matrix.js     ← drives headless Chromium, writes screenshots + metrics
├── matrix-results.json   ← per-viewport metrics (committed)
├── before-360x740.png    ← per-viewport screenshots (committed)
├── after-360x740.png
├── …
└── README.md             ← what bug, what fix, how to re-run
```

## The harness (`harness.html`)

One file, no build step, no network deps. Inlines:

1. **The minimum DOM** that reproduces the bug (a single modal, a single form, etc.).
2. **Both states' CSS**, gated by a body class: `body.before { ... }` and `body.after { ... }`.
3. **A tiny script** that reads `?mode=before|after` from the URL, applies the body class, and writes a `data-metrics` attribute on `<body>` after layout settles. The capture script reads that attribute to get the numbers it cares about (panel height, scroll height, etc.).

The point of inlining everything: the harness must run from `file://` or any static server, no install steps, no flaky JS imports. A future reviewer should be able to open `harness.html?mode=after` in a normal browser and see the fix.

URL params worth supporting:

- `mode=before|after` — required, swaps the CSS block.
- `tab=...` — if the bug is in one tab/section of a multi-pane UI.
- `focus=1` — programmatically focus an input (mobile keyboard interactions).
- `scroll=1` — pre-scroll a list to mid-position (validate scroll restoration).

## The capture script (`capture-matrix.js`)

Two patterns. Pick one.

### Option A — Playwright (recommended for new code)

```js
#!/usr/bin/env node
const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');

const HARNESS = `file://${path.join(__dirname, 'harness.html')}`;
const VIEWPORTS = [[360, 740], [412, 892], [768, 1024], [1280, 800], [456, 1023]];

(async () => {
  const browser = await chromium.launch();
  const results = [];
  for (const [w, h] of VIEWPORTS) {
    for (const mode of ['before', 'after']) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(`${HARNESS}?mode=${mode}`);
      await page.waitForFunction(() => document.body.getAttribute('data-metrics'));
      const metrics = JSON.parse(await page.evaluate(() => document.body.getAttribute('data-metrics')));
      const file = `${mode}-${w}x${h}.png`;
      await page.screenshot({ path: path.join(__dirname, file), fullPage: false });
      results.push({ file, ...metrics });
      await page.close();
    }
  }
  await fs.writeFile(path.join(__dirname, 'matrix-results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
})();
```

Install once at the repo root: `npm i -D playwright && npx playwright install chromium`.

### Option B — Raw CDP (no Playwright dep)

If you can't add Playwright, drive headless Chromium directly via the Chrome DevTools Protocol. See `reference/raw-cdp-runner.js` — same shape, ~100 lines of WebSocket plumbing instead of one Playwright import. Useful when you want zero dev-dependencies in the review folder.

## Picking viewports

Don't matrix-blast 20 sizes. Pick five that cover the failure mode:

| Viewport | Why |
|---|---|
| 360×740 | Narrow Android phone — catches text overflow, button truncation. |
| 412×892 | Pixel-class portrait — most common real device width. |
| 456×1023 | Foldable inner / narrow tablet — catches "neither phone nor desktop" CSS gaps. |
| 768×1024 | iPad portrait — catches the desktop/mobile breakpoint boundary. |
| 1280×800 | Laptop — make sure the fix didn't regress the desktop case. |

Add iPad landscape (1024×768) if the bug is rotation-sensitive. Skip oversized desktops; they almost never expose layout bugs that smaller sizes don't.

## The metrics block (`data-metrics`)

After layout settles, the harness should set `document.body.setAttribute('data-metrics', JSON.stringify({...}))`. Useful fields:

```js
{
  mode, tab,
  vw: innerWidth, vh: innerHeight,
  panelH: Math.round(panel.getBoundingClientRect().height),
  listH: Math.round(list.getBoundingClientRect().height),
  listScrollH: list.scrollHeight,
  modalScrollH: modal.scrollHeight,
  activeVisible: !!document.querySelector('.active'),
}
```

These let you write a regression assertion like "after-360x740.listH must be ≥ 240" rather than eyeballing pixels. The numbers are what catch the bug coming back later.

## What "passing" looks like

1. The matrix runs cleanly (`node capture-matrix.js` exits 0).
2. Open the per-viewport before/after pairs side by side — the bug is visibly gone in every `after-*`.
3. `matrix-results.json` shows the numerical metric that drove the fix (e.g. `listH`) moved in the expected direction at every viewport.
4. README.md in the review folder explains the bug, the fix, and the matrix dimensions in 5–10 lines.

If you can't see the visual delta in the `after` screenshots, **the fix didn't ship** — the code change compiled but didn't change the rendered output. Don't rationalise "looks similar but probably correct." Re-run and re-verify.

## Anti-patterns

- ❌ Don't capture only one viewport. The whole point is matrix coverage.
- ❌ Don't put the harness behind the dev server's auth — it has to run from `file://` to be portable.
- ❌ Don't import the real app's CSS into the harness. Inline a minimal recreation. The harness must survive future refactors of the real app.
- ❌ Don't commit huge contact-sheets (>2MB). Stitch with `magick`/`ffmpeg` only if useful, keep per-viewport PNGs as the source of truth.
- ❌ Don't skip the `data-metrics` block. Pixels lie at HiDPI / sub-pixel; numbers don't.

## See also

- `reference/raw-cdp-runner.js` — Playwright-free fallback.
- `reference/harness-template.html` — minimal copy-paste starter.
- `reference/example-readme.md` — what the review-folder README.md should say.
