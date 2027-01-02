---
type: runbook
description: Read when deploying Arcade Club, or changing the CI, deploy, preview or mobile build workflows.
version: 4.2.0
---

# Deploy

The [Deploy trigger](../../.github/workflows/deploy.yml) excludes pushes confined to designs, documentation and root Markdown. PR checks still run. See the [factory runbook](https://github.com/AppElent/developer-home/blob/main/RUNBOOK.md) for merge authority.

Project facts for the [deployments](../standards/deployments.md),
[previews](../standards/previews.md) and [releases](https://github.com/AppElent/developer-home/blob/main/toolkit/standards/releases.md) standards. Values and GitHub Environments are in
[environment](environment.md); mobile builds and updates in [mobile](mobile.md).

## Project facts

| Fact | Value |
| --- | --- |
| Workers | `games` (production, `arcade-club.appelent.nl`), `games-staging` (`CLOUDFLARE_ENV=staging`, `arcade-club-stg.appelent.nl`), `games-dev` (`CLOUDFLARE_ENV=dev`), `games-pr-<n>` (previews) |
| Convex | `chatty-ram-217` (production), `blessed-blackbird-8` (`eric-jansen:games:staging`), `zany-parakeet-507` (dev) |
| Quality gate | `.github/workflows/ci.yml`, job `check`; the `main` ruleset requires it and a PR for every change |
| Shared job setup | `.github/actions/setup` (pnpm, Node version, frozen install) after each checkout; bump Node there |
| Local fallback | `pnpm run deploy:staging`, `pnpm run deploy:production` (= `pnpm run deploy`), `pnpm run deploy:dev`; none runs migrations, so a workflow run on `main` follows while the series lists one |

## Workflows

- `deploy.yml`: shipping changes deploy from `main`, one merge at a time. It reruns CI, then
  runs `deploy-target.yml` for staging (the staging Convex deployment and the
  `games-staging` Worker from the `staging` GitHub Environment), then for production
  (production Convex and the `games` Worker from the `production` Environment), then
  publishes the preview app's OTA update when an installed build can load it
  (`apps/mobile/scripts/ci-publish-update.mjs gate|publish preview`, repo secret
  `PREVIEW_EXPO_TOKEN`), because that app calls the production backend. Each target
  runs the `convex/migrations.ts` series after `convex deploy` and before the Worker
  (Run migrations; a failed migration stops the target with the new backend serving
  the old Worker until it is fixed), and ends with a smoke check: `/version` must report the run's commit within two
  minutes, and `/` must answer 200. Production runs only after staging passed. "Run workflow"
  on `main` redeploys `main` through the same chain; don't dispatch it for a merge
  that is already shipping.
- `convex-dev.yml`: CI keeps the shared dev deployment (`zany-parakeet-507`) on
  `main`. Every push to `main` that changes `convex/`, `packages/core`,
  `packages/chess`, the lockfile or the shared setup action runs `convex deploy`
  with the `dev:` deploy key from the `dev` GitHub Environment (only `main` may
  deploy to it), runs the `convex/migrations.ts` series (Run migrations), then
  lists the functions now on dev in the run summary. It is its
  own workflow (concurrency group `deploy-dev`), so it never blocks, delays or
  cancels `deploy.yml`, and a failed dev push leaves staging and production
  untouched. A dispatch from another ref fails at the ref guard; without a `dev:`
  key for `zany-parakeet-507` it fails at the key check. Only the key check, the
  push, Run migrations and the function list get the key; the job stops after 45
  minutes, the push after 10 and Run migrations after 30; a failed migration or a
  bad function list fails the run. The manual push is only
  the fallback for a failed run: start a new run on `main` ("Run workflow"), or run
  `pnpm deploy:dev` locally. The local push runs no migrations, so while the series
  lists one, follow it with a workflow run on `main`, which runs them. Don't re-run an older run: its stale re-run guard
  fails it, because it would put older functions on dev.
- `worker-dev.yml`: CI keeps the `games-dev` Worker
  (`https://games-dev.appelent.workers.dev`) on `main`, for agents checking a merged
  change on a deployed URL. Every shipping push to `main` (the paths `deploy.yml`
  ignores are skipped) builds with `CLOUDFLARE_ENV=dev` against the `dev` GitHub
  Environment's values and runs `wrangler deploy`. `Check dev services` fails the
  run unless the Clerk key is `pk_test_` and `VITE_CONVEX_URL` is
  `zany-parakeet-507`; `Guard Worker name` fails any build that is not `games-dev`,
  so it can never replace `games-staging` or `games`; the smoke check needs
  `/version` to report the commit, this build's `deployedAt` and
  `zany-parakeet-507`, and `/` to answer 200. Only `Deploy Worker` gets
  the Cloudflare token. Its own concurrency group (`deploy-dev-worker`) keeps it
  apart from `deploy.yml` and `convex-dev.yml`, so the dev Worker can run a few
  minutes ahead of dev Convex. Every run publishes `main`'s head when it starts,
  so a re-run of an older run still ends on the latest `main`. A failed run shows
  red on `main`; start a new run on `main`, or run `pnpm deploy:dev`.
- `mobile-update-production.yml`: once a day (05:30 UTC) publishes the production
  app's OTA update; see [mobile](mobile.md#over-the-air-updates).
- `preview.yml`: per-PR Convex and Worker preview, opt-in with the `preview:web`
  label, reading repository-scope `PREVIEW_<name>` values. A preview starts from an
  empty Convex backend and needs no seed: the only reference data, the sample quiz, is
  created on demand by `quiz.ensureSampleSet`.
- `mobile-runtime.yml` comments on each mobile PR whether it changes the runtime
  fingerprint; `mobile-build.yml` and `eas-local-build.yml` build the app on a runner
  (`eas build --local`) for PRs labelled `build:ios`/`build:android` or a manual run.
- `dependabot-blast-radius.yml` is the toolkit labeler template, copied unchanged
  (rules in [dependency updates](../standards/dependency-updates.md)): a PR whose
  every update is a patch gets `blast-radius:low`; anything else, or a change under
  `.github/`, gets `blast-radius:med`. It swaps only those two labels and skips a PR
  marked `blast-radius:high`.

## Versions and releases

- The version is `expo.version` in `apps/mobile/app.json` (SemVer), for web and the
  app alike. Bump `MINOR` for each store build, `PATCH` for a hotfix store build; web
  deploys and OTA updates don't bump it.
- `GET /version` on each Worker returns `app`, `version`, `commit`, `release`,
  `environment` and `deployedAt` (the deploy run's build stamp, which the smoke check
  compares). `src/server.ts` answers it before the
  app and Sentry; `vite.config.ts` sets the values.
- Sentry release: `arcadeclub@<version>+<short sha>` for the browser bundle, the
  Worker, and OTA updates (`publish-update.mjs` inlines the commit as
  `EXPO_PUBLIC_GIT_COMMIT`). A build's embedded bundle keeps the SDK's native release.
- OTA label: every update's EAS message, and what Profile shows after "update", is
  `<version> · <d mmm> · <short sha>` (`apps/mobile/src/updates/ota-label.mjs`, a copy
  of developer-home's definition; `publish-update.mjs` sets the message, the bundle
  gets the sha through `EXPO_PUBLIC_GIT_COMMIT`).
- Tags: `ota-preview` (moved by `deploy.yml`), `ota-production` (moved by the daily
  job and by a hotfix publish), and `v<version>` on the commit of each store build. Web deploys need no tags.
  Each `ota-*` tag moves in its own job: the job that installs and publishes can only
  read the repository.
- A red smoke check leaves the new Convex functions and Worker live; nothing rolls
  back on its own. Roll back the Worker with `pnpm exec wrangler rollback` (production
  is the top-level `games` Worker; add `--env staging` for staging), then revert on
  `main` so the fix ships like any merge. Convex has no rollback: fix forward, which
  the backward-compatibility rule keeps safe for installed apps. Roll back an app
  update with `eas update:rollback` on the channel, then fix forward.
- Don't re-run an old Deploy run: a re-run fails on purpose when a newer commit on
  `main` has its own push run of `deploy.yml`, because it would put older code back on
  staging or production. It also fails when GitHub lists no push runs of `deploy.yml`
  on `main` or the listing fails, since freshness cannot be checked then. Re-run that
  newer run, or use "Run workflow" on `main`. A
  failed deploy can still be retried after commits that only touch `paths-ignore`
  (`docs/`, `designs/`, root Markdown), since those start no run. Both callers in `deploy.yml`
  must grant `actions: read`, or GitHub rejects the whole Deploy run; if the guard
  cannot list the runs, it blocks the re-run. Never re-run a Deploy run from before
  APP-1854: it re-runs the old, stricter guard, which fails whenever `main` has moved.
  To roll back, revert on `main`.

## Verify

- `curl -s https://arcade-club.appelent.nl/version` reports the commit at the head
  of `main` once its Deploy run is green; staging the same on
  `arcade-club-stg.appelent.nl`.
- `jq -r .name dist/server/wrangler.json` after a build prints the Worker the deploy
  expects.
