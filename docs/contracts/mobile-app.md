---
type: contract
description: Read when changing which games the Arcade Club mobile app offers, or how it talks to Convex and stores seats and saves.
version: 1.11.0
status: current
---

# Mobile app

`apps/mobile` is the Expo app **Arcade Club** (`com.appelent.arcadeclub`, scheme
`arcadeclub`), a second Convex client for a subset of the games. Before native changes
read [mobile coding standards](../../apps/mobile/CODING_STANDARDS.md) and the
[mobile design system](../../apps/mobile/DESIGN_SYSTEM.md); to run or verify it, see
the [mobile runbook](../runbooks/mobile.md).

## Behavior

- The app offers Sudoku (solo, saved to the account when signed in), Backgammon (local pass-and-play, against the computer at Easy, Normal or Hard, and online
  challenge), Music Timeline (id `hitster`, online room) and card games (Pesten, Mau-Mau,
  Jokeren, Eenentwintigen, Hartenjagen, Klaverjassen and Gin Rummy, against bots or in an online room). The other games are web-only for now
  (`pending-port`, [ADR 0002](../adr/0002-ship-every-game-on-web-and-mobile.md)) and
  not listed; a new game ships on both.
- Music Timeline is never shown under the trademarked name Hitster.
- `packages/core/src/features.ts` decides which games are on the app.
  `apps/mobile/src/features/play/app-games.ts` (`APP_GAMES`) holds exactly those games
  with the app's wiring: it drives the Play tab, Continue, which sessions the app
  opens, and each online game's `create` mutation (`backgammon.create`,
  `hitster.create`, `cardGames.createTable`, `diceGames.createTable`) for `useHostSession`.
- A join for a game the app cannot play opens the web join page in an in-app browser
  (`openWebPage`), never `Linking.openURL`, so the universal link cannot loop
  back into the app.
