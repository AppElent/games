# Today home: final study

The phone Play tab and the web home become one "Today" home with six sections in a fixed order: **New here?**, **Continue**, **Today**, **Party night**, **At the table**, **Solo and duels**. Every game in every section uses the one shared game card. Builds in [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1).

- Visual: [today-home_final.html](today-home_final.html) (deciding round: [today-home_round1.html](today-home_round1.html)).
- 
- Data model: none new. Continue reads today's seats and saves; Today reads the daily puzzles (Daily Sudoku from [APP-1231](https://linear.app/appelent/issue/APP-1231), Word Links on the web).

## Shared game card

- One component on both platforms: 64px art tile (the illustration over its hue's 16% Dim fill, radius 14), title, one-line tagline, up to three chips, trailing chevron. Card radius 18, 1px `--club-line` / `line` border, no shadow, no blur.
- The first chip may take the game's hue (`*` in the source) to carry status: "Your turn", "3 players waiting", "Day 4 streak".
- An optional trailing tonal button replaces the chevron ("Play" on Daily Sudoku), tinted with the hue's Dim fill.
- A web-only game shows its icon chip (icon over its `DESIGN_SYSTEM.md` hue Dim fill) in the art slot until [APP-49](https://linear.app/appelent/issue/APP-49) decides.
- Largest text sizes: the card stacks (art, then text), chips wrap, no chevron.
- Wide variant (web New here?): a 148px art band on top, text below.
- Hues: see [the approval](../app-1230_approval.md#decisions-approved-with-round-1), point 1.

## Section rules

- **New here?** shows to a player with fewer than 3 finished games until they hide it (X / "Hide this"). It replaces Continue while it shows. Three starts: Music Timeline ("With friends tonight"), Daily Sudoku ("Five quiet minutes"), Backgammon ("Just the two of you").
- **Continue**: at most 3 items, newest first; "See all" opens today's full list. Long press (or the accessibility action) keeps today's remove alert. Signed out on the web it lists this browser's seats and saved puzzles, as today.
- **Today**: the daily puzzles; left out until a daily exists.
- **Party night**, **At the table**, **Solo and duels**: fixed catalog groups. Party night's header link "Show on TV" (web: "Show a room on a TV") opens the TV explainer ([party night](../party-night/tv_final.md)).
- An empty section is left out. The order never changes.
- Web: the same sections in a three-column grid (one column at 390, the phone's order), plus the web-only games; the greeting ("Good evening, Eric", date kicker, one status line) with the join-code panel beside it at the top; a TV pill in the header.

## States

Phone: returning player (full scroll, iPhone 16 Pro), first run, iPhone SE, loading (catalog sections draw at once; only Continue and Today show skeleton cards), offline (status strip; online games stay tappable with a "Needs internet" chip), remove from Continue (alert), largest text. Web: signed in at 1280, at 390, first visit signed out. Each in light and dark.

## Motion

The home enters with the platform push; cards don't animate in. Reduce Motion: platform default.

## Implementation notes

- Phone: `apps/mobile/app/(tabs)/(play)/index.tsx`; type ramp and tokens from `apps/mobile/src/theme/tokens.ts`.
- Web: `src/routes/index.tsx`, `--club-*` tokens.
- The card's art comes from the shared illustrations ([contact sheet](../art/contact-sheet_final.md)).

## Open questions for the build

- APP-1232's text asks for a New here? card with three ticking steps and a "Join with a code" action per Party night card; the approved design draws three starting games and no per-card join. Follow the design, or confirm with Eric before building the steps ([approval](../app-1230_approval.md#changes-to-the-design-brief)).
- Where "See all" lands on the web (a full Continue list page or My games).
- Whether Word Links counts as a Today item on the phone once it ships there.

## Copy per state

Exact strings as drawn (`[card: title / tagline / chips]`; "(hue)" marks the hue chip). English shown; Dutch follows the app's existing keys and tone.

#### Card anatomy · new game, a Continue item with status, a web-only game, the stacked large-text card

- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- [card: Word Links / Daily grouping puzzle / chips: Web]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]

#### Returning player · full scroll, iPhone 16 Pro

- Play
- Continue
- See all
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- [card: Music Timeline / In the lobby · K7Q 4MR / chips: (hue) 3 players waiting]
- [card: Sudoku · Hard / Saved game · yesterday / chips: 62% done]
- Today
- [card: Daily Sudoku / Tuesday 8 December · Medium / chips: (hue) Day 4 streak, About 8 min / btn:Play]
- Party night
- Show on TV
- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]
- At the table
- [card: Card Club / Pesten, Klaverjassen, Hearts and more / chips: 2–6 players, Online]
- [card: Dice Club / Yatzy, Ten Thousand, Mexico and more / chips: 1–8 players, Online]
- Solo and duels
- [card: Sudoku / Classic, Killer and Binary / chips: Solo, Works offline]
- [card: Backgammon / The computer, a friend, or online / chips: 1–2 players]

#### First run · New here? replaces Continue until it is dismissed or 3 games are played

- Play
- New here?
- Start with one of these
- With friends tonight
- Music Timeline · everyone on their own phone
- Five quiet minutes
- Daily Sudoku · one new puzzle a day
- Just the two of you
- Backgammon · on one phone or online
- Today
- [card: Daily Sudoku / Tuesday 8 December · Medium / chips: (hue) Start a streak, About 8 min / btn:Play]
- Party night
- Show on TV
- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]

#### iPhone SE · the same scroll on a 375 × 667 screen

- Play
- Continue
- See all
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- [card: Music Timeline / In the lobby · K7Q 4MR / chips: (hue) 3 players waiting]
- Today
- [card: Daily Sudoku / Tuesday 8 December / chips: (hue) Day 4 streak / btn:Play]

#### Loading · catalog sections draw at once; only Continue and Today wait, as skeleton cards in place

- Play
- Continue
- Party night
- Show on TV
- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]

