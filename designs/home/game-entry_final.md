# Game entry hue header: final study

Every phone game's entry and setup screen opens with the game's hue header. Builds in [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1).

- Visual: [game-entry_final.html](game-entry_final.html) (deciding round: [game-entry_round1.html](game-entry_round1.html)).
- 
- Data model: none.

## The header

- The game's Dim fill edge to edge, running under the status bar; no gradient.
- Back and How to play: 44px round buttons, surface fill with a `borderStrong` edge.
- Illustration at 88px, kicker 12/800 in the hue token (passes 4.5:1 on its Dim fill in both themes), the game title in the phone's display style, and its tagline. A title longer than one line drops to 30px; never truncate.
- Card Club's header carries its existing felt art; the felt tiles below are unchanged.
- The content below the header is today's screen, unchanged (Sudoku Start a puzzle, Music Timeline mode list, Beat the Clock room settings from the [party study](../party-games/beat-the-clock_final.md), Backgammon entry, Card Club hub).
- Game screens themselves (boards, rooms) don't get the band: only entry and setup.

## States

Sudoku entry; Sudoku scrolled (the band has gone, the nav bar shows the title with the 28px art tile and a hairline); Music Timeline setup; Beat the Clock room settings; Backgammon entry; Card Club hub. Each in light and dark.

## Motion and accessibility

- The band scrolls with the content; the nav-bar title swap is the platform's large-title behaviour. Reduce Motion: a 150 ms cross-fade.
- Largest text: the art moves above the title and shrinks to 64px; title and tagline wrap.

## Implementation notes

One `GameHeader` (hue, art, kicker, title, tagline) used by each game's entry and setup screen; hue tokens and Dim fills from `apps/mobile/src/theme/tokens.ts`.

## Open questions for the build

- Dice Club's hub gets the same treatment as Card Club (felt art in the band); it is not drawn separately.

## Copy per state

#### Sudoku · entry, the header over today's Start a puzzle

- Solo puzzle
- Sudoku
- Classic, Killer and Binary
- Start a puzzle
- Classic
- Killer
- Binary
- Easy
- Plenty of clues, gentle start
- Medium
- Singles and simple pairs
- Hard
- Pointing pairs and reductions
- Start puzzle
- Scan a paper puzzle instead

#### Sudoku, scrolled · the header has slid away; the nav bar carries the 28px tile

- Sudoku
- Start puzzle
- Your puzzles
- [card: Hard · 14:02 / Saved game · yesterday / chips: 62% done]
- [card: Killer · Medium / Saved game · Sunday / chips: 31% done]
- [card: Daily · 7 December / Solved in 9:48 / chips: (hue) Solved]

#### Music Timeline · setup: the header over today's mode list

- Party · 2–10 players
- Music Timeline
- Guess the year, build the timeline
- Game mode
- Instant Party
- Place the song in the right spot. First to the target wins.
- Original
- Earn tokens by naming the song.
- Cooperative
- One shared timeline for the whole room.
- Host room
- Have a code? Join a room

#### Beat the Clock · room settings from the approved party study, now under the header

- Teams · 4–16 players
- Beat the Clock
- Describe five words before time runs out
- Word pack
- Everyday
- 400 cards
- Movies and TV
- 250 cards
- Time per turn
- 30 s
- 45 s
- 60 s
- Teams
- 2
- 3
- 4
- Host room

#### Backgammon · entry

- Duel · 1–2 players
- Backgammon
- The computer, a friend, or online
- Against the computer
- Works offline
- Pass and play
- Two players on this phone
- Play online
- Invite a friend with a code

#### Card Club · hub: the header carries the existing felt art; the felt tiles below are unchanged

- At the table · 2–6
- Card Club
- Pesten, Klaverjassen, Hearts and more
- SHED YOUR HAND
- Pesten
- 2–6 players
- TRICKS AND TRUMPS
- Klaverjassen
- 4 players
