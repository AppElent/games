# Daily Sudoku: final study

One shared Classic Sudoku per local date, with a streak, a 30-day archive and a spoiler-free share text, on web and phone ([APP-1231](https://linear.app/appelent/issue/APP-1231), hillclimb idea R2).

- Canvas: [Arcade Club — Sudoku](https://claude.ai/artifact/FTvoMxXhkD2xDGHWgtHDzu), page **APP-1231 Daily Sudoku** (round 1, version `1796732747-e275`). The page also holds archive B (list), which was not chosen.
- Deciding round: [round 1 notes and screenshots](https://github.com/AppElent/games/tree/design/app-1231-round/designs/sudoku/daily_round1) (light and dark, en and nl, phone and web).
- Artboard source: [daily_final/](daily_final/). `Daily.dc.html` takes the props `screen` (home, done, archive), `state`, `theme`, `lang` and `surface`; the `D1-*`, `D2-*` and `D3-*` artboards set them. Archive B was removed from this copy.
- Decisions, approved by Eric on 2026-12-08 ("Goedkeuren"):
  1. Archive **A, a calendar** of the last 30 days with the selected day's card below. Rejected: B, a newest-first list (longer scroll, gaps and the streak harder to see).
  2. Difficulty by weekday: Monday easy, Tuesday–Wednesday medium, Thursday–Friday hard, Saturday–Sunday expert.
  3. Completion is its own screen after the solve, with the share text shown before sharing. It moves onto the R10 results screen ([APP-1240](https://linear.app/appelent/issue/APP-1240)) once that lands.
- Data model: **open**. The daily results table and where the streak lives wait for a separate data-model approval. This study fixes only what the screens show.

## Screens

### 1. Daily card on the Sudoku screen

Sits at the top of the Sudoku home (phone `apps/mobile/src/features/sudoku/home/sudoku-home-screen.tsx`, web `src/routes/sudoku/index.tsx`), above the existing game type and difficulty picker, which stay unchanged.

Top to bottom:

1. Header row: `DAILY PUZZLE` label (caps, muted) and a **Last 30 days ›** link (opens the archive, at least 44 high).
2. Title: weekday, date and difficulty, `Tue 8 Dec · Medium`.
3. Streak chip (flame icon, `orange` on `orangeDim`; `textMuted` on `surface2` when there is no streak) and `Best 9` beside it (hidden with no history).
4. Last 7 days: seven 36 × 36 circles with the date number, weekday letter below. Solved = `greenDim` fill with a `green` check; not solved = 1 px `border` ring with the number; today = 2 px `accent` ring and a bold letter.
5. One status line (muted).
6. One primary button.

| State | Streak chip | Line | Button | Artboard |
| --- | --- | --- | --- | --- |
| Not played yet | `4-day streak` | Solve today’s puzzle to make it 5. | Play | `D1-Home-Dark`, `D1-Home-Web` |
| In progress | `4-day streak` | You’re 3:12 in. Finish today to make it 5. | Continue · 3:12 | `D1-Home-Progress-Light-NL` |
| Solved today | `5-day streak` | Solved in 6:41. A new puzzle comes at midnight. | See result (opens completion) | `D1-Home-Solved-Dark` |
| No streak yet (first visit or streak reset) | `No streak yet`, no best | Everyone gets the same puzzle today. Solve one each day to build a streak. | Play | `D1-Home-First-Light` |
| After sign-in, streak merged | as merged | as not played | Play | `D1-Home-Merged-Dark` |

**Merged notice** (signed-in after playing as a guest): an info notice above the card, the same look as the [newer-board notice](newer-board-notice_final.md) (check icon, title, body, **OK**). Shown once after the guest-to-account merge; OK or leaving the screen dismisses it. `role="status"` / polite live region.

### 2. Completion

Replaces the board after the daily is solved, and opens from **See result**. Phone nav title `Daily puzzle`, back goes to Sudoku.

1. Green check tile (48, `greenDim` / `green`), title **Daily solved**, subtitle the day's title (`Tue 8 Dec · Medium`; archive: `Thu 3 Dec · Hard · from the archive`).
2. Three stat tiles: Time, Mistakes, Hints (tabular numbers).
3. Streak card: `5-day streak` in `orange` with a flame, `Best 9` on the right (or a **New best** pill when the streak just beat the record), and the last-7-days strip.
4. Archive solve: instead of the streak card, a card with `Your streak stays at 4 days` and `Puzzles from the archive don’t count toward your streak.`
5. Guest: an info notice `Your streak is saved on this phone. Sign in to keep it on every device.` (web: `in this browser`) with a **Sign in** button.
6. `SHARE TEXT` label and the text as a preview block (`surface2`, keeps line breaks).
7. Primary **Share** (phone: system share sheet) / **Copy** (web: clipboard, then the toast `Copied. No digits, so no spoilers.`).
8. Two secondary buttons: **Last 30 days** and **Done** (back to the Sudoku screen, card in the solved state).

| State | Artboard |
| --- | --- |
| Solved, streak +1 | `D2-Done-Dark` |
| Solved with hints (share text says "with hints") | `D2-Done-Hints-Light-NL` |
| New best streak | `D2-Done-Best-Dark` |
| Archive solve, streak unchanged | `D2-Done-Archive-Light` |
| Guest, streak on this phone | `D2-Done-Guest-Dark` |
| Guest on web, Copy | `D2-Done-Web` |

**Share text** (plain text, no grid digits, no emoji grid):

```
Arcade Club daily Sudoku, Tue 8 Dec
Solved in 6:41 · 5-day streak
with hints            ← only when a hint was used
```

An archive solve replaces the streak with `from the archive`.

### 3. Archive (last 30 days)

Phone nav title `Last 30 days`; web title the same with a `‹ Sudoku` crumb.

1. Intro line: `Play any day you missed. These puzzles don’t count toward your streak.`
2. Calendar card: range title (`9 Nov – 8 Dec`), weekday letters (Monday first), then the 30 days as 44-high buttons in a 7-column grid, starting on the first day's weekday. Solved = `greenDim` with a small check; in progress = `accentDim` with a half-filled circle; not played = 1 px `strong` outline; today = 2 px `accent` border; the selected day has a 2 px `text` outline (offset 2). Legend below: Solved, In progress, Today.
3. Selected-day card (`aria-live="polite"`): title `Thu 3 Dec · Hard`, a line and one primary button.

| Selected day | Line | Button |
| --- | --- | --- |
| Not played | Not played yet | Play |
| In progress | In progress · 3:20 | Continue · 3:20 |
| Solved | Solved in 12:38 (· 1 hint / · 2 hints) | Play again |
| Today, not solved | Today’s puzzle counts toward your streak. | Play / Continue |
| Today, solved | Solved in 6:41 | See result |

Default selection: today (the artboards select Thu 3 Dec, a missed day, to show the Play state). Each day button's accessible name is `<date>, <difficulty>, <status>` and it uses `aria-pressed` for the selection. Artboards: `D3-Archive-Dark`, `D3-Archive-Light-NL`, `D3-Archive-Web`.

## Look

| Part | Phone (`apps/mobile`, `theme/tokens.ts`) | Web (game surface, dark in both themes) |
| --- | --- | --- |
| Cards | `surface`, 1 px `border`, `radius` 16, padding 16, gap 12 | `bg-slate-900`, `border-slate-600/70`, `rounded-lg`, `p-4` |
| Primary button | `accent` fill, `onAccent` text, full width, 52 high, pill | `bg-cyan-400 text-slate-950`, 48 high, `rounded-lg` |
| Secondary button | 1 px `strong` outline, 48 high, pill | outline, 48 high, `rounded-lg` |
| Streak | `orange` / `orangeDim` | the same orange as the phone dark tokens |
| Solved | `green` / `greenDim` | the same |
| Info notice | `accentDim`, the extended `Notice` (title + action) from the newer-board notice | `bg-cyan-500/15 border border-cyan-400/50` |
| Fonts | system | Manrope body, Space Grotesk page title |

Every tap target is at least 44 × 44. Larger text: the card and the completion grow and scroll; the 7-day strip and the calendar keep their 7 columns and the date numbers scale.

## Copy

Suggested keys in `packages/core/src/i18n/{en,nl}/games/sudoku.ts`, under a new `daily` group. `{n}`, `{t}`, `{h}` and `{date}` are placeholders.

| Key | en | nl |
| --- | --- | --- |
| `label` | DAILY PUZZLE | DAGPUZZEL |
| `archiveLink` / `archiveTitle` | Last 30 days | Laatste 30 dagen |
| `last7` (strip label) | Last 7 days | Laatste 7 dagen |
| `streak` | {n}-day streak | {n} dagen op rij |
| `noStreak` | No streak yet | Nog geen reeks |
| `best` | Best {n} | Record {n} |
| `keep` | Solve today’s puzzle to make it {n}. | Los de puzzel van vandaag op en maak er {n} van. |
| `first` | Everyone gets the same puzzle today. Solve one each day to build a streak. | Iedereen krijgt vandaag dezelfde puzzel. Los er elke dag één op en bouw een reeks op. |
| `progressLine` | You’re {t} in. Finish today to make it {n}. | Je bent {t} bezig. Maak hem vandaag af voor {n} op rij. |
| `solvedLine` | Solved in {t}. A new puzzle comes at midnight. | Opgelost in {t}. Om middernacht komt er een nieuwe puzzel. |
| `play` | Play | Spelen |
| `continue` | Continue · {t} | Verder · {t} |
| `seeResult` | See result | Bekijk resultaat |
| `mergedTitle` | Streak kept | Reeks bewaard |
| `mergedBody` | Your days on this phone are now in your account. Streak: {n} days. | Je dagen op deze telefoon staan nu in je account. Reeks: {n} dagen. |
| `ok` | OK | Oké |
| `doneTitle` | Daily solved | Dagpuzzel opgelost |
| `time` / `mistakes` / `hints` | Time / Mistakes / Hints | Tijd / Fouten / Hints |
| `newBest` | New best | Nieuw record |
| `fromArchive` | from the archive | uit het archief |
| `archiveStays` | Your streak stays at {n} days | Je reeks blijft {n} dagen |
| `archiveNoCount` | Puzzles from the archive don’t count toward your streak. | Puzzels uit het archief tellen niet mee voor je reeks. |
| `guestPhone` | Your streak is saved on this phone. Sign in to keep it on every device. | Je reeks staat op deze telefoon. Log in om hem op elk apparaat te houden. |
| `guestWeb` | Your streak is saved in this browser. Sign in to keep it on every device. | Je reeks staat in deze browser. Log in om hem op elk apparaat te houden. |
| `signIn` | Sign in | Inloggen |
| `shareLabel` | SHARE TEXT | DEELTEKST |
| `share` / `copy` | Share / Copy | Delen / Kopiëren |
| `copied` | Copied. No digits, so no spoilers. | Gekopieerd. Geen cijfers, dus geen spoilers. |
| `done` | Done | Klaar |
| `shareHead` | Arcade Club daily Sudoku, {date} | Arcade Club dagsudoku, {date} |
| `shareSolved` | Solved in {t} | Opgelost in {t} |
| `shareStreak` | {n}-day streak | {n} dagen op rij |
| `withHints` | with hints | met hints |
| `archiveIntro` | Play any day you missed. These puzzles don’t count toward your streak. | Speel een dag die je miste. Deze puzzels tellen niet mee voor je reeks. |
| `legendSolved` / `legendProgress` / `legendToday` | Solved / In progress / Today | Opgelost / Bezig / Vandaag |
| `statSolved` | Solved in {t} | Opgelost in {t} |
| `statHint` / `statHints` | · 1 hint / · {h} hints | · 1 hint / · {h} hints |
| `statProgress` | In progress · {t} | Bezig · {t} |
| `statMissed` | Not played yet | Nog niet gespeeld |
| `statToday` | Today’s puzzle counts toward your streak. | De puzzel van vandaag telt mee voor je reeks. |
| `playAgain` | Play again | Opnieuw spelen |
| a11y: `today`, `solved`, `inProgress`, `notPlayed`, `notSolvedYet` | today, solved, in progress, not played, not solved yet | vandaag, opgelost, bezig, niet gespeeld, nog niet opgelost |
| `difficulty.*` | Easy, Medium, Hard, Expert | Makkelijk, Gemiddeld, Moeilijk, Expert |

Dates use the player's locale with a short weekday and month (`Tue 8 Dec`, `di 8 dec`). Use the existing duration formatter for `{t}`.

## Behaviour

- Today is the player's local calendar date. A new daily appears at local midnight; the card on screen at midnight updates on the next focus or open.
- A streak counts consecutive local dates whose own daily was solved on that date. Solving today adds 1; a missed day resets it to 0 (shown as `No streak yet`). Archive solves and replays never change it; the archive completion says so.
- Replaying a solved day (archive **Play again**) starts a fresh board for that day; the first solve's time stays the recorded one.
- Today's in-progress board is the same save the card's **Continue** opens; leaving the daily keeps it, as other Sudoku saves do.
- Offline (phone): the daily and the archive work from the stored stock; the guest streak is on the device, and a signed-in solve syncs when back online.
- No haptic beyond the solve haptic the game already plays.

## Tests to add

- Card states (web and phone): not played, in progress, solved today, no streak, merged notice once.
- Completion: streak +1, with hints (share text has `with hints`), new best pill, archive solve (streak card replaced, share says `from the archive`), guest sign-in prompt, web Copy shows the toast.
- Share text: holds date, time and streak, never a digit from the grid (core unit test).
- Archive: 30 days, today selected by default, each status gives the line and button in the table above; accessible names include date, difficulty and status.

## Open questions for the build

- The data model (daily results table, stored or derived streak, guest merge write) is not part of this study and needs its own approval first.
- `Best` with no stored history after the merge: show the merged best; hide it only when no day was ever solved.
- Web navigation: the archive and completion as routes under `/sudoku/daily/…` need `packages/core/src/features.ts` entries.
