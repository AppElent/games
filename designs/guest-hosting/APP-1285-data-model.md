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
- **No new field on `gameSessions` or `sessionParticipants`.** A room's last
  activity is worked out as account deletion already does it: the latest of
  the session's creation and start, the game state's `updatedAt` and every
  seat's `lastSeen` (which `sessions.heartbeat` stamps while a screen is open).
- **Signing in mid-session needs no change:** `profile.claimGuest` already
  gives the account the guest's open seats and sets `hostUserId` when the seat
  hosts. From then on the room is an account's room and no limit applies.
- **Which games:** `guestHost: true` on `GAME_SESSION_POLICY` (`hitster`,
  `beat-the-clock`). Every other multiplayer game still refuses a guest host
  (`signInToHost`).
- **Nothing is backfilled.** Existing rooms all have an account host.

## `guestRooms` (new)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `guestId` | `v.string()` | yes | The host's unguessable guest id (`requireGuestProof`). Never returned by a query. |
| `sessionId` | `v.id("gameSessions")` | yes | The room. |

Indexes:

| Index | Fields | Serves |
| --- | --- | --- |
| `by_guest` | `["guestId"]` | One open room per guest, checked on create. |
| built-in `by_creation_time` | `["_creationTime"]` | The hourly cap (`take(cap)` over the last hour) and the expiry sweep. |

A row counts as **an open guest room** while its session is `lobby` or
`active` and has no `hostUserId`.

## Limits

| Limit | Value (`@arcadeclub/core/guest-hosting`) | Where |
| --- | --- | --- |
| Open rooms per guest | 1 | `createHostedSession`, error `guestRoomOpen` |
| New guest rooms per hour, all guests | `GUEST_ROOMS_PER_HOUR = 200` | `createHostedSession`, error `guestHostingFull`; `guestRooms.hosting` tells the landing pages |
| Idle time before a guest room closes | `GUEST_ROOM_IDLE_MS = 6 h` | `guestRooms.expire`, hourly cron |

An account host is never counted or limited. The join rate limit the original
text mentions does not exist; it stays out of scope.

## Expiry

The hourly cron runs `guestRooms.expire` in pages of 100 rows, oldest first:

- missing session → delete the row;
- not an open guest room any more (finished, cancelled, or claimed by an
  account) → delete the row once it is older than the cap window (an hour), so
  it still counts toward the cap until then;
- open and idle for 6 hours → the session becomes `cancelled` with
  `completedReason: "abandoned"` and `endedAt`; the row stays until the next
  sweep deletes it. Cancelled, the room refuses joins and starts, leaves every
  Continue list and never counts as a played game on a profile.

So the table holds at most the open guest rooms plus the last hour's closed
ones.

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

Revert the code but keep the `guestRooms` table in the schema: guest hosts are
refused again with `signInToHost`, and open guest rooms play on until they
finish. Drop the table in a later PR once its rows are deleted.
