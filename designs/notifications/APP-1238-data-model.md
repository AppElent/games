# Push notifications: data model (APP-1238)

Opt-in pushes on the phone for four events, and the same events as a count on
the web tab. The agent's call under RUNBOOK § Decisions: one direction, easy to
change later (three owned tables, no migration of existing rows).

## Events

| Event | Who | When | Limit |
| --- | --- | --- | --- |
| `turn` | each account a card table, dice table or backgammon match waits on | 61 s after the move that made it their turn, if their seat has sent no heartbeat for a minute | once per game per 10 min |
| `roomJoin` | the host account of a lobby | someone takes a seat (not a watcher), once the host has been gone from the room 30 s (APP-2326) | once per room per 10 min |
| `invite` | the invited account | `friends.invite` | the invite's own limits |
| `friendRequest` | the asked account | a new request (not a repeat while one is outgoing) | — |

"Away" is server-side presence: `sessionParticipants.lastSeen`, kept by the open
game screen's heartbeat. That is also what keeps a push off the screen already
showing the game; the phone's notification handler hides any that slips
through for the open room.

## Tables

- `pushTokens` `{ userId, token, platform, locale, releaseKey, sessionId?, updatedAt }`:
  one row per Expo push token (`by_token`), moved to whoever registers it last,
  newest 10 per account (`by_user`). `locale` is the phone's app language, so
  pushes are written per phone. `registerDevice` takes the account the phone
  means (`requireExpectedUserId`, so a call held through a reconnect fails
  instead of landing on another account) and hands back its `releaseKey`, the
  same while the account keeps the phone (so a lost response does no harm) and
  new when the phone comes from another account:
  `releaseDevice` needs only the token and that key, so a phone that has
  already signed out can still take its token back, and a registration made
  since keeps its own. `sessionId` (APP-2328) is the Clerk session the phone
  registered under: Clerk's `session.ended`, `session.removed` and
  `session.revoked` webhooks delete that session's rows, and every row of the
  account without one (from builds before it) (`push.forgetSession`). The
  session then stays closed to `registerDevice` for five minutes
  (`pushEndedSessions`, APP-2347), so a phone whose last token outlives the
  webhook cannot register under it again.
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
nothing: a later move scheduled its own. Only a player with the turn switch on
and a phone, in a game with another person seated (never against bots alone),
is checked; one still present is checked again when their heartbeat would
lapse, for up to 6 hours. A room-join push goes when someone starts to play
(a table seat, a duel's other side, a lobby player, a watcher sitting down),
never for a watcher. A host already gone 30 s (one heartbeat missed,
`PUSH_ROOM_AWAY_MS`) hears now. For a host still there, `checkRoomJoin` runs at
the moment they would count as gone and pushes then, unless their screen sent a
heartbeat after the join (they saw who came; the phone skips a heartbeat
whose timer fires in the background), the room is over, someone else hosts it
now or the newcomer was removed (APP-2326). An invite push names the invited
account (`target.userId`): a tap joins the room straight away only when the
phone is signed in as that account.

## Delivery

A queued push holds the token's row id, the account, the switch and, for a turn,
the turn's stamp and seat, never the token. Before every try `push.sendPush`
checks again (`stillDeliverable`): the row is still this account's, the switch
still on, the turn still the same one with the player still away. So a
sign-out, an account deletion, a phone that changed hands or a turn already
played stops a push still waiting. It posts to Expo's push API in chunks of
100, retries a failed batch after 30 s, 2 min and 5 min (a turn push a retry
delivers restarts its game's 10-minute limit, `markTurnsSent`), forgets a token
Expo calls `DeviceNotRegistered`, and reads receipts after 15 minutes.

## Web

`friends.attention` counts turns (the same waiting seats as the turn push, so a
double counts for the player who must answer it, and a game against bots
alone counts for nobody), joined lobbies the player hosts, open
invites and incoming requests; `AttentionBadge` puts the total on the tab title
and favicon. No web push.
