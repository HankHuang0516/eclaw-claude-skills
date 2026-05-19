---
description: Add a strict i18n CI gate that hard-fails when any `data-i18n` attribute or `i18n.t('key')` call references a key missing from the English locale. Catches the "UI renders the raw key string" class of bug at PR time, not in production. Use when the user wants i18n CI for a web project that uses a `TRANSLATIONS` object keyed by locale.
allowed-tools: Bash, Read, Edit, Write
---

# i18n-strict-gate — hard-fail CI when i18n keys leak

A small Node script that walks your HTML + JS, extracts every i18n key reference, and exits non-zero if any of them is missing from the English locale dictionary. Reports per-locale coverage as a bonus.

## When to use this skill

- The user's project has an i18n system shaped like `TRANSLATIONS[locale][key]` (one JS file, one object).
- HTML uses `data-i18n="key"`, `data-i18n-title="key"`, or `data-i18n-placeholder="key"`.
- JS uses `i18n.t('key')` (or local wrappers `t('key')` / `tt('key')` / `ttt('key')`).
- You want a PR gate that breaks the build the first time someone ships a key without an EN translation.

Extracted from the EClaw codebase, where every "i18n not defined" production bug traced back to a key that landed in HTML but never made it into the dictionary.

## Quick install (project-local)

```bash
mkdir -p scripts
cp $CLAUDE_PLUGIN_ROOT/skills/i18n-strict-gate/scripts/i18n-check.js scripts/
chmod +x scripts/i18n-check.js
```

## Run locally

```bash
node scripts/i18n-check.js \
  --i18n-file public/shared/i18n.js \
  --scan-dir public
```

Exit codes:

- `0` — every referenced key resolves in EN.
- `1` — at least one key is missing from EN (fatal) **or** the dictionary failed to load.

## Configuration

The script accepts CLI flags (or env vars with the same names, uppercased and prefixed `I18N_`):

| Flag | Required | What it does |
|---|---|---|
| `--i18n-file` | ✅ | Path to the JS file that defines `TRANSLATIONS`. Loaded in a VM sandbox to extract the object. |
| `--scan-dir` | ✅ | Root directory to scan for HTML + JS files. Recurses, skips `node_modules` and dot-dirs. |
| `--coverage-warn` |  | Locale coverage threshold (0–1). Below this prints a warning. Default `0.8`. |
| `--update-baseline` |  | Rewrite the orphan-keys baseline (`i18n-orphan-baseline.json`) to current state. Use sparingly — usually you want CI to catch *new* orphans. |

## What it catches

1. **Missing-from-EN refs** — any HTML attribute or JS `i18n.t()` call whose key doesn't exist in `TRANSLATIONS.en`. Hard fail.
2. **Orphan keys** — top-level `TRANSLATIONS["something"]` whose value is a string instead of a locale object. Happens when a translator pastes a key sibling-of `en`/`ja`/... instead of inside the locale block. Hard fail unless the key is in the baseline.
3. **Per-locale coverage drift** — non-EN locales below the warn threshold get a warning, not a failure (EN fallback means missing translations show in English, not as broken UI).

## What it ignores

- Keys prefixed `[html]` — the convention "HTML content IS the canonical English source, no dictionary entry needed". Lets you keep info pages translation-friendly without inserting paragraphs into a JS file.
- Concatenated key references like `i18n.t('prefix_' + status)` — the regex requires a literal closing quote followed by `,` or `)`, so runtime-composed keys are silently skipped.
- Files under `node_modules` and any dotfile/dir.

## GitHub Actions integration

See `reference/github-actions.yml` for a drop-in workflow snippet. Minimal form:

```yaml
- name: i18n strict check
  run: node scripts/i18n-check.js --i18n-file public/shared/i18n.js --scan-dir public
```

## When the gate fires — fix recipe

The script's failure output names every missing key and every file that uses it. The fix is mechanical:

1. Open the file holding `TRANSLATIONS`.
2. Find the `"en": { ... }` block.
3. Add each missing key with a real English value (not the key as a string — pick a real translation).
4. Translate the same keys for every other locale in `TRANSLATIONS`. The script accepts EN-only as a passing state, but missing non-EN translations show up in the per-locale coverage table at the bottom and translators see the gap.

## Anti-patterns

- ❌ Don't paste keys into the script's regex-bypassed form (`[html]prefix` etc.) just to silence the gate. The gate exists to catch real bugs; bypass is for cases where the HTML really is the canonical source.
- ❌ Don't disable the gate per-PR. The cost of running it is ~1s; the cost of shipping a missing key is a broken UI in production.
- ❌ Don't `--update-baseline` to clear orphan failures. Fix the orphan (move the key inside a locale block); update the baseline only after the actual orphan list has shrunk.

## See also

- `scripts/i18n-check.js` — the script itself, ~250 lines, no deps.
- `reference/github-actions.yml` — full workflow with caching.
