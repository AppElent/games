---
type: contract
description: Read when changing the daily Sudoku (its stock, streaks, archive, share text, guest merge or exports) on web, phone or Convex.
version: 1.5.0
status: current
---

# Daily Sudoku

One shared Classic Sudoku per calendar date, with a streak and a 30-day archive.
The screens follow the [approved study](../../designs/sudoku/daily_final.md), the
table its [data model](../../designs/sudoku/APP-1231-data-model.md).

## Behavior

- `packages/core/src/sudoku-daily.ts` holds the rules both clients and Convex use,
  `sudoku-daily-view.ts` what the screens say. Web and phone only draw it.
- **Stock.** `sudoku-daily-stock.ts` holds the givens per date, so a daily is the same
  for everyone and opens offline. The weekday sets the difficulty (`dailyDifficulty`).
  Never change or remove a date that has been offered: boards and results point at it.
  `pnpm sudoku:dailies` extends the stock to a year ahead and keeps what is there.
- **Stock warnings.** The `check the daily Sudoku stock` cron alerts in Sentry once a
  day while the *deployed* stock has fewer than 90 future dailies. CI fails below 14.
  A client past the end of its stock shows no daily card.
- **Today** is the player's local date. The server offers a date from 30 days back to
  its own UTC date + 1 (`isDailyOffered`), which covers every time zone. The client is
  trusted on its date: there is no leaderboard.
- **Streak.** A solve counts when it happens on the daily's own date; the streak is the
  run of counted dates that ends today or yesterday. The first counted solve stands.
  An archive solve is recorded but never counts. A replay (**Play again**) is an
  ordinary Sudoku and is not recorded.
- **Counts.** Only a daily's board counts mistakes and hints. A mistake is a placed
  digit that differs from the solution; undo, redo and restart neither add nor remove
  one. A hint counts when it is shown: **Tell me more** on the same hint adds none, and
  a hint above the player's maximum counts only once they show it anyway.
- **Signed in**, `sudokuDaily.start` gives the account's one session for a date, so it
  is safe to repeat and every device continues the same board. `sudoku.complete` with
  `solvedOn` records the solve in the same transaction, using board counts for a first
  completion when the client sends none. Older builds cannot correct a finished
  session or credit an expired ordinary board. Already synced saves are not resent.
- **Late phone sync** (Eric approved 2026-12-11, APP-1493). A solve on the daily's own
  date replaces an archive result with its time, mistakes and hints. The phone sends
  those counts with completion because a finished session refuses progress. Recompute
  the streak through later consecutive days. Repeat sends leave the result alone.
  Past the archive, the phone uploads an ordinary board. An explicit on-day completion
  matching the stocked puzzle still earns the day without opening an expired daily.
  Unfinished boards and replays earn no day.
- **The phone** shows what it solved itself on top of the last history the account
  answered (`historyWith`), so the streak is right offline and before the sync. That
  history starts 30 days back, so adding a solve never shortens a streak it names.
- **A guest's** days stay on the device (`arcade:sudoku:daily` on the phone,
  `arcade-club.sudoku.daily` in the browser). On sign-in `sudokuDaily.mergeGuestDays`
  combines them with the account's: no streak gets shorter, and it is safe to send
  twice. The device clears the days it sent only after the server answered, then says
  **Streak kept** once. An unfinished guest board becomes the account's board of that date,
  unless the account already played it elsewhere. In the browser that is a copy
  (`arcade-club.sudoku.daily-boards`): for that account the guest's own session, also an
  open one, leads to the account's board, because only a solve there counts. An open board
  first hands over what was played since the copy. If another tab wins the save
  or the transfer fails, the open tab keeps its local edit and Undo/Redo history.
  Its clock then pauses on leaving the page, like any other board. Leaving while the
  transfer is still pending pauses the guest board at once, whatever the outcome.
  A transfer that succeeds after the player went to another page leaves them there.
  Copy any unsent digit to the account before closing or reloading that tab. A guest
  link with only an older stored snapshot still opens the newer account board.
  A tab that was open before the sign-in
  plays on as a guest until it reloads; a solve there is a guest day, sent with the next move.
- **Guest claim.** A guest's web daily board carries its date (`guestDaily`, checked
  against the stock); a replay carries none. The browser sends its stored daily boards
  with the first `profile.claimGuest` call, which marks an older board the same way.
  The claim leaves an unfinished daily board behind while the transfer above can still
  copy it, and for good once the account holds that date. Past the archive, with no
  board of that date, it moves as an ordinary puzzle; so does a replay.
- **Account switches.** A Convex client resends a held mutation under whoever is signed in
  when it reconnects. `start` and `mergeGuestDays` therefore take `expectedSubject` and
  refuse another account (`accountChanged`); the device then keeps its days.
- **Share text** holds the date, time and streak, "with hints" when one was used, and
  never a digit of the grid.

- **Friends' times.** Once the player solved a daily, its completion screen lists the
  times of friends who solved the same date and share their times
  (`friends.friendsToday`); before that, and for blocked players, nothing. Only a
  solve on a board the server checked counts there: a guest's day merged at sign-in
  stays in the player's own history but neither unlocks nor ranks. When a merged
  guest solve replaces a checked one (a later day's solve the guest's on the day
  beats), the row keeps the checked time in `checkedSeconds` for friends' times; a
  merged row with none takes the time of the first checked solve after the merge.

## Downloads

On both web and phone, **Download my data** includes only the signed-in account's
Daily Sudoku results in `tables.sudokuDailyResults`. Guest days stay out of that
table until they merge, including when a transfer fails. After a successful merge,
the download includes the resulting account rows.

- **Browser.** Guest days are stored per browser profile. Several people can share
  a profile, so the local entries alone cannot establish which account they belong
  to. The browser has no separate guest download.
- **Phone.** The same file also lists guest days still stored on that phone under
  `localOnly.sudokuDaily`, separate from the account rows.

## Acceptance

- `packages/core/src/__tests__/sudoku-daily-stock.test.ts` (every stored daily has one
  solution and its weekday's difficulty), `sudoku-daily.test.ts` (streaks, midnight,
  daylight saving) and `sudoku-daily-view.test.ts`,
- `convex/sudokuDaily.test.ts`, and the account export and deletion tests,
- `src/components/sudoku/__tests__/sudoku-daily.test.tsx`,
- `apps/mobile/src/features/sudoku/daily/sudoku-daily-screens.test.tsx` and the
  dailies in `saves/sudoku-cloud-sync.test.ts` and `grid/use-sudoku-game.test.tsx` pass.
