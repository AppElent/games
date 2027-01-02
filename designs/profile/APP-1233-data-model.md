# Profile and friends: data model (APP-1233)

Written for the approved [profile and My games study](profile_final.md), the
[24 avatars](../art/contact-sheet_final.md) and the room's identity card in the
[phone room](../party-night/phone-room_final.md). It extends
[convex/schema.ts](../../convex/schema.ts). Settled by the owner under RUNBOOK
§ Decisions (no direction here is both equally good and hard to change later);
Eric sees it in the merge card of each PR. Build to this file and record every
deviation here.

The issue ships in two PRs. Part 1 (profile) is built; part 2 (friends) is the
draft its PR builds to.

## Summary

- **Part 1, one new table, `playerProfiles`:** a player's chosen avatar motif and
  hue, for an account (`userId`) or a guest (`guestId`). A guest's choice lives
  here only, on phone and web alike, so other players see it at the table.
- **Part 1, two new optional fields on `sessionParticipants`, `avatar` and `hue`:**
  a copy of the profile taken when the seat is made, and refreshed in the
  player's open games when they change it. Every room, table and results screen
  already reads participant rows, so no read has to join another table.
- **Part 1, a new index `sessionParticipants.by_guest`:** finds a guest's seats
  when they sign in (the claim) or change their avatar.
- **Part 1, a new index `sessionParticipants.by_session_user`:** tells the claim
  whether the account already sits in a game without reading its whole room.
- **Part 1, a new optional field `sudokuStates.guestDaily`:** the date of the daily
  a guest started a web board as, so the claim leaves that board to the daily's
  own transfer and never gives the account two boards of one day.
- **Part 1, a new optional field `beatTheClockStates.played`:** who played the
  game, also when they left during it, so the profile neither drops them nor
  counts who only left the lobby.
- **Part 1, a new optional field `liveQuizStates.players`:** who answered, set as
  the quiz ends, so the profile reads a quiz's players in one go.
- **Stats and recent games are derived, not stored:** one query reads the
  account's latest 1,000 seats, their sessions and, for a finished Sudoku, table
  or Music Timeline game, its state row, then the shared `buildProfileStats` in `packages/core` turns them into
  the same numbers on phone and web.
- **Nothing is backfilled.** A row without `avatar` shows the player's initial on
  a hue from their name (`hueFor`), as the approved study draws it.
- **Part 2** adds friend links, blocks, room invites and a rate-limit log, plus a
  friend code and the "Share my daily times" switch on `playerProfiles`.

## Part 1 tables

### `playerProfiles` (new)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `userId` | `v.optional(v.string())` | one of the two | The Clerk user id (auth subject), as `sessionParticipants.userId`. |
| `guestId` | `v.optional(v.string())` | one of the two | A guest's unguessable device id (`isUnguessableGuestId`), the same proof that holds their seats. Never returned by a query. |
| `avatar` | `literals(AVATAR_MOTIFS)` optional | no | One of the 24 motifs (`cat` … `pawn`). Absent: the initial. |
| `hue` | `literals(PLAYER_HUES)` optional | no | One of the six catalog hues. Absent: `hueFor(displayName)`. |
| `updatedAt` | `v.number()` | yes | |

Indexes:

| Index | Fields | Serves |
| --- | --- | --- |
| `by_user` | `["userId"]` | The account's profile (Profile, My games, stamping a new seat), export and deletion. |
| `by_guest` | `["guestId"]` | A guest's profile; the claim moves it to the account. |

A row has exactly one of `userId` and `guestId`. Two functions write it:
`profile.save` upserts by the one it has, and `profile.claimGuest` moves a
guest's row to the account (insert or patch) and deletes the guest's row.

### `sessionParticipants` (changed)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `avatar` **(new)** | `literals(AVATAR_MOTIFS)` optional | no | Copied from the player's profile when the seat is made (`insertParticipant`), and by `profile.save` into their seats in open sessions. Absent: the initial. |
| `hue` **(new)** | `literals(PLAYER_HUES)` optional | no | Same rule. |

