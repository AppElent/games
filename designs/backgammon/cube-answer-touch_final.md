---
type: design
description: Read when changing where backgammon's cube Take and Pass buttons sit on web.
status: current
---

# Backgammon cube answer on a portrait screen (APP-2295)

The web board renders at 1060 px and scales down to fit. On a 390 × 844 portrait phone
that left the in-board Take and Pass at about 23 × 12 px, so a mistap on Pass could end
the game.

**Decision:** on a portrait screen narrower than `lg` (1024 px), Take and Pass sit under
the scaled board at full size (`BackgammonCubeAnswer`, at least 128 × 48 px, 24 px
apart), and the board hides its own pair. Landscape and desktop keep the in-board pair.
Full-size, separated targets were preferred over a pass confirmation: no extra step for
the common case, and nothing new to dismiss.

| Viewport | Take / Pass | Screenshot |
| --- | --- | --- |
| 390 × 844 portrait | 128 × 48 px under the board | `cube-answer-touch_final/web-phone-portrait-redouble.png` |
| 844 × 390 landscape | in-board, unchanged (≈ 32 × 18 px) | `cube-answer-touch_final/web-phone-landscape-redouble.png` |
| 1280 × 800 desktop | in-board, unchanged (65 × 37 px) | `cube-answer-touch_final/web-desktop-redouble.png` |

Only one pair is ever displayed: the other is `display: none`, so keyboard and screen
reader users reach exactly one Take and one Pass.
