---
type: decision
description: Read before changing how Sudoku input settings sync to the account, or adding another write that must survive having no signal.
version: 1.1.0
status: accepted
date: 2026-12-29
---

# Sudoku input settings keep one unsent change through no signal

A signed-in player's Sudoku input settings (tap cycle, corner-note layout,
hints) follow them to every device (APP-2196). Players change them mid-puzzle,
often on the phone without signal, and the change must still reach the account
after an app kill. Convex's own client queue lives in memory, so the
[offline writes standard](../standards/convex-query-caching/offline-writes.md)
counts this as a durable outbox: an exception for this one feature.

The shared store, `@arcadeclub/core/sudoku-input-sync`, used by web and phone:

- **Writes covered:** `api.sudokuSettings.setInputSettings`, and the first
  `claimInputSettings` at sign-in. Nothing else in the app queues writes.
- **One entry, not a queue.** Settings are one whole value, so the device keeps
  only its latest unsent change in a sync mark beside the settings, named by
  the account it was made under and the account revision it was made on. A
  newer change replaces it. The mark carries a shape version (`v`); one of
  another version is ignored, never misread. The board shows the change at
  once; storage is best-effort, and a device that cannot store keeps the mark
  in memory until the app closes.
- **Conflicts and lost answers:** compare-and-set on the row's `revision`,
  which starts at the row's creation time, so a row made again after a
  deletion never reuses an old revision. A change made on an older revision is
  refused (`applied: false`) and the account's settings win on the device.
  Each change carries a random token that the row keeps with the change saved
  last, and the mark remembers the tokens it sent: when an answer was lost,
  the refusal names the token, so the device recognises its own saved change
  and sends a later one on top of it instead of dropping it. A replay of a
  saved change is refused like any stale one, so it never undoes a later one.
- **Sign-in:** a change made before the device's claim for the account
  answered is what the claim offers, never settings a guest chose afterwards.
  If the account already has settings, they win, as they do at any sign-in. A
  change made while the claim is on its way goes out after it. The claim
  carries a token too, which the row keeps when the claim creates it, so a
  change made while a claim answer was lost still goes out after a restart
  (APP-2341). When the account reports no settings although the device claimed
  for it, as after its Arcade Club data was deleted, the device claims again.
- **Auth:** both calls carry `expectedSubject`, so the server refuses an entry
  for any other account. The device learns of a sign-out or account switch as
  soon as Clerk does; an answer still on its way for the old account then
  leaves the device's settings alone. A change waits through a sign-out and
  goes out at the next sign-in of the same account; guest edits in between
  stay on the device. Another account signing in on the device drops the
  previous account's unsent change.
- **Still needs the connection:** the first claim, and taking settings saved on
  another device.

## Consequences

- No pending signal, refusal message or sign-out warning, which the standard
  asks of an outbox. A lost settings change costs one toggle, and the player
  sees the settings that won on the board they are playing.
- The `sudokuInputSettings` row carries `revision`, raised by every saved
  change, and `token`, which the account export leaves out.
