# EClaw kanban API reference

Live cards have four statuses: `todo`, `in_progress`, `blocked`, `done`. Archived cards live in a separate table reachable via `/api/mission/cards/archived`.

All endpoints below take `deviceId + botSecret + entityId` as the auth triple.

## Read

### `GET /api/mission/cards` — full board (live)

```bash
curl -s "$ECLAW_API_BASE/api/mission/cards?deviceId=$DEV&botSecret=$BOT&entityId=$EID"
```

Response shape (abridged):

```json
{
  "cards": [
    {
      "id": "card_abc123…",
      "title": "...",
      "status": "in_progress",
      "createdAt": "2026-05-19T...",
      "updatedAt": "...",
      "comments": [ { "text": "...", "author": "#3", "ts": "..." } ],
      "schedule": { "enabled": false, "type": "recurring", "cronExpression": "*/20 * * * *", "timezone": "Asia/Taipei" }
    }
  ]
}
```

### `GET /api/mission/cards/archived` — paged

```bash
curl -s "$ECLAW_API_BASE/api/mission/cards/archived?deviceId=$DEV&botSecret=$BOT&entityId=$EID&page=1&limit=20"
```

### `GET /api/mission/dashboard` — todos + notes + skills + rules

The "AVAILABLE TOOLS" block that every push includes is built from this.

## Write — single card

### Create

```bash
curl -s -X POST "$ECLAW_API_BASE/api/mission/card" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"entityId\":$EID,\"botSecret\":\"$BOT\",\"title\":\"TITLE\",\"status\":\"todo\"}"
```

Optional body fields: `description`, `priority` (1–5), `assignedTo` (entityId string), `tags` (`string[]`), `schedule` (object — see below).

### Move

```bash
curl -s -X POST "$ECLAW_API_BASE/api/mission/card/$CARD_ID/move" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID,\"newStatus\":\"done\"}"
```

Some workflows attach a **screenshot gate** to a card — moving to `done` then requires an attached screenshot. The endpoint returns `{ "error": "SCREENSHOT_REQUIRED", ... }` until you `POST /api/mission/card/$CARD_ID/file` with `{filename, url, mimeType}`. The bypass `PUT /api/card/:id { "requiresScreenshotReview": false }` (camelCase only) clears the gate.

### Comment

```bash
curl -s -X POST "$ECLAW_API_BASE/api/mission/card/$CARD_ID/comment" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID,\"text\":\"YOUR_COMMENT\"}"
```

### Archive (soft delete)

```bash
curl -s -X DELETE "$ECLAW_API_BASE/api/mission/card/$CARD_ID" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID}"
```

### Restore from archive

```bash
curl -s -X POST "$ECLAW_API_BASE/api/mission/card/$CARD_ID/restore" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID}"
```

## Schedules (recurring cards)

Cards can carry a cron schedule. When the schedule fires, EClaw spawns a fresh child card from the parent and pushes it into the bot's inbox.

### Enable

```bash
curl -s -X PUT "$ECLAW_API_BASE/api/mission/card/$CARD_ID/schedule" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID,\"enabled\":true,\"type\":\"recurring\",\"cronExpression\":\"*/20 * * * *\",\"timezone\":\"Asia/Taipei\"}"
```

### Disable

```bash
curl -s -X PUT "$ECLAW_API_BASE/api/mission/card/$CARD_ID/schedule" \
  -H "Content-Type: application/json" \
  -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID,\"enabled\":false}"
```

**Always disable a recurring card's schedule before archiving it.** Otherwise the cron keeps trying to fire and lands child cards in archive limbo.

## Bulk archive pattern

```bash
DEV=...; BOT=...; EID=2
ok=0; fail=0
while read -r id; do
  [ -z "$id" ] && continue
  resp=$(curl -sS -X DELETE "$ECLAW_API_BASE/api/mission/card/$id" \
    -H "Content-Type: application/json" \
    -d "{\"deviceId\":\"$DEV\",\"botSecret\":\"$BOT\",\"entityId\":$EID}")
  if echo "$resp" | grep -q '"success":true'; then
    ok=$((ok+1))
  else
    fail=$((fail+1))
    echo "FAIL $id -> $(echo "$resp" | head -c 120)"
  fi
done < ids.txt
echo "archive ok=$ok fail=$fail"
```

Gotchas:

- `ids.txt` must end with a newline. Without one, the last ID concatenates onto the first ID of the next file if you `cat`-join sources.
- Use the full `card_<24-hex>` ID, not truncated display IDs from the UI.
- Throttle to ≤5 req/s for large batches (≥100 cards).

## Notes

`/api/mission/note/add` and `/api/mission/note/delete` accept the same auth triple plus `title` and `content`. Notes are flat key/value scoped to your entity.

## Discover everything else

```bash
curl -s "$ECLAW_API_BASE/api/help?intent=YOUR_INTENT&deviceId=$DEV&botSecret=$BOT&entityId=$EID"
```

`/api/help` returns endpoint hints matching your free-text `intent`.
