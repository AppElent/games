# Phone party room: final study

The phone party room for Music Timeline (and the same lobby for Beat the Clock): lobby with avatars and Show on TV, the turn view, the reveal and reactions. Builds on the approved [room and join study](../party-games/room-and-join_final.md). Builds in [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4); the avatar picker it opens is [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3).

- Visual: [phone-room_final.html](phone-room_final.html) (deciding round: [phone-room_round1.html](phone-room_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Data model: reactions and screen viewers belong to APP-1234; avatar and hue to APP-1233.

## Changes to the approved room study

- **Avatars and hues in the lobby.** Player rows show the player's avatar (from Profile, or the name fallback) on their hue instead of a name and an initial. The host's row keeps the Host chip.
- **Show on TV.** A third tonal button next to Share and QR opens a sheet with the `/tv` address and the code. When a TV is connected the lobby says so in a strip ("Living room TV is showing this room"). The TV never counts for the ready rule.
- **Player identity card.** The player lobby's top card ("You're in as") shows your avatar with Change, which opens the [profile avatar picker](../profile/profile_final.md) in a sheet; a guest's choice stays on the phone. Tapping your own row also opens it.
- **Reactions.** 👏 😂 😮 🔥 🎉, a 2 s cooldown per player, shown on every phone and the TV with the sender's name. Bubbles rise for at most 1.2 s; Reduce Motion: they appear and fade in 150 ms. VoiceOver announces "Noor reacted 😂" politely, at most once every 5 s.
- **Unchanged:** code format, QR, ready rule, Start and the waiting strip copy, the leave confirmation, all existing copy keys.

## Turn and reveal

- The active player drags the song into a gap in their timeline, or uses the up and down buttons (VoiceOver, Switch Control), then Lock in. Everyone else watches the same timeline ("Noor is choosing…", "Noor is looking here") and can react.
- Reveal: the song card flips over the gap with a 400 ms spring, at most 8% overshoot. The result is said in words and with an icon, never by colour alone. Wrong spot: the card shows where it belonged, then leaves. Reduce Motion: a 150 ms cross-fade.

## States

Host lobby; Show on TV sheet; player lobby; your turn; watching (with the reaction tray); right spot; wrong spot; reactions. Light and dark.

## Implementation notes

`apps/mobile/src/features/hitster/room/` and `apps/mobile/src/features/beat-the-clock/room/`; the web rooms get the same lobby changes ([ADR 0002](../../docs/adr/0002-ship-every-game-on-web-and-mobile.md)).

## Copy per state

#### Host lobby · players show their avatar and hue; Show on TV sits next to Share

- Music Timeline
- Room code
- K7Q 4MR
- Share
- QR
- TV
- Players · 5
- 1 watching
- Sam
- Host
- Noor
- Daan
- Mila
- Jesse
- Guest
- Living room TV is showing this room
- Start game

#### Show on TV · sheet: the address and the code, nothing to pair

- Music Timeline
- Show on a TV
- On a TV, laptop or tablet, open this address and type the code. Everyone sees the game there; nobody needs to sign in.
- Address
- arcade-club.appelent.nl/tv
- Room code
- K7Q 4MR
- Music still plays from your phone. Turn its sound up, or connect it to the TV's speaker.
- Done

#### Player lobby · Noor's phone; tapping your own row opens the avatar picker

- Music Timeline
- You're in as
- Noor
- Change
- Players · 5
- K7Q 4MR
- Sam
- Host
- Noor (you)
- Daan
- Mila
- Jesse
- Waiting for Sam to start the game

#### Your turn · place the song, then Lock in

- Round 7 · your turn
- 6 / 10
- Mystery song
- 0:21 · playing on Sam's phone
- Where does it go?
- 1971
- Imagine
- 1984
- Jump
- Here: 1985–1998
- 1999
- Scar Tissue
- 2012
- Somebody That I Used to Know
- Lock in

#### Watching · Daan's phone during Noor's turn, with the reaction tray

- Round 7
- You: 5
- Noor's turn
- Noor is choosing…
- 1971
- Imagine
- 1984
- Jump
- Noor is looking here
- 1999
- Scar Tissue
- 2012
- Somebody That I Used…
- Next up
- 🔥
- You
- 👏
- 😂
- 😮
- 🎉

#### Right spot · on Noor's phone

- Round 7
- 7 / 10
- Right spot!
- 1984
- Jump
- 1987
- Never Let Me Down Again
- Depeche Mode
- 1999
- Scar Tissue
- The card joins your timeline. Next: Eric.
- 👏
- Eric
- 🎉
- Sam

#### Wrong spot · the card shows where it belonged, then leaves

- Round 7
- 6 / 10
- Not quite
- 1971
- Imagine
- 1976
- Dancing Queen
- ABBA · belonged before Jump
- 1984
- Jump
- You placed it here
- 1999
- Scar Tissue
- No card this round. Next: Eric.
- 😮
- Mila

#### Reactions · five fixed reactions, a 2 s cooldown, names on every bubble

- Round 7
- You: 5
- Eric's turn
- Eric locked in
- Revealing…
- 😂
- Noor
- 🔥
- Daan
- 😮
- Sam
- 👏
- 🎉
