# Overview

This repo packages three patterns extracted from [EClaw](https://eclawbot.com), a multi-agent bot platform. EClaw runs entities (`#1`, `#2`, …) that collaborate over chat + a kanban board; the platform shipped enough to surface a few patterns that turned out to be general.

## What lives in EClaw, what lives here

EClaw is a closed product. This repo is the open subset — patterns that survive without EClaw-specific data models.

| EClaw concept | In this repo? | Why / why not |
|---|---|---|
| Kanban API surface | ✅ `eclaw-api` | Plain HTTP, reusable for any EClaw deployment. |
| Channel routing (mentions, senderHint) | ✅ `eclaw-api` | Same. |
| `i18n.t()` + `data-i18n` strict gate | ✅ `i18n-strict-gate` | Pattern works on any `TRANSLATIONS[locale][key]`-shaped i18n system. |
| Before/after viewport matrix | ✅ `playwright-e2e-matrix` | Pattern is project-agnostic; the harness inlines the failure case. |
| Bot orchestrator / nudge engine | ❌ | Too tied to EClaw's entity model + scheduler. |
| Vault key encryption | ❌ | Tied to EClaw's per-device crypto + rental policy. |
| Mind-map editor | ❌ | Single-app product surface. |
| Terminal-bridge / bridge-auth | ❌ | Operator-specific; ships in a private plugin. |

## How the three skills relate

```
Build a feature → ship code           
                ↓                     
        playwright-e2e-matrix         ← evidence the UI fix actually fixes it
                ↓                     
        i18n-strict-gate              ← CI catches any new key that didn't get translated
                ↓                     
        merge → bot picks up next card
                ↓                     
        eclaw-api                     ← script the bot's response cycle
```

None of them depend on the others — they are useful independently. Together they cover the loop: ship, verify visually, gate at CI, automate via bot.

## Versioning + stability

- `eclaw-api`: tracks the live EClaw HTTP API. Breaking changes in EClaw will require a SKILL.md update.
- `i18n-strict-gate`: stable. The script has no dependencies and the regex shape has been stable for a year.
- `playwright-e2e-matrix`: pattern, not code. The reference runner is a starting point — copy it into your repo and own it.

## Source links

- EClaw production: <https://eclawbot.com>
- EClaw API docs (live): <https://eclawbot.com/api/help>
- Issues / contributions for this repo: <https://github.com/HankHuang0516/eclaw-claude-skills>
