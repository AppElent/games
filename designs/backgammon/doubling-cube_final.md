---
type: design
description: Read when changing the optional doubling cube in backgammon: its rules, scoring, storage or controls.
status: current
---

# Backgammon doubling cube (APP-2226)

An optional doubling cube for a single game, on web and phone, in local, computer and
online play. Simple play stays the default: with the cube off, a game plays and ends
exactly as before, with no points shown. Multi-game matches and real stakes are out of
scope. The rules live in `packages/core/src/backgammon-cube.ts`.

## Rules

| Topic | Rule |
| --- | --- |
| Opt in | Off by default. Local and computer games: the **Doubling cube** option (gear menu on web, Options on the phone). Online: **Play with the doubling cube** when the challenge is created; a rematch keeps the choice. |
| Start | The cube shows 1 and sits in the middle: either player may turn it. |
| Offer | Only the player to move, before rolling, once the opening roll is played, while they own the cube or it is in the middle, and below 64. The offer is a button (**Double to N**) beside Roll. |
| Doubles | Rolling matching dice gives four moves and never touches the stake. Offering a double is a separate action before the roll. |
| Answer | Play pauses. The other player sees the stake and who offered, and answers **Take** or **Pass**. Nobody may roll, move or end the turn meanwhile. |
| Take | The stake doubles and the taker owns the cube. The doubler then rolls. Only the owner may redouble on a later turn. |
| Pass | The game ends at once. The doubler wins the stake **before** the offer. |
| Bearing off | The winner scores the cube value × 1 (single), × 2 (gammon: the loser bore off none) or × 3 (backgammon: the loser bore off none and still has a checker on the bar or in the winner's home board). |
| Not included | Jacoby rule, beavers, the Crawford rule and resigning for a gammon: these belong to money or match play. |

Both players see the same final sentence, such as "Black wins 4 points with a gammon."
or "White passed the double. Black wins 2 points." (`cubeResultMessage`).

## Edge cases

- **Auto-roll:** with the cube on, auto-roll waits at the start of a turn while the player
  could double, and rolls on a take. It rolls as before once the player cannot double.
- **Undo:** an offer clears the undo history, so a settled stake is never undone.
- **Option lock:** the Doubling cube switch locks once the cube has been offered or turned.
- **Computer:** it offers a double with a race lead of 8% or more of its pip count (9% to
  redouble) and takes unless it trails by more than 12%. It answers the player's offer
  after its usual pause.
- **Online:** the offer is stored on the game (`cube.offeredBy`, `cube.offeredAt`), so a
  reconnecting phone or browser sees the same offer. An answer names the offer by its
  `offeredAt`; one sent for an earlier offer, such as a queued answer from a phone that was
  offline, is refused (`doubleAlreadyAnswered`). A pass finishes the game in the same
  mutation; a second answer finds it finished and is refused (`gameAlreadyFinished`), so it
  ends once. `rollDice`, `applyMove` and `endTurn` refuse with `answerDoubleFirst` while an
  offer waits.
- **Switching the cube off** in a local game while auto-roll held the roll back rolls for the
  waiting player at once.

## Compatibility and rollback

- **Saved local games** have no `cube`, so they keep their rules and controls; parsing
  sets `doublingCube` from whether a cube is saved.
- **Online rows** gain an optional `cube` object; `backgammonMoves` gains three move types
  and an optional `cubeValue`. Rows without a cube play as before.
- **Installed phone builds** call `create` without `doublingCube` and get a game without
  the cube. Current clients join a share link with `supportsDoublingCube: true`; an installed
  build leaves it out, and the server refuses to seat it in a cube game (`updateToPlayCube`),
  so it can never hold a seat it cannot play. It may still watch, and games without the cube
  seat it as before.
- **Schema step:** widen. New optional fields only (`cube`, `cube.offeredAt`, `cubeValue`) and
  three new `moveType` values; no backfill and no narrow step planned.
- **Rollback:** do not revert to the old schema or move-type list while any row holds a cube
  or a `double`/`take`/`pass` move: Convex refuses a schema that existing documents break.
  Roll back in two steps instead:
  1. Stop new cube games: hide the cube switch and challenge option, have `create` ignore
     `doublingCube`, have `rematch` write no cube (`cube: undefined`), and have a local
     new game or reset clear the `doublingCube` option, which a reset otherwise keeps. Keep the widened
     schema, `BACKGAMMON_MOVE_TYPES` and the cube handlers, so games already in play still
     settle.
  2. Drain: wait until no unfinished `backgammonGameStates` row of a live session holds a
     cube. A cancelled or abandoned challenge never finishes, so leave those rows to the
     cleanup in step 3 instead of waiting on them.
  3. Later, in a reviewed cleanup, unset `cube` on `backgammonGameStates`, delete the
     `double`/`take`/`pass` moves, then narrow the schema and remove the code.
