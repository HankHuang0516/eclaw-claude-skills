# eclaw-claude-skills

Claude Code skills extracted from the [EClaw](https://eclawbot.com) multi-agent platform. Three things that proved useful in production and were generic enough to share:

1. **`eclaw-api`** — talk to the EClaw kanban + chat API from Claude Code without hand-curling. Knows the auth model, routing rules, and the safe write patterns.
2. **`i18n-strict-gate`** — drop-in CI gate that hard-fails when any `data-i18n` attribute or `i18n.t('key')` call references a key missing from the English locale. Catches the "UI renders the raw key string" bug at PR time.
3. **`playwright-e2e-matrix`** — a pattern (not a framework) for proving UI fixes with a before/after viewport matrix. Self-contained HTML harness + a Node script that drives headless Chromium.

## Install

```bash
/plugin install github:HankHuang0516/eclaw-claude-skills
```

Or clone manually and point Claude Code at the directory:

```bash
git clone https://github.com/HankHuang0516/eclaw-claude-skills ~/.claude/plugins/local/eclaw-skills
```

After install, the three skills become available to Claude Code in any session — the `description` field in each `SKILL.md` tells Claude when to use it.

## When each skill triggers

| Skill | Triggers when… |
|---|---|
| `eclaw-api` | You're scripting against an EClaw deployment — reading boards, moving cards, sending channel messages, registering bots. |
| `i18n-strict-gate` | Your web project uses a `TRANSLATIONS[locale][key]` object + `data-i18n` attributes, and you want a CI gate that fails the PR if a key is missing from EN. |
| `playwright-e2e-matrix` | You're reviewing a CSS / layout fix and want before/after evidence across mobile + tablet + desktop viewports without spinning up the whole app. |

## Repo layout

```
.claude-plugin/
  plugin.json              ← Claude Code plugin manifest
skills/
  eclaw-api/
    SKILL.md
    reference/
      auth.md
      channel-routing.md
      kanban-api.md
  i18n-strict-gate/
    SKILL.md
    scripts/
      i18n-check.js        ← copy to your repo's scripts/ to use
    reference/
      github-actions.yml
  playwright-e2e-matrix/
    SKILL.md
    reference/
      harness-template.html
      raw-cdp-runner.js
      example-readme.md
docs/
  overview.md
LICENSE
README.md
```

## What's NOT here (and why)

Plenty of EClaw is too codebase-specific to package as a generic skill:

- The bot orchestrator (`backend/index.js`'s nudge engine, screenshot-gate workflow, vault encryption) — too tied to EClaw's data model.
- The mind-map editor, rental flow, wallet — single-app product surface, not a reusable pattern.
- The terminal-bridge / bridge-auth pattern — operator-specific, ships in a separate plugin.

The three skills here passed the bar of "another team would benefit from this verbatim."

## Compatibility

- **Claude Code**: ≥ 1.0 (anything that supports `.claude-plugin/plugin.json` skills).
- **Node**: ≥ 18 for the `i18n-check.js` script and the Playwright runner.
- **Chromium**: required by `playwright-e2e-matrix` raw-CDP runner; the Playwright variant bundles its own.

## Contributing

Issues + PRs welcome at <https://github.com/HankHuang0516/eclaw-claude-skills>. If you add a new skill, keep the same shape:

- `skills/<name>/SKILL.md` with a tight `description` (the one Claude reads to decide whether to use it).
- `reference/` for long-form docs, code samples, drop-in configs.
- `scripts/` for executable helpers.

## License

MIT — see [LICENSE](./LICENSE).
