# APP-1230 approval: home, game art, profile, party night and results

Eric approved round 1 on 2026-12-08 ("Goedkeuren") for [APP-1230](https://linear.app/appelent/issue/APP-1230). One approval covers every study below and the art contact sheet. Nothing here is built yet; each build issue builds from its companions.

| | |
| --- | --- |
| Review page (all studies, light and dark screenshots) | [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64) |
| Design system | [Arcade Club](https://claude.ai/artifact/HuGmGETj8chqaDtXGGqwsw) and `DESIGN_SYSTEM.md` |
| Builds on | [Party games](party-games/README.md) (room and join, Beat the Clock), approved 2026-11-13 |
| Study sources | [app-1230-sources/](app-1230-sources/README.md): `node designs/app-1230-sources/build.mjs .` regenerates every `_final.html` |
| Deciding round | `*_round1.html` beside each final |

## Studies

Build from the companion; open the `_final.html` (both themes are drawn side by side) as the visual reference.

| Study | Companion | Builds in |
| --- | --- | --- |
| Today home | [home/today-home_final.md](home/today-home_final.md) | [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1) |
| Game entry hue header | [home/game-entry_final.md](home/game-entry_final.md) | [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1) |
| Art contact sheet (4 illustrations, 24 avatars) | [art/contact-sheet_final.md](art/contact-sheet_final.md) | Illustrations in [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1); avatars in [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3) |
| Profile / My games | [profile/profile_final.md](profile/profile_final.md) | [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3) |
| Party landing pages | [party-night/landing_final.md](party-night/landing_final.md) | [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4) |
| `/tv` code entry and TV screen | [party-night/tv_final.md](party-night/tv_final.md) | [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4) |
| Phone party room (lobby, turn, reveal, reactions) | [party-night/phone-room_final.md](party-night/phone-room_final.md) | [APP-1234](https://linear.app/appelent/issue/APP-1234) (R4); avatar picker in [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3) |
| Shared results screen | [results/results_final.md](results/results_final.md) | [APP-1240](https://linear.app/appelent/issue/APP-1240) (R10) |

## Decisions approved with round 1

1. **Hues per game.** The six phone games use the phone's game tints on both platforms: Sudoku cyan, Backgammon orange, Music Timeline pink, Beat the Clock amber, Card Club green, Dice Club orange. Web-only games keep the `DESIGN_SYSTEM.md` mapping. This resolves the difference with `DESIGN_SYSTEM.md`, which maps Backgammon and Card Games to pink and Dice Games to amber; the R1 build that adopts it updates that paragraph.
2. **Illustrations keep their bright hue and ink in both themes.** Only the Dim tile behind them follows the theme.
3. **Putting a room on a TV:** open `/tv` and type the room code. No pairing, no account; the TV is a read-only viewer.
4. **Changes to the approved party room study:** avatars and player hues in the lobby, a Show on TV button with its sheet, a player identity card with Change, and five reactions. Everything else in the room study is unchanged.
5. **Studies live as local HTML** in `designs/<area>/` with the review page as a Claude Artifact, instead of canvas pages named `APP-1230 <screen>`.

## Changes to the design brief

- Point 1 above changes the web hue of Backgammon (pink to orange), Card Club (pink to green) and Dice Club (amber to orange); the brief said "keep today's mapping", and the phone mapping wins for the six phone games.
- The party room study (2026-11-13) gains the four additions in point 4.
- The Today home differs from [APP-1232](https://linear.app/appelent/issue/APP-1232)'s text in two places: **New here?** offers three starting games (Music Timeline, Daily Sudoku, Backgammon) instead of the three ticking steps (set your name, play today's Sudoku, got a code? Join), and Party night cards carry no per-card "Join with a code" (joining stays in the Join tab and the web join panel). The drawn design is what Eric approved; the R1 build follows it, or raises the steps with Eric before building if they are still wanted.
- No other change: the `--tv-*` ramp (room code 120/800, display 72/800, title 48/800, body 32/600, caption 24/600; nothing under 24px, edge padding at least 64px), cards (radius 18, 1px line, no shadow or blur), Dim fills without gradients, illustration style and motion timings stand as briefed.

## Design QA rule for every build PR (R1, R3, R4, R10)

Each build PR attaches screenshots in light and dark of every screen it changes, on iPhone SE and iPhone Pro Max, the web at 390px and 1280px, and (R4) the TV at 1920×1080, and lists every difference from the approved study, each marked agreed deviation or to fix ([design studies](../docs/standards/design-studies.md#verify)).
