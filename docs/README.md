# Docs map

Each document's frontmatter `description` says when to read it. Types and locations
follow the [documentation standard](standards/documentation.md).

| Folder | Holds |
| --- | --- |
| [`contracts/`](contracts/) | How a feature behaves: [game sessions](contracts/game-sessions.md), [card games](contracts/card-games.md), [dice games](contracts/dice-games.md), [daily Sudoku](contracts/sudoku-daily.md), [auth](contracts/auth.md), [mobile app](contracts/mobile-app.md) |
| [`runbooks/`](runbooks/) | Project facts for repeatable tasks: [verification](runbooks/verification.md), [deploy](runbooks/deploy.md), [environment](runbooks/environment.md), [mobile](runbooks/mobile.md), [Sentry](runbooks/sentry.md) |
| [`standards/`](standards/) | Shared standards installed by the toolkit; never edited here |
| [`adr/`](adr/) | Decisions, below |
| [`records/`](records/) | Evidence a contract or decision cites |

## Decisions

- [0001: Build card games from rule families and per-game config](adr/0001-card-games-use-rule-families-and-config.md)
- [0002: Ship every game on web and mobile](adr/0002-ship-every-game-on-web-and-mobile.md)
- [0003: Run dice games on the card games' table machinery](adr/0003-dice-games-share-the-table-machinery.md)
- [0004: Sudoku input settings keep one unsent change through no signal](adr/0004-sudoku-input-settings-sync-offline.md)
