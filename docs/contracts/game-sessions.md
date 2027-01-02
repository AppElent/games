---
type: contract
description: Read when changing how online games create, join, seat, start, finish or reopen a session, or how a game route renders.
version: 1.13.0
status: current
---

# Game sessions

Every online game shares one session model, so hosting, joining and seat checks work
the same in each game and on web and mobile. To add a game, use the `add-new-game`
skill.

## Behavior

- All online games share one `gameSessions` + `sessionParticipants` pair of tables
  (`convex/schema.ts`). Game ids, join modes (`room` code, `challenge` share link,
  `solo`) and auth policies are `as const` arrays in `packages/core/src/games.ts`, and
  the Convex validators derive from them.
- Word Links and Squad Surge play locally with no session.
- Each game's Convex module (`convex/<game>.ts`) owns its state table, keyed by
  `sessionId`, and creates session, host and state in one `create` mutation through
  `convex/lib/hostedSession.ts`.
- `convex/lib/gameSession.ts` is the one owner of loading, starting, finishing,
  cancelling and reopening a session. The two-seat games (backgammon, chess, connect four) share
  seats, turns and rematches through their `Duel` descriptor in `convex/lib/duel.ts`.
- The server stores a session title of at most `MAX_TITLE_LENGTH` (80) and a player
  name of at most `MAX_PLAYER_NAME_LENGTH` (32) characters, both in
  `packages/core/src/sessions.ts`. Hosting and joining cut a longer one with
  `trimToLength`, never refuse it: installed phone builds have no error to show.
  Only `sessions.rename` refuses.
- Rules live in `packages/core` (`@arcadeclub/core`, pure, no dependencies), which
  throws `GameRuleError`. Convex wraps rule calls in `rules()` and throws keyed
  `gameError(code)`; clients localize the code from `serverErrors`. Chess rules wrap
  `chess.js` in their own package, `packages/chess` (`@arcadeclub/chess`), so core
  stays dependency-free.

### Joining and seats

- Joining goes through `sessions.joinByCode` (room code) or `sessions.joinByToken`
  (share link). Both admit a `sessionParticipants` row via `convex/lib/join.ts`, whose
  `ON_JOIN` map holds each game's hook (seating a challenger, claiming a card seat), so
  `convex/sessions.ts` names no game.
- A room admits at most `MAX_ROOM_PARTICIPANTS` (50, `@arcadeclub/core/sessions`)
  participant rows, players and spectators together and kicked rows included;
  `admitParticipant` answers a newcomer past it with `roomFull` on both routes
  (APP-2292). An identity that already has a row reclaims it at the cap. Joins
  per guest id are not rate limited: made-up guest ids would defeat that, while
  the cap bounds what one room costs.
- Participants are signed-in users (`userId`) or guests (`guestId`, generated
  client-side). Hosting or joining signed out needs the `guest_<uuid>` every client
  makes (`requireGuestProof`, else `guestIdInvalid`). Read identity with `getOptionalUserId`/`requireUserId` from
  `convex/lib/auth.ts`.
- Hosting a room needs an account (`signInToHost`), except the games whose
  `GAME_SESSION_POLICY` entry sets `guestHost` (Beat the Clock, Music
  Timeline), which a guest hosts with their guest id within the guest limits
  in `@arcadeclub/core/guest-hosting` (APP-1285,
  [data model](../../designs/guest-hosting/APP-1285-data-model.md)): one open
  room per guest (`guestRoomOpen`) and `GUEST_ROOMS_PER_HOUR` new guest rooms
  across everyone (`guestHostingFull`), both counted in `guestRooms`. The
  hourly `guestRooms.expire` cancels a guest room with no sign of play for
  `GUEST_ROOM_IDLE_MS` (`completedReason: "abandoned"`), and a cancelled
  room takes no more moves (`requireNotCancelled`). The host seat, not
  `hostUserId`, makes an open guest room: handing a room to a guest or
  reopening it with Play again tracks it too (`trackGuestHost`), and the
  legacy `sessions.create` refuses a guest outside solo games. Neither a
  handover nor Play again counts toward the cap. Handing a room of another
  game to a signed-out player is unchanged and unlimited. Signing in
  mid-session hands the room to the account through `profile.claimGuest`, and
  no limit applies from then on. When the account already has a seat in the
  room, hosting moves to that seat (`moveHost`, as `sessions.transferHost`
  does) and the guest's seat plays on as a player with its team and progress,
  in any game and unless the host removed that seat (APP-2218). A room handed
  to a guest before guest hosting shipped gets its row from the deploy-run
  migration `trackHandedGuestRooms` (`convex/migrations.ts`). Signed out, `guestRooms.hosting` tells the
  party landing pages and room settings (web `HostGate`, phone
  `useHostSession`) to show "Sign in to host right now" while the cap is full.
  A guest refused a second room (`guestRoomOpen`) gets no retry: the room
  settings (web `GuestLimitActions`, phone `guest-limit-actions`) offer "Back
  to your room" through `guestRooms.openRoom` (its guest id is the proof) and
  sign-in, until that room closes; then the refusal clears and Create returns
  (`useGuestRoomLimit`). At the hourly cap `HostGate` shows sign-in instead.
