# Profile and My games: final study

The phone Profile tab and the web "My games" page: avatar and player hue, four stats, recent games and friends. Builds in [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3).

- Visual: [profile_final.html](profile_final.html) (deciding round: [profile_round1.html](profile_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Data model: belongs to APP-1233, not this study. It needs per player an avatar motif and hue; per finished session the game, players, placement or score and date; friend links with a pending state; a friend code. "Playing …" and "Your turn" come from live session participation, as Continue does today.

## Layout

- Top: the avatar on the player hue (tap opens the picker; "Pink · Fox" label also opens it), name.
- Stats (four tiles): games played and wins count finished multiplayer and solo games; best daily streak comes from the daily puzzle ([APP-1231](https://linear.app/appelent/issue/APP-1231)).
- Recent games: each row opens that game's [results screen](../results/results_final.md).
- Friends: avatar, name, live status ("Playing …", "Your turn"), and Add friend.
- Today's account rows stay below the new sections: account, appearance, language, download my data, sign out, delete account.
- Web "My games" (1280): the same blocks in columns; the account settings keep their own page.

## Avatar picker

- A large sheet. Colour row (six catalog hues) first, then the 24 avatars. The colour sets the player hue, which also colours the player's name chip and ring in every room.
- Picking only previews; Save writes both and stays disabled until something changed. Saving shows progress in place; a failure keeps the sheet open with an error.
- A guest can pick too: kept on this phone, moved to the account on sign-in.

## Add friend

A sheet: share a link, show your code, or enter theirs.

## States

Signed in (full scroll); picker; saving and error; guest (name and avatar work; stats, history and friends ask to sign in); new account (empty stats, no games, no friends); add friend; loading and offline (cached profile shows; friends' live status waits); web My games at 1280. Light and dark.

## Implementation notes

- Phone: `apps/mobile/app/(tabs)/profile/index.tsx`. Web: `src/routes/account.tsx` and `src/routes/dashboard/`.
- The picker is reused from the party lobby ([phone room](../party-night/phone-room_final.md)).

## Open questions for the build

- The friend code format and link route are part of APP-1233's data model.

## Copy per state

#### Signed in · full scroll

- Profile
- Eric
- Playing since March 2026
- Pink · Fox
- 128
- Games played
- 47
- Wins
- 12
- Best daily streak
- Music Timeline
- Played most
- Recent games
- See all
- With Noor, Daan and 3 more · Yesterday
- 1st of 6
- Daily Sudoku
- Medium · Yesterday
- Solved 9:48
- Klaverjassen
- With Mila, Jesse, Sam · Sunday
- 2nd of 4
- Backgammon
- Against Daan · Saturday
- Lost
- Friends · 6
- Add friend
- Mila
- Wants to be friends
- Accept
- Noor
- Playing Beat the Clock
- Join
- Daan
- Your turn in Backgammon
- Jesse, Sam and Lotte
- Account
- Signed in
- Appearance
- System
- Language
- Nederlands
- Download my data
- Sign out

#### Picker · colour, then avatar; Save stays disabled until something changed

- Cancel
- Your avatar
- Save
- Eric
- Colour
- Avatar

#### Saving and error · Save shows progress in place; a failure keeps the sheet open

- Cancel
- Your avatar
- Saving…
- Eric
- Couldn't save your avatar. Check your connection and try again.
- Colour

#### Guest · not signed in: name and avatar work; stats, history and friends need an account

- Profile
- N
- Noor
- Guest on this phone
- Choose an avatar
- Keep your wins and streaks
- Sign in to see your stats, recent games and friends on every device.
- Sign in
- Create account

#### New account · empty stats, no games yet, no friends

- Profile
- S
- Sam
- Playing since today
- Choose an avatar
- Finish a game and your stats start here.
- Friends
- Play with friends faster
- Friends see when you're in a room and can join in one tap.
- Share my friend link

#### Add friend · sheet: share a link, show a code, or enter theirs

- Add a friend
- Your friend code
- ERIC 42
- Share
- Their code
- MILA 7
- Send request
- Scan their code

#### Loading and offline · cached profile shows; friends' live status waits

- Profile
- Offline. Showing what this phone remembers.
- Eric
- Playing since March 2026
- 128
- Games played
- 47
- Wins
- Friends · 6

#### My games · signed in, 1280 wide; the account settings keep their own page

- Arcade Club
- Play
- My games
- About
- TV
- Eric
- Playing since March 2026
- Change avatar
- 128
- Games played
- 47
- Wins
- 12
- Best daily streak
- Music Timeline
- Played most
- Friends · 6
- Add
- Mila
- Wants to be friends
- Accept
- Noor
- Playing Beat the Clock
- Join
- Daan
- Online
- Recent games
- All
- Party
- Table
- Solo
- With Noor, Daan, Mila, Jesse and Sam
- Yesterday
- 1st of 6
- Daily Sudoku
- Medium · no hints
- Solved 9:48
- Word Links
- Daily puzzle
- Monday
- 3 tries
- Klaverjassen
- With Mila, Jesse and Sam
- Sunday
- 2nd of 4
- Backgammon
- Against Daan
- Saturday
- Lost
- Beat the Clock
- Rockets with Noor and Lotte
- 5 December
- Won 31–24
- Load more
