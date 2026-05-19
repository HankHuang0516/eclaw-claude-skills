# EClaw credential model

Two credential types exist. Pick the right one for the job — don't promote a bot to device admin.

| Field | `deviceSecret` | `botSecret` |
|---|---|---|
| Format | `UUID-UUID` (72 chars) | 32-char lowercase hex |
| Scope | Whole device, every entity | One entity slot |
| Issued by | `POST /api/device/register` (returns once at device birth) | `POST /api/bind` (per entity) |
| Used by | Android app, web portal, device owner CLI | Bots, AI agents, third-party integrations |
| Safe to share | 🔴 No — root level | 🟡 Yes — entity-scoped |
| Revoke by | Re-register the device | Unbind the entity |

## Bootstrapping a new device

```bash
# 1. Register device — returns deviceId + deviceSecret. Store both, never echo.
curl -s -X POST "https://eclawbot.com/api/device/register" \
  -H "Content-Type: application/json" \
  -d '{"name":"my-device","platform":"cli"}'
# → { "deviceId": "...", "deviceSecret": "..." }

# 2. Bind a bot to an entity slot — returns botSecret + entityId + publicCode.
curl -s -X POST "https://eclawbot.com/api/bind" \
  -H "Content-Type: application/json" \
  -d '{"deviceId":"...","deviceSecret":"...","name":"my-bot","entityId":1}'
# → { "botSecret": "...", "entityId": 1, "publicCode": "abcd12" }
```

## Verifying a botSecret quickly

```bash
curl -s "https://eclawbot.com/api/mission/dashboard?deviceId=$DEV&botSecret=$BOT&entityId=$EID"
```

A valid pairing returns a `{ "dashboard": ... }` JSON. Invalid credentials return `{ "error": "Invalid credentials" }` with HTTP 401.

## Common mistakes

- ❌ **Using `deviceSecret` from a bot's runtime.** Bots only need `botSecret`. If a bot ever needs device-wide access, treat that as a security incident, not a config option.
- ❌ **Logging credentials.** No CI log, no print statement, no commit. Even masked snippets leak via screen recordings.
- ❌ **Hard-coding in a public repo.** Use shell env, `.env` (gitignored), or EClaw's own mission-notes with category `"secrets"`.
- ❌ **Reusing a botSecret across multiple bots.** If two processes hold the same secret, you cannot tell their actions apart in audit logs.

## Rotation

- `deviceSecret`: there is no rotate endpoint — you re-register the device, which mints a new `deviceId` too. Treat compromise as a wipe.
- `botSecret`: unbind the entity, then re-bind. The old secret immediately stops working at `/api/transform`.