New index `by_guest` on `["guestId"]`, and `by_session_user` on
`["sessionId", "userId"]` for the claim's one-seat-per-game check. New account rows never carry a guest id
(`insertParticipant` drops it). Older rows may hold both; they are the account's,
so the guest's avatar save and the claim's daily marking pass them by
(`isGuestRowOf`).

### `sudokuStates` (changed)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `guestDaily` **(new)** | `v.optional(v.string())` | no | The daily (YYYY-MM-DD) a guest started this board as, set by `sudoku.create` when the date's stocked givens match, or by the claim for a board the browser lists as a daily. Absent on an account's daily, a replay and any other puzzle. |

### `beatTheClockStates` (changed)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `played` **(new)** | `v.optional(v.array(v.string()))` | no | Who played this game: the teams at its start and who joined during it, kept when they leave, emptied in the lobby before the next game. Absent on games stored before it; the profile then counts the teams at the end. |

### `liveQuizStates` (changed)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `players` **(new)** | `v.optional(v.array(v.id("sessionParticipants")))` | no | Who answered, in join order, leaving out who the host removed during the quiz; set by `quiz.advancePhase` as it ends, with the winners from the same answers. Absent on quizzes from before it; `finishedQuizOutcome` then counts who held a player's seat and the stored winners, less who the host removed during the quiz, without reading answers, so a profile of many quizzes stays within Convex's limits. Such a quiz whose only winner was removed names nobody. |

## Relations

```mermaid
erDiagram
  playerProfiles ||--o{ sessionParticipants : "copied into (by userId or guestId)"
  gameSessions ||--o{ sessionParticipants : "seats"
  gameSessions ||--o| sudokuStates : "best Sudoku time"
  gameSessions ||--o| cardGameStates : "best Yatzy score"
  sudokuDailyResults }o--|| playerProfiles : "best daily streak (by userId)"
```

## Flow and rules (part 1)

1. **Read the profile (public query `profile.get`):** a signed-in caller gets their
   account's profile; a guest passes `guestId`. Returns `{ avatar, hue }` or nulls.
2. **Save (public mutation `profile.save`):** takes `avatar` and `hue`, both
   checked against the lists, plus `guestId` for a guest or `expectedSubject` for an
   account (refuses another account with `accountChanged`, as the daily merge does,
   and a guest's save that arrives signed in, which the Convex client resends after
   sign-in).
   It upserts the profile, then copies both into the player's seats in sessions still
   in the lobby or active, from their latest 50 seats. Other players see it at once
   through their existing subscriptions.
3. **New seat:** `insertParticipant` reads the profile of the account, or of the
   guest id, and copies it into the row. No create or join call changes.
4. **Stats (public query `profile.overview`, signed in):** reads the account's
   latest 1,000 seats (`by_user`, newest first) and their sessions. Only a
   completed session reads more: its lineup where the state keeps one (a card or
   dice table's `cardGameStates` seats, computers among them; a duel's two seat
   columns, whatever role the row kept; Music Timeline's and legacy Bluff Dice's
   `turnOrder`, a co-op team's `coopResult` counting for all of it; Beat the
   Clock's new `played` list, the teams at the start and who joined during the
   game, kept when they leave and emptied for the next game, or for a game stored
   before it, the teams at the end), the `sudokuStates` row of a Sudoku (solved
   time and difficulty), and the Yatzy total from the lineup's table through the
   dice engine's view; then the best daily streak from
   `sudokuDailyResults.by_user_streak`. A lineup says who played. A live quiz's
   lineup is who answered (`finishedQuizOutcome`: the stored `players`; an older
   quiz counts who held a player's seat, reading no answers), so handing the
   hosting over during the quiz keeps its history, and a finished quiz's hosting no longer moves (its
   host screen hides the action). Without a lineup, `seatPlayed` leaves out watchers and,
   in Signal Words, who is on no team (whatever role the row kept, as a watcher
   who picks a team is now made a player). Seats the host removed during the game
   (`removedBefore`) are left out of the stats, and out of everyone's recent
   players; a removal after the end changes no result, and a second removal keeps
   the first time. The quiz names its winners from the same players, and its
   bundle leaves out a removed player's answers and carries the same players and
   winners, so the host screen, its scoreboard, the results and the profile agree. The quiz's host,
   who answered nothing, still gets a recent game, marked "Hosted", so its report
   stays one tap away. `buildProfileStats` returns: games played, wins, played
   most, per game played / won, best Sudoku time per difficulty, best Yatzy score.
   Recent games are the 20 latest finished, with the other players' names and
   avatars: the same players. A guest
   gets nothing but their avatar: My games and Profile ask them to sign in.
