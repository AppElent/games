# Shared results screen: final study

Every game ends on the same layout: a headline with the winner's avatar, the standings, the game's own stats, and the actions. Party games show it on every phone and the TV; solo games show it to one player. Builds in [APP-1240](https://linear.app/appelent/issue/APP-1240) (R10).

- Visual: [results_final.html](results_final.html) (deciding round: [results_round1.html](results_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Data model: none new here; saving a finished session for history belongs to APP-1233.

## Rules

- The game's hue tints the header; the winner's hue rings the avatar.
- Standings use the game's own score unit (cards, points, dice, time). Your own row is tinted `accentDim` and reads "(you)".
- Actions: the host (or a solo player) gets Play again first; a party player waits for the host and can leave. Share opens the system share sheet with a text result, never other players' account details.
- Teams: the team score (for example Beat the Clock 31–24) with members under each team. Co-op (Music Timeline Cooperative): the room wins or loses together.
- Guest: the win is real but not saved; Sign in keeps it. Saving failed: the result shows; a strip retries in the background.

## Motion

- Enter: slide up 24px and fade in over 220 ms ease-out. The avatar pops with the reveal spring (400 ms, at most 8% overshoot); standings follow 40 ms apart.
- Celebration only for a win you share in (you, your team, co-op): confetti in the six hues for at most 1.2 s, never looping; one success haptic on the phone. A tie gets no confetti.
- Reduce Motion: no slide, pop or confetti; the whole screen cross-fades in 150 ms.

## States

You won (host); someone else won (player, Play again waits for the host); tie (shared first place, both avatars); teams; co-op; solo Sudoku (time, hints, personal best, streak); guest; saving failed; web at 1280 (the same blocks in two columns); TV (in [tv](../party-night/tv_final.md)). Light and dark.

## Implementation notes

Web: `src/routes/dashboard/results.$sessionId.tsx`. Phone: one shared results screen used by every phone game's finish state.

## Copy per state

#### You won · Eric's phone, host; confetti in the six hues, at most 1.2 s

- Music Timeline
- Game over · 24 min
- You won!
- 10 cards in a row. Your third win this week.
- 1
- Eric (you)
- 10
- 2
- Noor
- 8
- 3
- Daan
- 7
- 4
- Mila
- 5
- Play again
- Back to arcade

#### Someone else won · Noor's phone, player: Play again waits for the host

- Music Timeline
- Game over · 24 min
- Eric wins
- You came 2nd with 8 cards. Your best placement yet.
- 1
- Eric
- 10
- 2
- Noor (you)
- 8
- 3
- Daan
- 7
- 4
- Mila
- 5
- Waiting for Sam to start a new game
- Leave room

#### Tie · shared first place, both avatars, no confetti for one name

- Bluff Dice
- Game over · 18 min
- It's a tie
- Eric and Daan share first place.
- 1
- Eric (you)
- 3 dice
- Daan
- 3
- Mila
- 0
- Play again
- Back to arcade

#### Teams · Beat the Clock 31–24; members under each team

- Beat the Clock
- Game over · 14 turns
- Rockets win
- 31
- – 24
- You were on the Rockets. Best turn: Sam, 5 of 5.
- Rockets
- Meteors
- 24
- Play again
- Back to arcade

#### Co-op · Music Timeline Cooperative: the room wins or loses together

- Music Timeline
- Cooperative · 31 min
- You did it together
- 20 cards in one timeline with 2 tokens left.
- 20
- cards placed
- 3
- misses
- 1962
- oldest song
- Mila
- most right spots
- Play again
- Back to arcade

#### Solo Sudoku · time, hints, personal best and streak

- Sudoku
- Classic · Hard
- Solved!
- New personal best
- 12:48
- time · best was 14:02
- 1
- hint used
- 0
- mistakes
- 6 days
- daily streak
- Next puzzle
- Back to arcade

#### Guest · the win is real but not saved; Sign in keeps it

- Sudoku
- Classic · Medium
- Solved!
- 9:31 with no hints.
- Sign in to keep this win
- Your time, streak and personal bests are saved to your account and show on every device.
- Sign in
- Next puzzle
- Back to arcade

#### Saving failed · the result shows; a strip retries in the background

- Sudoku
- Offline. Your result saves when you're back online.
- Classic · Hard
- Solved!
- 12:48
- time
- 1
- hint used
- Next puzzle
- Back to arcade

#### Web 1280 · the same blocks in two columns

- Arcade Club
- Play
- My games
- About
- TV
- Music Timeline · game over · 24 min
- You won!
- 10 cards in a row. Your third win this week.
- Play again
- Back to arcade
- Share
- 1
- Eric (you)
- 10
- 2
- Noor
- 8
- 3
- Daan
- 7
- 4
- Mila
- 5
- Sam
