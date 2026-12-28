# Guest hosting: data model (APP-1285)

A guest (no account) can host a Beat the Clock or Music Timeline room, within
limits that keep abuse down. It extends [convex/schema.ts](../../convex/schema.ts).
Settled by the owner under RUNBOOK § Decisions; Eric sees it on the merge card,
which carries the `access` reason because guests get to do something they could
not before. Build to this file and record every deviation here.

## Summary

- **One new table, `guestRooms`:** one row per room a guest opened as host. It
  answers "does this guest already have an open room?" and "how many guest
  rooms opened in the last hour?" without reading `gameSessions` or exposing
  the guest id on it.
- **No new field on `gameSessions` or `sessionParticipants`; one new index**,
  `sessionParticipants.by_session_last_seen`. A room's last activity is worked
  out as account deletion already does it: the latest of the session's
  creation and start, the game state's `updatedAt` and the seats' `lastSeen`
  (which `sessions.heartbeat` stamps while a screen is open). The index gives
  the sweep the seat seen last in one read, however crowded the room.
- **Signing in mid-session:** `profile.claimGuest` gives the account the
  guest's open seats and sets `hostUserId` when the seat hosts. From then on
  the host seat has an account and no limit applies. When the account already
  sits in the room, the claim skips that seat (nothing counts twice) but moves
  hosting to the account's own seat, as a handover does; the guest's seat
  plays on as a player (APP-2218). This holds in every game, not only the two
  a guest can open: a Live Quiz handed to a signed-out player who then signs
  in with an account already seated there moves to that account's seat too,
  which is what the player means by signing in. A removed account seat
  (`kickedAt`) never takes over.
- **Which games:** `guestHost: true` on `GAME_SESSION_POLICY` (`hitster`,
  `beat-the-clock`). Every other multiplayer game still refuses a guest host
  (`signInToHost`).
- **One backfill:** the migration `trackHandedGuestRooms` gives an open room
  handed to a guest before this shipped its `opened: false` row (APP-2218,
  see Expiry).

## `guestRooms` (new)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `guestId` | `v.string()` | yes | The host's unguessable guest id (`requireGuestProof`). Never returned by a query. |
| `sessionId` | `v.id("gameSessions")` | yes | The room. |
| `opened` | `v.boolean()` | yes | True when a guest opened the room, which the hourly cap counts; false when the room was handed to a guest or reopened with Play again, tracked only so it idles out. |

Indexes:

| Index | Fields | Serves |
| --- | --- | --- |
| `by_guest_session` | `["guestId", "sessionId"]` | The guest's open room (the one-room check, `guestRooms.openRoom`) and whether a room already has its guest's row. |
| `by_opened` | `["opened"]` (+ `_creationTime`) | The hourly cap: `take(cap)` over the last hour's opened rooms. |
| built-in `by_creation_time` | `["_creationTime"]` | The expiry sweep. |

A room is **an open guest room** while its session is `lobby` or `active`,
its game sets `guestHost`, and its host seat is a guest's seat without an
account. The host seat decides, not `hostUserId`, so a host transfer moves the
limit with it. The one-room check reads the guest's `guestRooms` rows, each
checked against its session, so a row left from a closed or claimed room never
blocks. A guest holds at most `GUEST_ROWS_MAX` (100) rows: a new one past it
is refused with `guestHostingFull` until the sweep deletes old ones an hour
after their rooms closed. Only a script handing rooms to one guest over and
over reaches the bound. Every way to become a guest host writes a row, and
the backfill writes one for rooms from before. Until the backfill has reached
a deployment's old rooms, the check also reads the guest's seats from before
guest hosting shipped (`UNTRACKED_SEATS_BEFORE`, newest 500) for a room
hosted without a row; that fallback goes with the migration. Each read is
bounded, and a read that stops before it can rule out an open room (more
than 100 rows, or 500 old seats) refuses hosting with `guestHostingFull`
rather than allowing a second room.

Every way a guest can become a room's host keeps a row (`trackGuestHost`):

- `createHostedSession` checks both limits, then inserts the row.
- `sessions.transferHost` to a guest, and Play again (`reopenSession`), insert
  a row (`opened: false`) when the room has none. They refuse with
  `guestRoomOpen` when that guest already hosts another open room. The room
  is not new, so the cap neither refuses nor counts it.
- Handing hosting of another game (Live Quiz, say) to a signed-out player
  stays as it was before this change: no limit, no row. Only creating a room
  is new for guests.
- The legacy `sessions.create` refuses a guest unless the game itself is solo.

