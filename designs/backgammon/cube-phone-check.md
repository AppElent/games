# Doubling cube on a phone: simulator check (APP-2296)

iPhone Air simulator (iOS 27), dev client, local backgammon with the doubling cube
on. Screenshots in [`cube-phone-check/`](cube-phone-check/).

| State | Default text | Larger text (accessibility-large) |
| --- | --- | --- |
| Double control | `portrait-double.png`, `landscape-double.png` | `portrait-large-double.png`, `landscape-large-double.png` |
| Take/Pass offer | `landscape-offer.png` | `portrait-large-offer.png`, `landscape-large-offer.png` |
| Stake swatch and line | `landscape-stake.png` | `landscape-large-stake.png` |

Every control is fully visible, unclipped and tappable. At accessibility-large in
landscape the turn panel is taller than the screen, so Roll and Double start below
the fold; the panel scrolls to them (the landscape-large shots are scrolled). That is
reachable, not a fault, and is filed as APP-2325.