- Joining has no limit of its own, apart from hosting's: the same identity
  joining again gets its own row back (`admitParticipant`), so repeats add
  nothing; each new guest id adds a seat up to `MAX_ROOM_PARTICIPANTS`, with no
  rate limit. The host's defences are the lock and removing a player.
  Guest hosting adds no new join path, so it needs no throttle of its own
  (APP-2218, [data model](../../designs/guest-hosting/APP-1285-data-model.md#joining)).
- Participant ids are public, so every call acting for a seat takes `seatArgs` and
  proves the seat is the caller's with `requireOwnParticipant` (or `requireHost`) from
  `convex/lib/gameSession.ts`: the same account, or for a guest, the same guest id.
  Match a guest id only through `isGuestRowOf`, which never matches a guessable id, nor
  a row with a `userId`: on a shared browser a guest and an account send the same
  guest id.
- A client finds its seat with `sessions.ownSeat`: the seat it holds while that seat
  is the caller's, else the signed-in account's own row in the session. So an
  account keeps its seat across sign-out and sign-in, a new tab or another device,
  and another account's seat left in the tab never stands in for it. A guest's seat
  is only ever the one its client holds. Web (`useSeat`) and mobile
  (`useSeatedSession`) both use it.
- Every current client sends `supportsDoublingCube: true` to `sessions.ownSeat` and
  `sessions.joinByToken`. A client that leaves it out (an installed phone build from
  before the cube) gets no player's seat back from either in a backgammon game with
  the cube: `ownSeat` answers null and a join or rejoin raises `updateToPlayCube`, so
  it never sits at a board where it cannot answer a double. Asking to watch does not
  get round this: a spectator join that would hand back the account's player seat
  raises `updateToPlayCube` too. Watchers, other games and
  backgammon without the cube ignore the flag (`needsCubeUpdate` in
  `convex/lib/duel.ts`). Every backgammon seat mutation (`rollDice`, `applyMove`,
  `endTurn`, `offerDouble`, `answerDouble`, `rematch`) accepts the flag too, and
  current web and phone clients send it through `withCubeClient`. The server does
  not refuse a call without it yet: installed cube-capable phones leave it out on
  those calls until their update arrives. Once they send it, a cube game's call
  without it raises `updateToPlayCube` (APP-2322), which shuts out an old phone that
  still holds a watcher id its account later turned into a player seat on web.
- A seat carries the player's avatar and hue (`playerProfiles`, through
  `profile.save`), copied in by `insertParticipant`. Saving a new avatar patches
  the player's open seats; a finished game keeps the avatar it was played with.
  A guest's profile is keyed by its unguessable guest id. Table views return
  `avatar` and `hue` per seat; a client draws them with
  `@arcadeclub/core/avatars` and falls back to the name's initial on its hue.
- On sign-in both clients call `profile.claimGuest` in pages until `done`: it
  moves the device's guest seats (finished games and Sudoku saves) and its
  avatar to the account. It skips a session the account already sits in, and
  an account's own avatar wins over the guest's. Stats and recent games come
  from `profile.overview`, built by `buildProfileStats` from the latest 1,000
  seats ([data model](../../designs/profile/APP-1233-data-model.md)).

### Presence and host controls

- Every open screen of a game played with others online (`GAMES_WITH_HEARTBEAT`: rooms,
  card and dice tables, and two-seat matches) sends `sessions.heartbeat` for the seat
  it holds, unless the host removed it; the server takes it only from the seat's owner. On web a room screen gets it from `useRoomPresence` and a
  two-seat match from `useDuel`; on the phone from `useHeartbeat`. Only a screen in front
  sends it, and only while connected: a hidden web tab and a backgrounded phone app
  send nothing, so that player counts as away everywhere `lastSeen` is read (pushes,
  "Away", the autopilot guard, friends' rooms). That keeps `lastSeen`
  fresh, which the friends list reads to show a friend's open room. A friend's open
  lobby comes with its join code, or a two-seat game's share link while its second
  seat is free, so the friend row offers Join.
- In a Beat the Clock or Music Timeline room and at every card and dice table, others
  see a player as away once `lastSeen` is older than `SEAT_SILENT_AFTER_MS`. "Away" is
  worked out from `lastSeen` on each client and never stored; the rule and its timings
  are in `@arcadeclub/core/presence`.
- Those screens show "Reconnecting…" while the Convex connection is down for more than
  a second.
- The host can lock, rename, remove a player and hand over hosting through
  `convex/sessions.ts`. A locked room refuses newcomers (`roomLocked`) and still lets
  its own players back in. A removed player keeps a marked row (`kickedAt`), which is
  how their screen knows to say so, and cannot rejoin (`removedByHost`). Music Timeline
  gives them no more turns, leaves them out of the standings, and an answer they had
  locked wins nothing (in co-op it still counts for the team); its recap then says the
  active player was removed (`activeRemoved`). Bluff dice still deals them in.
- Handing over hosting moves `role`, and moves the creator's `seat: "host"` with it; a
  game seat such as a team stays where it is. Handing it to yourself is refused
  (`participantNotFound`). Player lists label a `"host"` seat by
  role, so an older room whose former host still holds that seat reads right.
- The host can cancel a game still in its waiting room (`sessions.cancel`, through
  `cancelSession`): it becomes `cancelled`, joining by code or link then fails as for
  a finished game, `startSession` refuses it (`gameCancelled`), and it leaves every
  player's Continue list. A game that has started cannot be cancelled
  (`gameAlreadyStarted`). Every bundle and table names its session's `status`, so an
  open room on web (`SessionBundleRoute`, the card and dice tables) and on the phone
  (`useRoomClosed`) turns into a "host cancelled this game" screen with a way back to
  the games, as a removed player's does. On web and the phone, removing a game from
  Continue cancels it for the host of a waiting room; anyone else only hides it on that
  device, and the game carries on. Every Continue card on both platforms has a visible
  remove button (✕) that asks first; on the phone, long press and the screen reader's
  actions offer the same. On web, removing a puzzle takes it off the browser's puzzle
  list (as the Sudoku page's remove does) and removing a backgammon save deletes it.
  On the phone, removing a saved puzzle or match deletes the save.
- A watcher joins with `asSpectator` and sees no game actions.
- Play again keeps the room: the game's mutation deals anew to everyone still in it and
  calls `reopenSession`, so the session, code and seats stay the same.
- Finishing a session (`finishSession`) records who played it for each account in
  `playedGames`, which recent players read, and Play again leaves that record alone.
  Finishing, cancelling or idling out a room deletes its invites
  ([data model](../../designs/profile/APP-1233-data-model.md), APP-2153).

### Web client

- `src/lib/games/catalog.ts` lists every game with its route and `sessionPath` (where
  a seated player plays, used by `/join`). Display text is in
  `packages/core/src/i18n/*/catalog.ts`; `getLocalizedGame` joins the two.
- A tab's seat per session is `src/lib/games/seat.ts`. `NewGamePage`/`useHostSession`
  host a game, `SessionBundleRoute` renders a session route off the game's
  `getBundle`, and `useGameAction` runs mutations with localized errors.
- Every game runs fullscreen: game routes set `staticData: { fullscreen: true }`
  (typed in `src/lib/router-static-data.ts`), which `src/routes/__root.tsx` reads to
  hide the header and footer. Screens render inside `FullscreenGameShell`
  (viewport-filling, pause menu), `FullscreenGamePage` (scrolling lobbies and forms) or
  `FitScale` (fixed-size boards scaled to the viewport), all in
  `src/components/games/`.

### Friend invites

- The player in a session's host seat (`hostParticipantId`) can invite a friend or
  someone they finished a game with to an unlocked lobby or active room with a join
  code (`friends.invite`, at most 10 an hour). The invite only carries the room's join
  code to the recipient, who joins through the normal join flow; a seat or a removal
  in that session hides or refuses it. Rules: `designs/profile/APP-1233-data-model.md`.

## Out of scope

- Card-game tables, which add a seat secret: [card games](card-games.md).

## Acceptance

- `convex/sessions.test.ts` and each `convex/<game>.test.ts` cover create, join and
  seat checks; `convex/guestRooms.test.ts` covers guest hosting and its limits; `src/lib/games/__tests__/{seat,use-host-session,use-game-action,catalog}`
  cover the web client.