A room the sweep closed is `cancelled`; every Beat the Clock and Music
Timeline move refuses it (`requireNotCancelled`, error `gameCancelled`), and
the Beat the Clock turn timer stops on it.

## Limits

| Limit | Value (`@arcadeclub/core/guest-hosting`) | Where |
| --- | --- | --- |
| Open rooms per guest | 1 | `createHostedSession`, error `guestRoomOpen` |
| New guest rooms per hour, all guests | `GUEST_ROOMS_PER_HOUR = 200` | `createHostedSession`, error `guestHostingFull`; `guestRooms.hosting` tells the landing pages |
| Idle time before a guest room closes | `GUEST_ROOM_IDLE_MS = 6 h` | `guestRooms.expire`, hourly cron |

An account host is never counted or limited. A guest refused by either limit
is offered "Back to your room" (`guestRooms.openRoom`, for `guestRoomOpen`)
and sign-in instead of a retry (APP-2218).

## Joining

There is no join limit, and the "existing join rate limit" the original text
mentions never existed (checked for APP-2218):

- Joining again as the same account or guest id returns the same row
  (`admitParticipant` reclaims it, `convex/sessions.test.ts` "reclaims a
  guest's row"), so a repeated join adds nothing.
- Each new guest id adds a seat. Seats per room have no cap and joins no rate
  limit. A room code is 6 characters from a 32-letter alphabet (about a
  billion codes), and a cancelled or finished room refuses joins.
- The host's defences are the lock (`roomLocked`) and removing a player, who
  cannot rejoin (`removedByHost`).

Guest hosting adds no join path: anyone could already join any room as a
guest. More throttling is not warranted for this change. The one cheap guard
worth adding is a cap on seats per room, so a script with fresh guest ids
cannot grow a room until its reads fail; it is filed separately as leftover
work, not part of the hosting limits.

## Expiry

The hourly cron runs `guestRooms.expire` in pages of 10 rows, oldest first,
reading one seat per room (the one seen last), so a page stays far below the
transaction read limit. Each page schedules the next before it works:

- missing session, or not an open guest room any more (finished, cancelled,
  claimed by an account, handed to someone else) → delete the row once it is
  older than the cap window (an hour), so it still counts toward the cap until
  then. A room deleted with its account so never gives a cap slot back early;
- open and idle for 6 hours → the session becomes `cancelled` with
  `completedReason: "abandoned"` and `endedAt`; the row stays until the next
  sweep deletes it. Cancelled, the room refuses joins and starts, leaves every
  Continue list and never counts as a played game on a profile.

So the table holds at most the open guest rooms plus the last hour's closed
ones. A room handed to a guest before this shipped had no row. The
`@convex-dev/migrations` migration `trackHandedGuestRooms` in
`convex/migrations.ts` (APP-2218) walks `gameSessions` and gives each such
open room an `opened: false` row, so it counts once toward its guest's one
room, never toward the cap, and the sweep closes it after six idle hours like
any other. The deploy runs it (Run migrations in `convex-dev.yml` and
`deploy-target.yml`, staging and production each), and a second run changes
nothing. It is removed from the series once every deployment's run shows it
`success`.

## The landing pages at the cap

`guestRooms.hosting` (public, no arguments) returns `{ fullUntil: number | null }`:
null while guests can host; at the cap, the time the oldest of the last hour's
rooms leaves the window. Clients compare it with their own clock, so the page
reopens guest hosting on time without the query rerunning. Signed out, the
landing page then shows "Sign in to host right now" in place of "Host a room",
and the room settings page shows its sign-in prompt.

## Account deletion and export

`guestRooms` holds a guest id, never an account id, so both registries list it
as `excluded`, with that reason. A claimed room is the account's through its
seat and `hostUserId`, which deletion and export already cover; its leftover
`guestRooms` row is deleted by the sweep within the hour after the claim.

## Way back

Revert the code but keep the `guestRooms` table in the schema and keep
`guestRooms.hosting` as a query that always returns `{ fullUntil: null }`, so
web pages and phone builds already out keep working: guest hosts are refused
again with `signInToHost`, and open guest rooms play on until they finish.
Keep `requireNotCancelled` in the Beat the Clock and Music Timeline moves and
the turn timer's cancelled check too: without them a room the sweep closed
mid-game could take a final move that overwrites `abandoned` with `finished`.
Keep `guestRooms.openRoom` too, returning null, since phone builds call it
from the limit error, and keep the migrations component with an empty series
so the deploy's Run migrations step still finds `status`. Drop the table and
the queries in a later PR, once its rows are deleted and no supported phone
build calls them.