5. **Results (public query `profile.results`):** the same roster for one finished
   game, with who won by seat, so both results screens list the computer at a
   table and mark who won, unranked: only the quiz ranks, by its scores, for who
   answered. Null while the game is on, also when a rematch reopened it: both
   screens then say it is being played again.
6. **Claim at sign-in (public mutation `profile.claimGuest`):** takes
   `expectedSubject` and the device's `guestId` (refused unless unguessable). In
   batches of 100 it gives the account every seat of that guest id: sets `userId`,
   clears `guestId`, and sets the session's `hostUserId` when the seat hosts, also
   when hosting was handed to the guest. A seat
   in a session where the account already has a seat stays a guest seat, so no game
   counts twice. An unfinished daily board (`guestDaily`; the first call also marks
   the boards the browser lists as its dailies) stays the guest's while the date is
   offered, and for good once the account holds that date; past the archive with no
   board of that date it moves. A rematch refreshes each returning seat's avatar
   from its profile as it reopens the game. A claimed seat in an open game gets the avatar that
   wins. Then, when the account has no avatar yet, the guest's profile moves to it;
   the guest's profile row is deleted either way, and the account's latest 50 open
   seats get its avatar. Returns `{ claimed, cursor, done }`;
   the client repeats until `done`. Safe to send twice. The phone's on-device Sudoku
   saves already move into the account through `saves/sudoku-cloud-sync.ts`, and the
   daily's guest days through `sudokuDaily.mergeGuestDays`; the claim covers the
   guest's Convex seats (online games, web Sudoku boards) and the avatar.

The bounded stats read is the trade-off: a player with more than 1,000 seats sees
stats over their latest 1,000. That is years of play at today's volume; an
aggregate table can replace the derived read later without a client change.

## Existing data (part 1)

- **No migration.** `playerProfiles` is new and empty; the two participant fields
  and `sudokuStates.guestDaily` are optional and absent on every row;
  `beatTheClockStates.played` is optional too, written from the next game on, and
  a finished game without it counts its teams at the end. `liveQuizStates.players`
  is optional the same way. The new index
  builds on deploy. One deploy,
  `Schema step: widen` (nothing is narrowed later).
- **Account export:** `playerProfiles` is `owned`, read by `by_user`; the view keeps
  `avatar`, `hue` and `updatedAt`. The seat view adds `avatar` and `hue`. Stats and
  recent games are computed from rows the export already holds.
- **Account deletion:** `playerProfiles` is `owned` and deleted by `by_user`.
  `eraseSeat` also clears `avatar` and `hue` on the account's seats it anonymises.
- **Guest profiles:** a guest row is not tied to an account. The claim deletes it; a
  guest who never signs in leaves one small row (motif and hue only).

## Part 2: friends

All rules live in `convex/friends.ts`; the shared numbers and code helpers in
`packages/core/src/friends.ts`.

- **`playerProfiles` gains** `friendCode` (6 characters from the room-code
  alphabet, no look-alikes, unique, index `by_friend_code`, made by
  `friends.ensureFriendLink` on first need, which also returns the player id
  the friend link carries), `displayName` (the account name the
  client last sent with a friends call; friends see it, else the latest seat's
  name) and `shareDailyTimes` (`v.optional(v.boolean())`, absent = on).
- **`friendLinks` (new):** two rows per pair, one per side: `userId`,
  `otherUserId`, `state` (`outgoing`, `incoming`, `friends`), `since`. Indexes
  `by_user_state`, `by_pair` (`["userId", "otherUserId"]`) and `by_other` (the
  mirror rows, for deletion). Request, accept, decline and remove write both rows
  in one transaction; a request to someone who already asked you accepts at once.
