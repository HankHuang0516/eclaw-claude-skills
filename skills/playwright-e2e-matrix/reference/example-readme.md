# Review folder README template

Drop this in `docs/review/<bug-slug>-YYYYMMDD/README.md` so the matrix is self-explanatory.

```markdown
# <bug title> — visual regression matrix

**Bug:** one-sentence description of the symptom (what the user sees / what's broken).
**Cause:** one-sentence diagnosis (which CSS rule / which JS branch was wrong).
**Fix:** one-sentence summary of the change, with a link to the real-app commit/PR.

## How to re-run

```bash
node capture-matrix.js
```

Outputs:
- `before-<WxH>.png` / `after-<WxH>.png` — per-viewport screenshots
- `matrix-results.json` — per-viewport numerical metrics

## Viewports covered

| WxH | Why |
|---|---|
| 360×740 | Narrow Android — primary failure case |
| 412×892 | Pixel portrait — most-common real-device width |
| 768×1024 | iPad portrait — desktop/mobile breakpoint boundary |
| 1280×800 | Laptop — regression check for the working case |
| 456×1023 | Foldable inner — catches "neither phone nor desktop" CSS gaps |

## Numerical evidence

The bug was: `<metric>` was `<bad value>` at `<viewport>`.
After the fix: `<metric>` is `<good value>` at every viewport — see `matrix-results.json`.

## Notes

Anything a future reviewer needs to know — e.g. "only reproduces in WebView, harness emulates with `body.before` CSS", or "iOS 17 specific; matrix uses `mobile: true` to approximate".
```

Why every review folder needs this:

- 6 months from now you will not remember which screenshot was the buggy one.
- A reviewer should be able to click one PNG, see the bug, click the sibling, see the fix — and understand the call without reading code.
- Future-you re-running the matrix needs to know whether a numerical regression is the same bug or a new one.
