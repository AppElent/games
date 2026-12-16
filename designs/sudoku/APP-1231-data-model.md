# Daily Sudoku: data model (APP-1231)

Approved by Eric on 2026-12-09. Build to this file; a deviation goes back to Eric. Written for the approved [Daily Sudoku study](daily_final.md) (daily card, completion, 30-day archive). It extends [convex/schema.ts](../../convex/schema.ts).

## Late sync amendment (APP-1493)

Eric approved both exceptions on 2026-12-11. In the field descriptions, the first
solve means the first on-day solve if one arrives, otherwise the first archive solve.
An updated phone sends its on-day result even if the archive solve arrived first. No schema change.

## Summary

- **One new table, `sudokuDailyResults`:** one row per signed-in player and daily date. The row appears when the player starts that day's daily and records the first solve: time, mistakes, hints, and whether it counted for the streak.
- **The streak is stored per row, not in a separate table.** A row that counts holds `streak`, the run length reached on that date. The current streak is the `streak` on today's or yesterday's row; the best streak is the highest `streak` (one index read). Both reads stay bounded, however long a player keeps playing.
- **Two new optional fields on `sudokuStates`, `mistakes` and `hints`:** they travel with the board, so a daily started on the phone and finished on the web still knows its mistakes and hints (and the share text says "with hints" when it should).
- **The puzzles themselves are not a table.** The stock is code in `packages/core` (81-character givens per date, generated a year ahead), so web and phone read the same daily offline, and the Convex stock cron imports the deployed copy. The difficulty and the givens of a row come from its date.
- **Guests stay on the device.** A guest's days live in local storage (phone) or browser storage (web), not in Convex. Signing in merges them into the account once.

## Tables