- **`blocks` (new):** `userId`, `blockedUserId`, `createdAt`, optional
  `liftingAt`; indexes `by_pair`, `by_blocked` and `by_user_lifting`
  (`["userId", "liftingAt", "createdAt"]`). Blocking deletes both friend links and pending invites either
  way; afterwards the blocked player's code reads as unknown, and requests,
  invites, recent players and daily times are refused or hidden either way.
  `friends.blocked` pages through the caller's own blocks, newest first, 50 at a
  time, and `friends.unblock({ blockId })` lifts one of them (APP-2149); it
  restores no friendship, request or invite. Unblock first deletes the invites
  left between the two players, 100 per transaction. When more remain it sets
  `liftingAt`, which keeps the block in force, and a scheduled `continueUnblock`
  keeps clearing until none are left, then deletes the row. The list reads
  `by_user_lifting` with `liftingAt` unset, so it never pages over rows it
  hides (APP-2319). An unblock of a row already lifting is a no-op. Blocking
  again while it lifts inserts a fresh row with a new id, so neither the lift
  nor a stale unblock of the old id can touch the new block.
- **`roomInvites` (new):** `sessionId`, `fromUserId`, `toUserId`, `createdAt`,
  `dismissedAt` (dismissing hides the invite but keeps it); indexes
  `by_to_open` (the recipient's undismissed invites, newest first; deletion's
  mirror reads it by `toUserId` alone), `by_from_time`, `by_session_to` (a repeat invite, dismissed or not, is a
  no-op) and `by_pair` (a block deletes up to 100 between two players; the block
  hides any left). Only the player in the session's host seat (`hostParticipantId`, not
  `hostUserId`, which stays with an account when hosting passes to a guest)
  invites, to an unlocked lobby or active room with a code, and only a friend or
  someone they both played a finished game with. Someone already in the room gets
  nothing (`inRoom`); someone removed from it is refused (`inviteRemoved`). The
  list shows undismissed invites to unlocked rooms still open that the recipient
  has no seat in; a locked room's invite shows again once it is unlocked.
  An invite lives only as long as its room (APP-2153): finishing, cancelling or
  idling out a room (`finishSession`, `cancelSession`, `guestRooms.expire`)
  deletes its invites, dismissed ones too (`lib/roomInvites.ts`, 100 a call, the
  rest in a scheduled call), so Play again starts with none and the host may
  invite again. A daily cron deletes invites older than 30 days, those to rooms
  that never end. The `deleteEndedRoomInvites` migration removed the ones left
  from before.
- **`playedGames` (APP-2153):** `userId`, `sessionId`, `seatId` (the account's
  seat), `players` (the account seats that played, `profile.playedSeats`, at
  most 50; guests are left out, and a guest who claims a finished seat at
  sign-in is added then), `endedAt`;
  indexes `by_user_ended` and `by_session`. `finishSession` writes one row per
  account that played the game, only when at least two accounts did, so solo
  games and games with guests alone write none. Finishing the same session again
  (a rematch) replaces its players' rows; one who sat the rematch out keeps the
  earlier row. Play again leaves the rows alone, so the last opponent stays a
  recent player. The `backfillPlayedGames` migration recorded every game
  finished before; until APP-2299 retires it, recent players are topped up from
  the account's latest 300 seats as before, so nobody drops out while the
  backfill runs. Deleted with the account (`owned`); not exported, since it is
  derived from the seats and sessions the export holds. Others' rows keep the
  deleted account's seat id, which is anonymised and so no longer listed.
- **`inviteSends` (new):** `userId`, `at`; index `by_user_at`. One row per invite
  sent, apart from `roomInvites` so dismissing or blocking frees no quota; the
  11th in an hour throws `inviteTooMany`. Pruned after a day, like the tries.
