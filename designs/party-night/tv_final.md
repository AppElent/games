# /tv code entry and TV screen: final study

A TV, laptop or tablet opens `/tv`, types the room code, and shows the room at 1920×1080: the lobby and the game in play, for Music Timeline and Beat the Clock. Builds in [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4).

- Visual: [tv_final.html](tv_final.html) (deciding round: [tv_round1.html](tv_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Data model: belongs to APP-1234 (a "screen" viewer on a room, reactions).

## TV rules

- The TV is a read-only viewer: it joins as a "screen", not a player, never counts for the ready rule, and holds no seat. Several TVs can show one room. Closing the tab changes nothing in the game.
- No pairing and no account: open `/tv`, type the code.
- Theme follows the TV browser (most report dark); both are drawn.
- Type uses the `--tv-*` ramp: room code 120/800, display 72/800, title 48/800, body 32/600, caption 24/600. Nothing under 24px; edge padding at least 64px.
- The room code uses `formatJoinCode` (ABC 123), as the phones do.
- Beat the Clock: the TV shows the timer, team, describer and the number of words guessed, never the words.
- Reveal: the card flips with a 400 ms spring (at most 8% overshoot); right or wrong is said in words, not only colour.
- Reactions float up from the bottom over 1.2 s and fade, at most 6 on screen at once. Reduce Motion: they appear in place and fade in 150 ms.

## /tv code entry

Six slots typed with a keyboard or the TV browser's own keyboard (no on-screen keypad). The code checks itself once six characters are in. Wrong code: the slots keep the code so one character can be fixed. Then connecting.

## States

/tv typing (four of six), wrong code, connecting; Music Timeline lobby (code, QR, everyone who joined with avatar and hue); Music Timeline turn (the TV mirrors where the active player is pointing); reveal; Beat the Clock describing; last seconds (ring and number turn danger with the words "Last seconds"); reconnecting (the last picture stays, a strip says the phones keep playing); game over (the [shared results](../results/results_final.md) layout at TV size; play again is on the host's phone). Light and dark.

## Implementation notes

- New web route `/tv` (needs a `packages/core/src/features.ts` entry). The TV views reuse the room's live query, read-only.
- The phone's Show on TV sheet and the strip "Living room TV is showing this room" are in [phone room](phone-room_final.md).

## Open questions for the build

- How a screen viewer names itself ("Living room TV") and whether the host can remove one.

## Copy per state

#### Typing · four of six characters

- Arcade Club
- TV screen
- Show a room on this screen
- Type the room code from the host's phone.
- K
- 7
- Q
- 4
- No room yet? Host one in the Arcade Club app or at arcade-club.appelent.nl

#### Wrong code · the slots keep the code so one character can be fixed

- Arcade Club
- TV screen
- Show a room on this screen
- K
- 7
- Q
- 4
- M
- X
- No room with code K7Q 4MX. Check the code on the host's phone.

#### Connecting · after the sixth character

- Arcade Club
- TV screen
- Show a room on this screen
- K
- 7
- Q
- 4
- M
- R
- Opening room K7Q 4MR…

#### Music Timeline lobby · code, QR and everyone who joined, with their avatar and hue

- Music Timeline
- Instant Party · first to 10 cards
- Host: Sam
- Join on your phone
- K7Q 4MR
- Scan, or type the code in the app's Join tab or at arcade-club.appelent.nl/join
- 6 players
- Sam
- Noor
- Daan
- Mila
- Eric
- Jesse
- Waiting for Sam to start the game

#### Turn · the song plays, Noor places it; the TV mirrors where Noor is pointing

- Music Timeline · round 7
- Noor's turn
- Mystery song
- Playing on Sam's phone
- Noor's timeline · 6 of 10 cards
- 1971
- Imagine
- 1984
- Jump
- 1999
- Scar Tissue
- 2012
- Somebody…
- Noor is choosing…
- First to 10 cards
- Noor
- 6
- Eric
- Daan
- 5
- Mila
- 3
- 🔥
- 😮

#### Reveal · the card flips (400 ms spring, 8% overshoot); right answers are said in words, not only colour

- Music Timeline · round 7
- Noor got it!
- Right spot · +1 card
- 1971
- Imagine
- 1984
- Jump
- 1987
- Never Let Me Down Again
- Depeche Mode
- 1999
- Scar Tissue
- 2012
- Somebody…
- Noor has 7 of 10 cards. Next: Eric.
- 👏
- Eric
- 🎉
- Sam
- 😂
- Daan

#### Describing · timer, team, describer and how many words are guessed; never the words

- Beat the Clock · turn 7 · first to 30
- Sam describes for the Rockets
- 17
- 3 of 5 guessed
- Meteors are refereeing
- Score
- Rockets
- 24
- Meteors
- 21

#### Last seconds · the ring and number turn danger with the words "Last seconds"

- Beat the Clock · turn 7 · first to 30
- Sam describes for the Rockets
- Last seconds
- 3
- 4 of 5 guessed
- Meteors are refereeing
- Score
- Rockets
- 24
- Meteors
- 21

#### Reconnecting · the last picture stays; a strip says the phones keep playing

- Reconnecting to room K7Q 4MR… The game keeps going on everyone's phone.
- 1971
- 1984
- 1999
- 2012

#### Game over on the TV · the shared results layout at TV size; play again is on the host's phone

- Music Timeline · game over
- K7Q 4MR
- Eric wins with 10 cards
- 2
- Noor · 8
- 3
- Daan · 7
- 4
- Mila · 5
- Waiting for Sam to start a new game
