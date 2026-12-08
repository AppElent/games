# Art contact sheet: final study

Four new game illustrations and 24 avatars. The illustrations ship with the Today home and game entry in [APP-1232](https://linear.app/appelent/issue/APP-1232) (R1); the avatars ship with the profile in [APP-1233](https://linear.app/appelent/issue/APP-1233) (R3).

- Visual: [contact-sheet_final.html](contact-sheet_final.html) (deciding round: [contact-sheet_round1.html](contact-sheet_round1.html)).
- Approved 2026-12-08 with [APP-1230](https://linear.app/appelent/issue/APP-1230) round 1; shared decisions, brief changes and the design QA rule are in [the approval](../app-1230_approval.md). Review page with light and dark screenshots: [Claude Artifact](https://claude.ai/artifact/8HSEgzn2DvT9WuVz4vSn64). Source: [`app-1230-sources/pages/`](../app-1230-sources/pages/) plus `kit.css` and `kit.js` (tokens, illustrations, avatars, the shared game card).
- Licence: all four illustrations and all 24 avatars are original vector work drawn for Arcade Club in APP-1230. No stock art, icon set, font glyph or reference image was traced or copied. © AppElent, shipped under the app's own licence.

## Illustrations

| Game | Hue | Metaphor |
| --- | --- | --- |
| Sudoku | cyan | a grid with solved cells |
| Backgammon | orange | the board, points and two checkers |
| Music Timeline | pink | a record, a song card and a timeline |
| Beat the Clock | amber | a stopwatch with the first sweep |
| Card Club | green | existing felt art (`cards-hub-screen.tsx`), unchanged |
| Dice Club | orange | existing felt art (`dice-hub-screen.tsx`), unchanged |

- Style: flat, two-tone (the art hue plus ink), no text, `viewBox 0 0 120 120`. Must read at 48px and at 320px; both sizes and the 64px home-card size are drawn.
- The illustration keeps its bright art hue (`ART_HUE` in `kit.js`: cyan `#22d3ee`, green `#34d399`, pink `#f472b6`, orange `#fb923c`, amber `#fbbf24`, violet `#a78bfa`) and ink in both themes; only the Dim tile behind it follows the theme.
- Backgammon and Dice Club share orange; the board tells Backgammon apart from dice on felt.

## Avatars

- 24 motifs, ink on a hue disc, `viewBox 0 0 64 64`: cat, bear, fox, owl, frog, rabbit, panda, robot, ghost, alien, octopus, chick, rocket, planet, star, moon, sun, bolt, crown, die, cactus, mushroom, headphones, pawn.
- The player picks a motif and one of the six catalog hues. Until they pick, the hue comes from their name (`hueFor` in `kit.js`: a stable hash over the six hues) and the disc shows their initial.
- Drawn at 64, 40, 32 and 24px.

## Implementation notes

- Ship each as an SVG component with fixed fills (art hue and ink): `react-native-svg` on the phone, inline SVG on the web, from one shared source (for example `packages/core` or `apps/mobile/assets/art/`). The path data is in `kit.js` (`GAME_ART`, `AVATARS`); copy it, don't redraw.
- Illustrations are decorative (`aria-hidden`); the card title names the game. An avatar's accessible name is the player's name.

## States

All six phone games at 320px, 48px and 64px; 24 avatars at 64px on rotating hues, then at 40, 32 and 24px. Light and dark.
