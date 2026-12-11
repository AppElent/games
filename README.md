# Arcade Club

Arcade Club is a real-time games web app built with TanStack Start, Clerk, and Convex.

## Features

- Room games with a host screen and player phones: Live Quiz, Music Timeline, Signal Words, and card and dice games.
- Two-player challenge links: Backgammon, Chess and Connect Four.
- Solo puzzles: Sudoku (classic, killer, binary), Word Links and Squad Surge.
- Guest-friendly joining with signed-in ownership for saved sessions.
- An Expo mobile app (`apps/mobile`) that shares rules and text through `packages/core`.

## Tech Stack

- React 19 and TanStack Start
- Convex real-time backend
- Clerk authentication
- Tailwind CSS v4
- Biome and Vitest
- Cloudflare Workers deployment

## Setup

This project uses [pnpm](https://pnpm.io) — never npm or yarn.

1. `pnpm install`
2. `pnpm env:apply local --only file` writes `.env.local` and `apps/mobile/.env.local` from Infisical, with the URL of the shared dev deployment, and `pnpm exec convex dev` adds the Convex deployment it selects. A worktree runs `node scripts/workspace.mjs prepare` instead. T3 Code runs only the "Prepare worktree" action saved on its project; `t3.json` is what its import button copies. That action uses the shared dev deployment. For a deployment of its own, a worktree runs `node scripts/workspace.mjs clean`, then `node scripts/workspace.mjs prepare --backend cloud`. See `docs/runbooks/environment.md`.

## Development

Run Convex and Vite together, watching both:

```bash
pnpm run dev:watch
```

Or push Convex functions once and run Vite alone:

```bash
pnpm run dev:all
```

## Verification

```bash
pnpm verify
pnpm run build
```

## Deployment

Deploys to Cloudflare Workers via Wrangler: every merge to `main` ships staging (`games-staging`, `arcade-club-stg.appelent.nl`), then production (`games`, `arcade-club.appelent.nl`), each with a smoke check on `/version`. `games-dev` is the dev environment. See [Deploy](docs/runbooks/deploy.md).

```bash
pnpm run deploy:dev          # builds and deploys the games-dev Worker, values from Infisical
pnpm run deploy:staging      # staging Convex + games-staging Worker; CI does this on merge
pnpm run deploy:production   # production Convex + games Worker; CI does this on a manual run
```

Pull requests labelled `preview:web` get an isolated preview (per-PR Convex backend + Cloudflare Worker) via `.github/workflows/preview.yml`.
