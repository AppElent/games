---
type: design
description: Read when changing where backgammon's cube Take and Pass buttons sit on web.
status: current
---

# Backgammon cube answer on a small screen (APP-2295, APP-2321)

The web board renders at 1060 px and scales down to fit. On a 390 × 844 portrait phone
that left the in-board Take and Pass at about 23 × 12 px, and on an 844 × 390 landscape
phone at about 32 × 18 px, so a mistap on Pass could end the game.

**Decision:** below `lg` (1024 px), on a portrait screen or on a touch screen
(`pointer: coarse`) in landscape, Take and Pass sit under the scaled board at full size
(`BackgammonCubeAnswer`, at least 128 × 48 px, 24 px apart), and the board hides its own
pair. A landscape window with a mouse, and desktop, keep the in-board pair. Full-size,
separated targets were preferred over a pass confirmation: no extra step for the common
case, and nothing new to dismiss.

In landscape the row costs the board about 60 px of height while a double waits; the
board still fits whole, with no page scroll. Floating the pair over the board's side
gutters was rejected: on a 667 × 375 phone those gutters are too narrow for two
44 px targets apart from each other.

| Viewport | Take / Pass | Screenshot |
| --- | --- | --- |
| 390 × 844 portrait | 128 × 48 px under the board | `cube-answer-touch_final/web-phone-portrait-redouble.png` |
| 844 × 390 landscape, touch | 128 × 48 px under the board | `cube-answer-landscape_final/web-phone-landscape-redouble.png` |
| 667 × 375 landscape, touch | 128 × 48 px under the board | `cube-answer-landscape_final/web-phone-landscape-small-redouble.png` |
| 844 × 390 landscape, mouse | in-board, unchanged (≈ 32 × 18 px) | `cube-answer-landscape_final/web-laptop-landscape-mouse-redouble.png` |
| 1280 × 800 desktop | in-board, unchanged (65 × 37 px) | `cube-answer-touch_final/web-desktop-redouble.png` |

Only one pair is ever displayed: the other is `display: none`, so keyboard and screen
reader users reach exactly one Take and one Pass.
