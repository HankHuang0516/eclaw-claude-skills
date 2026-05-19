#!/usr/bin/env node
/**
 * i18n strict checker — generic edition.
 *
 * Hard-fails when any key referenced via `data-i18n` (or its -title /
 * -placeholder variants) in HTML, or via `i18n.t('...')` / `t('...')` /
 * `tt('...')` / `ttt('...')` in JS, is missing from the English locale in
 * the supplied dictionary file. Also reports per-locale coverage so
 * translators can see where gaps are.
 *
 * Usage:
 *   node i18n-check.js --i18n-file path/to/i18n.js --scan-dir path/to/public
 *   node i18n-check.js --i18n-file ... --scan-dir ... --update-baseline
 *
 * Exit codes:
 *   0 — every referenced key resolves in EN
 *   1 — at least one referenced key is missing from EN, OR the dictionary
 *       failed to load, OR a NEW orphan key is present.
 *
 * Source: extracted from the EClaw project's backend/scripts/i18n-check.js
 * (https://github.com/HankHuang0516/EClaw). Licensed MIT.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ── CLI parsing ─────────────────────────────────────────────────────────────
function parseArgs(argv) {
    const out = { flags: new Set(), kv: {} };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) continue;
        const key = a.slice(2);
        if (key === 'help') { out.flags.add('help'); continue; }
        if (key === 'update-baseline') { out.flags.add('update-baseline'); continue; }
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
            out.kv[key] = next;
            i++;
        } else {
            out.flags.add(key);
        }
    }
    return out;
}

function usage() {
    console.log(`Usage: node i18n-check.js --i18n-file <file> --scan-dir <dir> [--coverage-warn 0.8] [--update-baseline]

  --i18n-file       Path to the JS file defining TRANSLATIONS (locale → {key: value}).
  --scan-dir        Root directory to scan for HTML + JS files.
  --coverage-warn   Locale coverage threshold (0-1) below which a warning is printed. Default 0.8.
  --update-baseline Rewrite the orphan-keys baseline to current state. Use sparingly.

Env-var equivalents: I18N_FILE, I18N_SCAN_DIR, I18N_COVERAGE_WARN.

Exit 0 = all EN keys resolve. Exit 1 = at least one is missing.`);
}

const args = parseArgs(process.argv.slice(2));
if (args.flags.has('help')) { usage(); process.exit(0); }

const I18N_FILE   = path.resolve(args.kv['i18n-file']   || process.env.I18N_FILE   || '');
const SCAN_DIR    = path.resolve(args.kv['scan-dir']    || process.env.I18N_SCAN_DIR || '');
const COVERAGE_WARN_THRESHOLD = Number(args.kv['coverage-warn'] || process.env.I18N_COVERAGE_WARN || 0.8);

if (!I18N_FILE || !SCAN_DIR) {
    usage();
    process.exit(1);
}
if (!fs.existsSync(I18N_FILE)) {
    console.error(`FATAL: --i18n-file not found: ${I18N_FILE}`);
    process.exit(1);
}
if (!fs.existsSync(SCAN_DIR)) {
    console.error(`FATAL: --scan-dir not found: ${SCAN_DIR}`);
    process.exit(1);
}

const ORPHAN_BASELINE_FILE = path.join(path.dirname(I18N_FILE), 'i18n-orphan-baseline.json');

// ── File walk ───────────────────────────────────────────────────────────────
function walk(dir, exts) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        if (entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walk(full, exts));
        } else if (exts.some(ext => entry.name.endsWith(ext))) {
            out.push(full);
        }
    }
    return out;
}

// ── Translation load (VM sandbox) ───────────────────────────────────────────
function loadTranslations() {
    const src = fs.readFileSync(I18N_FILE, 'utf8');
    const noop = () => {};
    const sandbox = {
        _result: null,
        localStorage: { getItem: noop, setItem: noop },
        navigator: { language: 'en' },
        document: {
            querySelectorAll: () => [],
            documentElement: { lang: 'en' },
            addEventListener: noop,
            getElementById: () => null
        },
        window: { location: { search: '' } },
        setTimeout: noop,
        console: { log: noop, warn: noop, error: noop }
    };
    vm.createContext(sandbox);
    vm.runInContext(src + '\n_result = TRANSLATIONS;', sandbox, { timeout: 5000 });
    if (!sandbox._result || typeof sandbox._result !== 'object') {
        throw new Error('Failed to extract TRANSLATIONS from i18n file (no global named TRANSLATIONS?)');
    }
    return sandbox._result;
}

// ── HTML reference scanning ─────────────────────────────────────────────────
const ATTR_RE = /\bdata-i18n(?:-title|-placeholder)?\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
const INLINE_SCRIPT_RE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;

// `[html]foo` is an opt-in "HTML content IS the fallback" convention.
function isHtmlFallbackKey(key) {
    return typeof key === 'string' && key.startsWith('[html]');
}

function extractKeysFromHtml(filePath, text) {
    const hits = [];
    let m;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(text)) !== null) {
        const key = m[1] || m[2];
        if (key && !key.includes('${')) hits.push({ key, file: filePath });
    }
    INLINE_SCRIPT_RE.lastIndex = 0;
    while ((m = INLINE_SCRIPT_RE.exec(text)) !== null) {
        for (const h of extractKeysFromJs(filePath, m[1])) hits.push(h);
    }
    return hits;
}

// ── JS reference scanning ───────────────────────────────────────────────────
const T_CALL_RE = /\bi18n\.t\s*\(\s*(?:"([a-zA-Z0-9_.-]+)"|'([a-zA-Z0-9_.-]+)')\s*[,)]/g;
const LOCAL_T_CALL_RE = /\bttt?\s*\(\s*(?:"([a-zA-Z0-9_.-]+)"|'([a-zA-Z0-9_.-]+)')\s*[,)]/g;

function extractKeysWithRegex(filePath, text, re) {
    const hits = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
        const key = m[1] || m[2];
        if (key) hits.push({ key, file: filePath });
    }
    return hits;
}

function extractKeysFromJs(filePath, text) {
    return [
        ...extractKeysWithRegex(filePath, text, T_CALL_RE),
        ...extractKeysWithRegex(filePath, text, LOCAL_T_CALL_RE),
    ];
}

// ── Orphan key detection (sibling-of-locale typo guard) ─────────────────────
function findOrphanKeys(translations) {
    return Object.keys(translations).filter(
        k => typeof translations[k] !== 'object' || translations[k] === null
    );
}

function loadOrphanBaseline() {
    try {
        return JSON.parse(fs.readFileSync(ORPHAN_BASELINE_FILE, 'utf8'));
    } catch {
        return [];
    }
}

function updateOrphanBaseline() {
    const TRANSLATIONS = loadTranslations();
    const orphans = findOrphanKeys(TRANSLATIONS).sort();
    fs.writeFileSync(ORPHAN_BASELINE_FILE, JSON.stringify(orphans, null, 2) + '\n');
    console.log(`Wrote ${orphans.length} orphan keys to ${path.relative(process.cwd(), ORPHAN_BASELINE_FILE)}`);
}

// ── Main ────────────────────────────────────────────────────────────────────
function main() {
    if (args.flags.has('update-baseline')) {
        updateOrphanBaseline();
        return;
    }

    let TRANSLATIONS;
    try {
        TRANSLATIONS = loadTranslations();
    } catch (err) {
        console.error('FATAL: could not load TRANSLATIONS from i18n file:', err.message);
        process.exit(1);
    }
    const enKeys = new Set(Object.keys(TRANSLATIONS.en || {}));
    if (enKeys.size === 0) {
        console.error('FATAL: TRANSLATIONS.en is empty or missing');
        process.exit(1);
    }

    // Reject NEW orphan keys at outer TRANSLATIONS scope.
    const orphans = findOrphanKeys(TRANSLATIONS);
    const baseline = new Set(loadOrphanBaseline());
    const newOrphans = orphans.filter(k => !baseline.has(k));
    if (newOrphans.length > 0) {
        console.error(`\n❌ FAIL: ${newOrphans.length} NEW orphan key(s) at outer TRANSLATIONS scope (not in baseline):\n`);
        for (const k of newOrphans) {
            const preview = String(TRANSLATIONS[k]).slice(0, 60).replace(/\n/g, ' ');
            console.error(`  • ${k}: ${JSON.stringify(preview)}`);
        }
        console.error('\nThese keys are siblings of locale blocks inside TRANSLATIONS — they will never resolve via i18n.t().');
        console.error('Fix: move each key INSIDE the intended locale object (e.g. `"de": { ... <here> }`), before its closing "},".');
        process.exit(1);
    }
    const fixed = Array.from(baseline).filter(k => !orphans.includes(k));
    if (fixed.length > 0) {
        console.log(`[i18n-check] ℹ  ${fixed.length} baseline orphan(s) were cleaned up — regenerate baseline via: node i18n-check.js --update-baseline`);
    }

    const htmlFiles = walk(SCAN_DIR, ['.html']);
    const jsFiles = walk(SCAN_DIR, ['.js']).filter(f => f !== I18N_FILE);

    const refs = [];
    for (const f of htmlFiles) refs.push(...extractKeysFromHtml(f, fs.readFileSync(f, 'utf8')));
    for (const f of jsFiles)   refs.push(...extractKeysFromJs(f, fs.readFileSync(f, 'utf8')));

    const missing = new Map();
    let htmlFallbackSkips = 0;
    for (const ref of refs) {
        if (isHtmlFallbackKey(ref.key)) { htmlFallbackSkips++; continue; }
        if (!enKeys.has(ref.key)) {
            if (!missing.has(ref.key)) missing.set(ref.key, new Set());
            missing.get(ref.key).add(path.relative(process.cwd(), ref.file));
        }
    }

    const totalRefs = refs.length;
    const uniqueRefs = new Set(refs.map(r => r.key));
    console.log(`[i18n-check] Scanned ${htmlFiles.length} HTML files + ${jsFiles.length} JS files under ${path.relative(process.cwd(), SCAN_DIR)}`);
    console.log(`[i18n-check] Found ${totalRefs} i18n references across ${uniqueRefs.size} unique keys`);
    console.log(`[i18n-check] EN dictionary has ${enKeys.size} keys`);
    if (htmlFallbackSkips > 0) {
        console.log(`[i18n-check] Skipped ${htmlFallbackSkips} [html]-prefixed refs (HTML content is the canonical source)`);
    }

    if (missing.size > 0) {
        console.error(`\n❌ FAIL: ${missing.size} key(s) referenced but missing from EN dictionary:\n`);
        for (const [key, files] of missing) {
            console.error(`  • ${key}`);
            for (const f of files) console.error(`      ${f}`);
        }
        console.error(`\nFix: add these keys to the \`"en": { ... }\` block in ${path.relative(process.cwd(), I18N_FILE)}.`);
        process.exit(1);
    }

    // Per-locale coverage (warn only).
    const langs = Object.keys(TRANSLATIONS)
        .filter(l => l !== 'en' && TRANSLATIONS[l] && typeof TRANSLATIONS[l] === 'object')
        .sort();
    console.log('\n[i18n-check] Per-locale coverage (vs EN):');
    const below = [];
    for (const lang of langs) {
        const count = Object.keys(TRANSLATIONS[lang] || {}).length;
        const pct = count / enKeys.size;
        const bar = '█'.repeat(Math.round(pct * 20)).padEnd(20, '·');
        const pctStr = (pct * 100).toFixed(1) + '%';
        console.log(`  ${lang.padEnd(8)} ${bar} ${count.toString().padStart(5)} / ${enKeys.size}  ${pctStr}`);
        if (pct < COVERAGE_WARN_THRESHOLD) below.push({ lang, pct });
    }
    if (below.length) {
        console.log(`\n[i18n-check] ⚠  ${below.length} locale(s) below ${Math.round(COVERAGE_WARN_THRESHOLD*100)}% coverage — users will see English fallback for gaps.`);
    }

    console.log('\n✅ [i18n-check] All referenced keys resolve in EN. No runtime "i18n not defined" risk.');
}

if (require.main === module) main();

module.exports = { findOrphanKeys, loadOrphanBaseline };