### `sudokuDailyResults` (new)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `userId` | `v.string()` | yes | The Clerk user id (auth subject), as `sessionParticipants.userId`. |
| `date` | `v.string()` | yes | The daily's local calendar date, `YYYY-MM-DD` (10 characters, checked by the shared core helper). Unique per `userId`. Names the puzzle in the stock. |
| `sessionId` | `v.optional(v.id("gameSessions"))` | no | The account's Sudoku session that holds the board (its `sudokuStates` row). Absent for a guest merge without a board or a late result uploaded as an ordinary puzzle. |
| `startedAt` | `v.number()` | yes | When the player first opened this date's daily in the account, or when the guest merge wrote the row. |
| `solvedAt` | `v.optional(v.number())` | no | When the first solve was recorded. Absent: started, not solved (the archive's "In progress"). |
| `seconds` | `v.optional(v.number())` | no | Time of the first solve. A replay ("Play again") never changes it. |
| `mistakes` | `v.optional(v.number())` | no | Mistakes in the first solve: placed digits that differed from the solution. |
| `hints` | `v.optional(v.number())` | no | Hints shown in the first solve, one per hint request at any level. Above 0 makes the share text say "with hints". |
| `counted` | `v.boolean()` | yes | True when the first solve happened on `date` itself (the player's local date at the solve). False while unsolved and for an archive solve. Only `counted` rows build a streak. |
| `streak` | `v.optional(v.number())` | no | Set on `counted` rows only: the streak reached on this date, that is the previous date's `streak` + 1, or 1 when the previous date has no `counted` row. |
| `mergedAt` | `v.optional(v.number())` | no | When this row's solve came from a guest's device at sign-in. For support and the merge's idempotency; not shown. |
| `updatedAt` | `v.number()` | yes | |

Indexes:

| Index | Fields | Serves |
| --- | --- | --- |
| `by_user_date` | `["userId", "date"]` | Today's row (card state, "Continue"); the last-7-days strip and the 30-day archive as one range read; the uniqueness check when a daily starts; the streak walk after a late or merged solve; account export and deletion by `userId` prefix. |
| `by_user_streak` | `["userId", "streak"]` | `Best {n}`: the highest `streak`, read in descending order, first row. |
| `by_session` | `["sessionId"]` | Finishing a daily: `sudoku.complete` finds the daily row of the session it completes, and records the solve in the same transaction. |

### `sudokuStates` (changed)

| Field | Validator | Required | Meaning |
| --- | --- | --- | --- |
| `mistakes` **(new)** | `v.optional(v.number())` | no | Mistakes so far on this board. Sent with `saveProgress`; the server keeps the higher of the stored and the sent count, so an older device never lowers it. Absent: not counted (every row from before this change, and non-daily boards that never set it). |
| `hints` **(new)** | `v.optional(v.number())` | no | Hints shown so far on this board, same rule. |

No new index on `sudokuStates`.

## Relations

```mermaid
erDiagram
  gameSessions ||--o| sudokuStates : "holds the board"
  gameSessions ||--o{ sessionParticipants : "seats"
  gameSessions |o--o| sudokuDailyResults : "played as daily"
```

`sudokuDailyResults` points at the session; the player is the `userId` the session's host seat also carries. Nothing points at `sudokuDailyResults`.

## Flow and rules

1. **Start (public mutation, signed in):** takes `date`. It refuses a date that is not in the stock, later than the server's UTC date + 1 day (the earliest time zone), or older than the 30-day archive. When the player has a row for `date` with a session, it returns that session ("Continue", on any device). Otherwise it creates the session and its `sudokuStates` from the stock's givens (`source: "generated"`, the date's difficulty) and inserts the row, or links the session to a merged row without one. A phone syncing past the archive uploads an ordinary puzzle instead. Only an explicit on-day completion matching the stocked Classic givens records a day, even after 30 days. An unfinished board stays ordinary.
2. **Play:** the existing `saveProgress`, `setPaused` and `keepClock`, plus `mistakes` and `hints` on `saveProgress`.
3. **Solve:** `sudoku.complete` takes the player's local date at the solve (`solvedOn`). When the session has a daily row without `solvedAt`, it writes `solvedAt`, `seconds`, `mistakes`, `hints` (from the board) and `counted = solvedOn === date`, then sets `streak` and walks forward along `by_user_date` to update later `counted` rows until the first gap. The walk matters only for a late write, such as a phone that solved yesterday offline and syncs after today's web solve. An on-day completion may replace an uncounted archive result even after the session finished. Use the phone’s time, mistakes and hints from completion, clear guest provenance and recompute later streaks. Older clients still use board counts for a first completion. They cannot replace a finished session’s result or recover a missed day after updating. Replays, duplicate sends and further archive solves leave a solved row unchanged.
4. **Read (public query, signed in):** returns the last 30 rows by `by_user_date`, the current streak (the `streak` on today's row, else on yesterday's, else 0; "today" is the date the client passes, checked as in step 1) and the best streak (`by_user_streak`, highest first). A guest's client computes the same from its local days with the same core helper.
5. **Guest merge (public mutation, once per sign-in on a device that holds guest days):** takes at most 400 guest days `{date, solvedAt, seconds, mistakes, hints, counted}`, each date in the stock and not in the future. Per date:
   - no account row: insert it with `mergedAt`;
   - an account row that is unsolved, or solved but not `counted` while the guest's day is: take the guest's solve and set `mergedAt`;
   - otherwise the account row stays.

   It then recomputes `streak` from the earliest merged date forward. A run of dates in either set stays a run in the combined set, so the merged current and best streak are at least the higher of the two: a guest on a 3-day streak keeps 3 or more. The device then clears its guest days and shows the "Streak kept" notice once (a device flag, not stored in Convex).

The client is trusted on its local date at the solve and on the merged guest days, as it already is for the guest streak. The only gain from cheating is one's own streak: there is no leaderboard.

### Guest days on the device (no Convex schema, for completeness)

Phone: a new local-store key `arcade:sudoku:daily` holding `{ [date]: {solvedAt?, seconds?, mistakes?, hints?, counted, saveId?} }`, where `saveId` points at the existing guest save in `sudoku-save-store.ts`. Web: the same shape in browser storage. On sign-in, `adoptGuestSaves` already moves the guest boards into the account; the merge in step 5 sends the days.

## Existing data

- **Production rows stay untouched.** `sudokuDailyResults` is a new, empty table. `sudokuStates.mistakes` and `hints` are optional and absent on every existing row; nothing reads them on a non-daily board. No backfill, no migration, one deploy.
- **Account export:** `sudokuDailyResults` is `owned`, read by `userId` through `by_user_date` in bounded pages; the view omits `userId` and keeps the rest (`sessionId` as the other tables export it). `sudokuStates` keeps its treatment; the two new fields are exported with the board.
- **Account deletion:** `sudokuDailyResults` is `owned` and deleted by `userId` through `by_user_date` in bounded batches. The account's Sudoku sessions and their `sudokuStates` are deleted as today (sessions only this account played). Nothing else references the rows.
- **Session deletion elsewhere:** a daily row whose session is gone keeps its solve and streak; a later start for that date creates a new session and links it.

## Choices made, alternatives left out

- **Streak per row (chosen)** over a separate per-player streak table (a second table that can drift from the rows) and over a fully derived streak (reads every row a player ever wrote to find the best).
- **Counts on `sudokuStates` (chosen)** over counts held only on the device until the solve (a daily continued on another device would lose its hints and say no "with hints").
- **Stock in `packages/core` (as the issue says)** over a puzzles table: offline play and one bundle for web and phone.
