# Push notifications: data model (APP-1238)

Opt-in pushes on the phone for four events, and the same events as a count on
the web tab. The agent's call under RUNBOOK § Decisions: one direction, easy to
change later (three owned tables, no migration of existing rows).

## Events

| Event | Who | When | Limit |
| --- | --- | --- | --- |
| `turn` | each account a card table, dice table or backgammon match waits on | 61 s after the move that made it their turn, if their seat has sent no heartbeat for a minute | once per game per 10 min |
| `roomJoin` | the host account of a lobby | someone takes a seat (not a watcher), host away a minute | once per room per 10 min |
| `invite` | the invited account | `friends.invite` | the invite's own limits |
| `friendRequest` | the asked account | a new request (not a repeat while one is outgoing) | — |

"Away" is server-side presence: `sessionParticipants.lastSeen`, kept by the open
game screen's heartbeat. That is also what keeps a push off the screen already
showing the game; the phone's notification handler hides any that slips
through for the open room.

## Tables

- `pushTokens` `{ userId, token, platform, locale, sessionId, updatedAt }`:
  one row per Expo push token (`by_token`), moved to whoever registers it last,
  newest 10 per account (`by_user`). `locale` is the phone's app language, so
  pushes are written per phone. `sessionId` is the Clerk session it was
  registered under: `releaseDevice` needs only the token and that session, so
  a phone that has already signed out can still take its token back.
- `pushSettings` `{ userId, turn?, roomJoin?, invite?, friendRequest?, updatedAt }`:
  absent means on. Read when an event happens, so a switch turned off stops the
  next push.
- `pushSends` `{ userId, sessionId, event, at }`: the last `turn` or `roomJoin`
  push per account and session, for the 10-minute limit. Rows older than a day
  are pruned on write.

All three are owned rows: `deleteMyData` and `purgeDeletedUser` delete them
(`lib/accountDeletion`), and the export includes settings, devices without the
token, and sends (`lib/accountExport`).

## Turn checks

A move schedules `push.checkTurn` with a stamp of the game state (a table's
`version`, a board's `updatedAt`). A check whose stamp no longer matches does
nothing: a later move scheduled its own. A waited-on player still present is
checked again when their heartbeat would lapse, for up to 6 hours.

## Delivery

`push.sendPush` posts to Expo's push API in chunks of 100, retries a failed
batch after 30 s, 2 min and 8 min, forgets a token Expo calls
`DeviceNotRegistered`, and reads receipts after 15 minutes.

## Web

`friends.attention` counts turns, joined lobbies the player hosts, open
invites and incoming requests; `AttentionBadge` puts the total on the tab title
and favicon. No web push.