#### Offline · status strip; online games stay tappable and say why they can't start

- Play
- You're offline. Sudoku, saved games and Backgammon against the computer still work.
- Continue
- [card: Sudoku · Hard / Saved game · yesterday / chips: 62% done]
- [card: Backgammon / With Daan / chips: Needs internet]
- Party night
- [card: Music Timeline / Guess the year, build the timeline / chips: Needs internet]
- [card: Beat the Clock / Describe five words before time runs out / chips: Needs internet]

#### Remove from Continue · long press or the accessibility action, as today

- Play
- Continue
- See all
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- [card: Music Timeline / In the lobby · K7Q 4MR / chips: (hue) 3 players waiting]
- Leave this online game?
- It disappears from Continue. You can rejoin with the room code while the game runs.
- Remove
- Cancel

#### Largest text · cards stack, chips wrap, section order unchanged

- Play
- Continue
- <i data-card="backgammon" data-stack data-title="
- Backgammon" data-sub="
- With Daan · 2 min ago" data-chips="*Your turn">
- <i data-card="hitster" data-stack data-title="
- Music Timeline" data-sub="
- In the lobby · K7Q 4MR" data-chips="*3 players waiting">

#### Web home · signed in, 1280 wide

- Arcade Club
- Play
- My games
- About
- TV
- Tuesday 8 December
- Good evening, Eric
- Your move in Backgammon. Daily Sudoku is waiting.
- ABC 123
- Join
- Continue
- See all
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- [card: Music Timeline / In the lobby · K7Q 4MR / chips: (hue) 3 players waiting]
- [card: Sudoku · Hard / Saved game · yesterday / chips: 62% done]
- Today
- [card: Daily Sudoku / Tuesday 8 December · Medium / chips: (hue) Day 4 streak, About 8 min / btn:Play]
- [card: Word Links / Today's grouping puzzle / chips: Solved in 3 tries]
- Party night
- Show a room on a TV
- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]
- [card: Live Quiz / Host-led quiz nights / chips: Party, Web]
- [card: Signal Words / Team clue battles / chips: Teams, Web]
- At the table
- [card: Card Club / Pesten, Klaverjassen, Hearts and more / chips: 2–6 players, Online]
- [card: Dice Club / Yatzy, Ten Thousand, Mexico and more / chips: 1–8 players, Online]
- [card: Bluff Dice / Hidden dice, bold claims / chips: 2–8 players, Web]
- Solo and duels
- [card: Sudoku / Classic, Killer and Binary / chips: Solo, Works offline]
- [card: Backgammon / The computer, a friend, or online / chips: 1–2 players]
- [card: Chess / Direct board duels / chips: 2 players, Web]
- [card: Connect Four / Drop, stack, connect / chips: 2 players, Web]
- [card: Squad Surge / Grow your army, break the line / chips: Solo, Web]

#### Web at 390 · one column, the phone's order

- Arcade Club
- Good evening, Eric
- ABC 123
- Join
- Continue
- See all
- [card: Backgammon / With Daan · 2 min ago / chips: (hue) Your turn]
- Today
- [card: Daily Sudoku / Tuesday 8 December · Medium / chips: (hue) Day 4 streak / btn:Play]
- [card: Word Links / Today's grouping puzzle / chips: Web]

#### Web, first visit, signed out · New here? as a wide card with the three first games

- Arcade Club
- Play
- About
- TV
- Sign in
- New here?
- Party games for the whole room
- No download needed. Everyone plays on their own phone.
- Hide this
- [card: With friends tonight / Music Timeline]
- [card: Five quiet minutes / Daily Sudoku]
- [card: Just the two of you / Backgammon]
- Party night
- Show a room on a TV
- [card: Music Timeline / Guess the year, build the timeline / chips: Party · 2–10, Online]
- [card: Beat the Clock / Describe five words before time runs out / chips: Teams · 4–16, Online]
- [card: Live Quiz / Host-led quiz nights / chips: Party, Web]