- The app calls the same Convex functions as web, only via
  `apps/mobile/src/convex/api.ts`. It stores its seats (with a card or dice table's
  seat secret) and local saves in `expo-sqlite/kv-store`, and shares web `/join?token=`
  links. A signed-in player's seat also comes back from their account
  (`sessions.ownSeat`, see [game sessions](game-sessions.md); at a card or dice table,
  with its secret, through `reclaimSeat`, see [card games](card-games.md)). On iOS the
  Production and Preview builds open those links themselves (universal links,
  `apps/mobile/src/lib/app-links.ts`, [ADR 0002](../adr/0002-ship-every-game-on-web-and-mobile.md#universal-links)).
- The join screen offers "Watch only" like the web. In Beat the Clock and Music
  Timeline the host's room menu holds the shared `HostRoomControls` (lock, rename,
  remove, hand over hosting). See
  [presence and host controls](game-sessions.md#presence-and-host-controls).
- The Play tab's Continue list is this phone's saves and seats. A signed-in player's
  open games from any device join it, read from `sessions.listParticipation`; a seat
  the phone holds wins over the account's row, and removing an account game only hides
  it on this phone. A guest keeps the phone-only list.
- Profile opens with the player's avatar (the picker sheet saves it for an
  account or the phone's guest id), then for an account four stats and the 20
  latest finished games from `profile.overview`; each opens
  `(tabs)/profile/results/[sessionId]`. A guest is asked to sign in for those.
  Until Convex answers, Profile shows the last answer this phone kept for the
  same identity (`profile-cache.ts`); leaving or deleting the account drops it.
  `useGuestClaim` (mounted at the root) moves the guest's online seats and
  avatar to the account on sign-in, beside the Sudoku sync below.
- The app starts offline. The splash waits for Clerk, which loads the last
  client it kept (`__experimental_resourceCache` in `app/_layout.tsx`) when the
  network does not answer; without that option an offline cold start hangs on
  the splash. With nothing kept yet (the first offline start after this build
  arrives) it starts signed out until the next start online.
- Sudoku saves on the phone first, so play works offline. A guest's puzzles stay on
  the phone. A signed-in player's puzzles also go to their account through the web's
  `api.sudoku` functions (`saves/sudoku-cloud-sync.ts`, mounted at the root): each
  save carries a cloud link (account, session id once `create` answered, synced or
  not). Guest saves become the account's on sign-in and upload once; nothing is
  removed until the server confirmed. `create` is made idempotent on the phone: a
  create with no answer is first looked up in the account (`listParticipation`, same
  title and givens) before another is sent. A save names the server version its
  board builds on (`baseUpdatedAt`); when another device has saved a newer board,
  `sudoku.saveProgress` refuses it and the phone takes the account's board, also on
  an open game screen (the web does the same). A board solved on the phone still
  completes the puzzle. Opening an account session folds at most five minutes of
  running time into the clock, so a session left running by a killed app does not
  count the idle hours. An open web tab folds its running clock on the server each
  minute (`sudoku.keepClock`), so a web session played on without a board change is
  never lowered by that cap. The Sudoku list shows the account's
  sessions (web ones too) beside the phone's pending puzzles; removing an account
  puzzle only hides it on that device. The web's list shows the account's sessions
  the same way.
- Sudoku input settings (tap cycle, corner-note layout, hints) are kept on the device,
  so a guest's stay there. A signed-in player's also follow them to every device, web
  and phone (`api.sudokuSettings`, shared logic in `@arcadeclub/core/sudoku-input-sync`,
  mounted at the root of both apps): at sign-in the device offers its settings, which
  the account keeps only when it has none, and then takes the account's. A change is
  kept on the device first and also kept as the account's pending change, so one made
  offline is sent once the phone is back online (at the next foreground or app start),
  also after a sign-out and back in; until then the account's older settings do not undo
  it, and a guest's edits in between stay on the device only. Each change names the
  account revision it was made on; one made on an older revision gives way to the
  account's settings, so a resend after a lost answer cannot undo a later change.
  Another account signing in on the device drops a change the previous one never sent.
  Both calls name the account (`expectedSubject`). See
  [ADR 0004](../adr/0004-sudoku-input-settings-sync-offline.md).
- The Sudoku screen opens with today's [daily Sudoku](sudoku-daily.md).
- On iOS, Sudoku scans a paper puzzle from the camera or the photo library
  (`/sudoku/scan`). Apple Vision finds the grid and reads digits on the device
  (local module `apps/mobile/modules/sudoku-scanner`). The rest is JavaScript, so it
  ships as an update. `@arcadeclub/core/sudoku-scan-read` traces the grid's lines,
  so a curled page reads straight, finds each cell's ink, and reads digits with a
  small network next to Vision. It is shared with the web, where tesseract.js
  stands in for Vision. When the lines say the grid is elsewhere in the photo,
  every cell it read is flagged for a check. A photo taken sideways or upside down
  is read upright, as on the web (`@arcadeclub/core/sudoku-scan-orientation`): a
  Killer by where its sums sit, a classic grid by how sure the network is of its
  digits; if that check fails, the photo is read as taken. Measure a change to it
  with the [scan bench](../../apps/mobile/scripts/scan-bench/README.md), which runs on the
  phone's and the web's reader. The
  player checks the grid in the web's verify step before it becomes a classic
  save with `source: "scan"` and no difficulty or solution. A build without the
  module (Android, or an older iOS build on a newer update) hides the entry and
  sends `/sudoku/scan` back to Sudoku.

- **Friends.** Friends, requests, friend links (`/friend?code=…`), host invites in
  every lobby and friends' daily times ship on the phone as on the web, from the same
  `convex/friends.ts` queries. A friend link asks before it sends a request, and one
  opened signed out returns to its screen after sign-in (`src/auth/return-target.ts`).

- **Push notifications** (iOS; Android waits for Firebase credentials). The app
  never asks at launch: the first online game with another person that starts asks once, with one
  line before iOS's sheet, and Profile → Notifications can ask after that. It has
  one switch per push (your turn, someone joins your room, room invites, friend
  requests), saved on the account. The token is registered for the signed-in account
  with the app's language, and released with the server's release key on
  sign-out (`push-provider.tsx`; sign-out waits a few seconds at most, and a
  release that did not land is retried by `PushReleaseRetry`). It names its Clerk
  session too, so a session ended elsewhere (another device, the account portal)
  drops the phone on the server ([auth](auth.md)). A tap opens the room, joins
  an invite's room straight away (the join screen with the reason when the code
  no longer works), or opens Profile. The server rules are in
  [the data model](../../designs/notifications/APP-1238-data-model.md); the web shows
  the same events as a count on the tab title and favicon.

- **Daily Sudoku reminder** (iOS and Android, guests too). Off by default; Profile →
  Notifications turns it on and picks a local time (08:00 at first). The phone
  schedules it itself and keeps the choice on the device; the server never sends
  it. Both get one dated reminder per day for the next 60 days, and none for a
  day that already had one, so a new time or a trip never brings a second that
  day (a repeating trigger can't skip a day). Every launch and return to the foreground tops it up and rebuilds what
  changed time, time zone or language, so no day gets a second one; turning it off
  cancels only its own. Denied permission turns the choice off, a silenced Android
  channel reads off with a way to Settings, a choice the phone cannot store or
  schedule says so, and play stays open. A tap opens
  `/sudoku?open=today`: today's board, or today's result when it is solved
  (`sudoku-reminder.ts`, `use-sudoku-reminder.tsx`,
  [the decision](../../designs/notifications/APP-2225-reminder.md)).

## Acceptance

- `scripts/app-links.test.ts` and `apps/mobile/src/lib/app-links-config.test.ts`
  (claimed links, the AASA file, and each variant's associated domains),
- `apps/mobile/src/features/sudoku/saves/sudoku-cloud-sync.test.ts` and
  `sudoku-save-store.test.ts` (offline, retry, idempotent create, guest saves,
  upload before removal, a refused stale save), and
  `apps/mobile/src/features/sudoku/play/use-opened-save.test.tsx` and
  `sudoku-play-screen.test.tsx`,
- `apps/mobile/src/features/play/app-games.test.ts` (including that `APP_GAMES`
  matches the games `features.ts` lists on mobile),
  `apps/mobile/src/features/sessions/session-links.test.ts`,
  `apps/mobile/src/features/sessions/session-seats.test.ts`, `convex/push.test.ts`,
  the tests in `apps/mobile/src/features/notifications` and the tests in
  `apps/mobile/src/features/sudoku/scan` pass.
