# Party landing pages: final study

A public page per party game (Music Timeline, Beat the Clock) for someone arriving from a shared link or a search: what the game is, how a night works, how to put it on a TV, and one button to host. Builds in [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4).

- Visual: [landing_final.html](landing_final.html) (deciding round: [landing_round1.html](landing_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Data model: none.

## Rules

- Routes: `/music-timeline` and `/beat-the-clock`; the game's own `/beat-the-clock/new` stays the settings page.
- Host a room opens the settings page; signed out it goes through today's `HostGate`. Signed in, Host a room goes straight to room settings.
- Hero art: the illustration at 360px on its Dim tile, the only place it shows that large on the web.
- The pages follow the app theme (they are not game screens, so not pinned dark).
- Never use the name "30 Seconds" in copy, as the party study rules.

## States

Music Timeline at 1280 signed out; Music Timeline at 390; Beat the Clock at 1280 signed in. Light and dark.

## Copy per state

#### Music Timeline · 1280, signed out

- Arcade Club
- Play
- About
- TV
- Sign in
- Party game
- Music Timeline
- Hear a song, guess the year, and slot it into your timeline. The first to ten cards in the right order wins the night.
- 2–10 players
- 20–40 min
- Free, no download
- Host a room
- Join with a code
- How a game goes
- 1
- Open a room
- The host picks a mode and a music pack, then shares the code. Music plays from the host's phone or the TV.
- 2
- Everyone joins
- Players scan the code or type it on their own phone. Guests don't need an account.
- 3
- Place and reveal
- On your turn, place the song between the cards you already have. The year flips over and the room reacts.
- Example
- MUSIC TIMELINE
- K7Q 4MR
- Scan or type the code to join
- Better on a big screen
- Put the room on your TV
- On a TV, laptop or tablet, open arcade-club.appelent.nl/tv and type the room code. The timeline, the scores and everyone's reactions show there.
- How TV mode works
- Also in the Arcade Club app for iPhone and Android.
- App Store
- Google Play

#### Music Timeline · 390

- Arcade Club
- Sign in
- Party game
- Music Timeline
- Hear a song, guess the year, and slot it into your timeline. The first to ten cards in the right order wins the night.
- 2–10 players
- 20–40 min
- Free
- Host a room
- Join with a code
- 1
- Open a room
- The host picks a mode and a music pack, then shares the code.

#### Beat the Clock · 1280, signed in (Host a room goes straight to room settings)

- Arcade Club
- Play
- My games
- About
- TV
- Team party game
- Beat the Clock
- One player describes five words, the team shouts guesses, and the other team keeps them honest. Thirty seconds. Go.
- 4–16 players, 2–4 teams
- 30–45 min
- Dutch and English words
- Host a room
- Join with a code
- How a game goes
- 1
- Pick teams
- Everyone joins on their phone and picks a team. The host can shuffle.
- 2
- Describe five words
- The describer and the other team see the words; the guessers don't. Don't say the word, don't spell it, don't point.
- 3
- The others referee
- The other team sees each tick and can flag a word that broke the rules.
- BEAT THE CLOCK
- 0:17
- Sam is describing for the Rockets
- Better on a big screen
- Everyone sees the clock
- The TV shows the timer, the score and how many words are guessed. Never the words themselves.
