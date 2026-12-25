---
type: runbook
description: Read when running the dev server, the checks, or verifying a web change in Arcade Club.
version: 1.2.1
---

# Verification

Project commands for the [verification standard](../standards/verification.md). The
`verify` skill holds the route → module map for driving a change in the browser; the
[mobile runbook](mobile.md) covers the phone app.

## Project facts

| Command | Does |
| --- | --- |
| `pnpm run dev:watch` | Convex (watching) and Vite together; use while editing `convex/` |
| `pnpm run dev:all` | Convex pushed once, then Vite; functions won't re-sync on edit |
| `pnpm run generate-routes` | `tsr generate`; run after adding or removing files under `src/routes/` |
| `pnpm verify` | The one-command local check: `check`, `typecheck` and `test` in order; stops at the first failure |
| `pnpm run check` | Just the Biome lint and format check, plus the mobile structure check (`pnpm run lint:fix` writes fixes) |
| `pnpm run typecheck` | Just `tsc --noEmit` for the web app, Convex (again with `convex/tsconfig.json`, the config `convex deploy` checks with: ES2021 `lib`) and every workspace package |
| `pnpm test` | Just Vitest, then Jest for `apps/mobile` (`pnpm run test:watch` to watch, `pnpm exec vitest run <path>` for one file) |
| `pnpm run build` | Production build |

Run `pnpm verify` before pushing. Use `check`, `typecheck` or `test` alone to iterate
on one step. `verify` runs all three and covers every workspace package. The lefthook
pre-commit hook, installed by `pnpm install`, runs `biome check --staged`.

### Signed-in profile smoke

Run `pnpm exec playwright install --only-shell chromium` after installing dependencies
or upgrading Playwright, then `pnpm test:e2e`. Use a [prepared development
worktree](environment.md#local-and-worktrees) with a Clerk test instance, the test
user email and password, and a development Convex backend. Playwright starts
`pnpm dev` on 127.0.0.1 port 3055 or reuses it locally. Keep that port free of
other checkouts.

One Chromium worker signs in through the dev button, changes the test account's
avatar in My games and starts a solo Yatzy table. It checks the saved image beside
You. Each run leaves that avatar and a new table in development.

The Profile smoke workflow runs on pushes to main with the GitHub dev environment.
It runs separately from `pnpm verify` so pull requests need no test credentials
and local unit tests need no browser or network. A failure appears in Actions
independently of deployment.

### Compatibility comment

The `Compatibility` workflow (`.github/workflows/breaking.yml`) posts one comment per
pull request and updates it on each push: does the change break the schema, the public
Convex functions, required environment variables or the installed phone builds? It is
not a required check, and
[a pass is not approval](../standards/baseline.md#compatibility-evidence).

- **A new game reads `unknown` twice.** It adds a value to the `gameType` union, so
  `schema_additive` and `migration_present` are both `unknown`. Check that installed
  phone apps cope with a session of a game they do not know; the new value itself needs
  no migration. Any other widened union reads the same way.
- **Not covered:** HTTP routes (`convex/http.ts`), argument types, return values, behavior
  and auth. There is no MCP server, so that part always passes.
- **No comment** on forks and Dependabot pull requests.
- **All `unknown`** when a pull request changes `scripts/breaking.mjs`, the workflow or
  `apps/mobile/scripts/fingerprint.mjs`.

## Verify

- `pnpm install`, `pnpm verify` and `pnpm run build` pass, and
  `node scripts/check-project.mjs --strict` reports no warnings.