- **Friend links name their sharer (APP-2244):** a shared link is
  `/friend?code=…&from=<playerId>`. `friends.previewLink` returns the sharer's
  name, avatar and hue only when the code and player id belong to the same
  profile, so a short code alone never names anyone and there is still no
  lookup by code. A mismatch, a dead code and a block either way all answer
  `unknown`; each look spends a `friendCodeTries` row like a sent code. A link
  without `from` asks by code alone.
- **`friendCodeTries` (new):** `userId`, `at`; index `by_user_at`. Every entered
  code writes one row before it is checked, and a wrong code returns `unknown`
  and a full list `full` instead of throwing, so the try is kept; the 11th in an hour throws
  `friendCodeTooMany`. Rows older than a day are pruned by the same mutation.
- **Derived, not stored:** what is live about a friend, their room and the
  game shared with them that waits on the caller, is `friends.live`, apart from
  `friends.list` so a heartbeat at a seat it reads re-runs only it;
  `friends.overview` still gives both with the list for phone builds from
  before the split (retired by APP-2299). A friend's room is the open seat,
  among their latest 10, they were last seen at (Join only for an unlocked lobby, its code; the
  clients hide it once the seat's `lastSeen` goes silent). Only games whose
  screens send heartbeats count (`GAMES_WITH_HEARTBEAT`); in the other games
  `lastSeen` is only the most recent join or rejoin. Recent players come
  from the account's latest 100 `playedGames` rows (at most 1,000 seats read),
  latest finish first: the 20
  latest people on those games' rosters (`profile.playedSeats`, the results
  page's: a card or dice table's unseated joiner only watched), and an invite by
  seat must name one of them. These are the people who played (`seatPlayed`, not
  removed during the game) and were not removed afterwards. Friends' daily times come from their `sudokuDailyResults`
  row, only for unblocked friends with sharing on, a profile and the friendship
  on both sides (an account part way through deleting its data shares nothing),
  and only once the caller's own row for that date is solved. Only solves the
  server checked count, on either side: a guest's solve merged at sign-in
  (`mergedAt`) is the device's word, and a checked solve it replaced, or the
  first one after the merge, keeps its time in `checkedSeconds`. The query returns the caller's own checked time
  with them, so both sides rank the same times; until there is one it returns
  null, and the clients show nothing.
- **Caps:** every list reads at most 200 links per state, so a request or accept
  that would pass 200 friends, sent or received requests is refused (`full` from
  `sendRequest`, so the try counts; `friendListFull` from `respond`). The invite
  list reads up to 200 undismissed invites to find 20 still open; ending a room
  deletes its invites, so only locked rooms, rooms the recipient sits in and
  blocked hosts are skipped.
- **Export and deletion:** all five tables are `owned` by `userId` and deleted
  with the account; deletion also removes the other side's mirror rows (an
  optional `mirror` index on the `owned` treatment: `by_other`, `by_blocked`,
  `by_to_open`). Deleting data while keeping the sign-in (`account.deleteMyData`, the
  portal) is not the same as a deleted Clerk user (`purgeDeletedUser`): the
  account plays on, so other players' blocks on it stay, and its tries and invite
  sends of the last hour stay until `friends.pruneRateLogs` removes them an hour
  later. Otherwise deleting data would lift blocks and reset the limits. Exports never name the other person: friend links keep `state` and
  `since`, blocks `createdAt`, sent invites `sessionId` and `createdAt`, tries
  `at`, invite sends `at`. The account portal counts them as `friends`, `blocks`,
  `invites`, `friendCodeTries` and `inviteSends`.

## Choices made, alternatives left out

- **A copy on the seat (chosen)** over reading `playerProfiles` in every room and
  table query: dozens of reads would change, and a results screen keeps the avatar
  the player had in that game.
- **Guest profiles in Convex (chosen)** over phone-only storage: the study wants a
  guest's avatar at other players' tables, which needs the server to know it.
- **Derived stats with a bound (chosen)** over an aggregate table now: an aggregate
  needs every finish path of a dozen games to write it and a backfill of every
  finished game; the derived read is exact for all but the heaviest players.
- **The 24 motifs, no emoji:** the issue text offered an emoji; the approved study
  draws only the 24 motifs and the initial, and the study wins.
