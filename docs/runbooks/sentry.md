---
type: runbook
description: Read when changing error reporting or investigating an Arcade Club error in Sentry.
version: 1.5.0
---

# Sentry

All surfaces report to one project, `appelent/arcadeclub` (id `4512351895552000`),
told apart by the `app` tag: `arcadeclub-mobile`, `arcadeclub-web`,
`arcadeclub-web-server` and `arcadeclub-convex`. The shared
[Sentry standard](../standards/sentry-monitoring.md) covers privacy and per-surface
rules; [environment.md](environment.md) covers where the DSN and token come from.

| Surface | Code | What it sends |
| --- | --- | --- |
| Mobile | `apps/mobile/src/observability/` | Errors and feedback. See [mobile.md](mobile.md#error-reporting). |
| Browser | `src/instrument.client.ts`, `src/client.tsx`, `src/lib/observability/convex.ts` | React errors, unexpected Convex call failures (see [Client calls](#client-calls)), the route template as `screen`, feedback. |
| Worker | `src/server.ts` | SSR exceptions and 5xx responses. |
| Convex | `convex/jobFailures.ts`; `scripts/convex-sentry.mjs` for manual runs | Failed crons and scheduled jobs in production (see [Production](#production)); any failed execution, from `convex logs`, in a manual run. |

Errors only: no tracing, replay, profiling or console logs. A keyed `ConvexError`
(`roomNotFound`) is an expected outcome the UI shows and is not reported. The one
exception is a `hostOnly` refusal of a Sudoku write: the player's puzzle has stopped
saving (a guest id the browser could not keep), so the web sends one warning
(`Sudoku write refused: hostOnly`, tag `operation`) per page load. Reports carry
only the opaque Clerk user id; emails, tokens and query strings are filtered.

Local runs never report: the browser and Worker skip localhost, and development
bundles are off (mobile: unless `EXPO_PUBLIC_SENTRY_DEBUG=1`).

## Client calls

Both clients report a failed Convex query, mutation or action, also when the
UI catches it and only shows an error state (APP-1055): each app's
`ConvexReactClient` runs through `reportConvexCallFailures`
(`@arcadeclub/core/convex-failures`), which `useMutation` and `useAction` call
through. The event has the scheduled-job shape: type `ConvexCallFailed`,
value `<function>: <error class> (message withheld)`, tags `func` and
`func_type` (`query`, `mutation`, `action`), one Sentry issue per function,
plus the client-side stack with the message cut out of it; the phone also
drops the Convex client's own `[CONVEX …]` console breadcrumbs. It is sent under the client's own `app` tag
(`arcadeclub-web`, `arcadeclub-mobile`). A keyed `ConvexError` is left out,
and so is an action the client rejects because its connection dropped. The
error counts as reported and the SDK marks it captured, so a screen's own
`reportError`, an error boundary or the unhandled-rejection handler does not
send it again with its message. A `useQuery` failure throws into render and is
reported as any render error is.

## Feedback

Web Account and mobile Profile have **Report a problem**; on the phone a shake opens
it too. The form is English or Dutch (labels in `@arcadeclub/core` `common.feedback`),
has no name or email field, and takes an optional screenshot (a picked image on the
web, one the player takes on the phone). Feedback skips `beforeSend`, so
`sanitizeFeedbackEvent` runs as an event processor on both. The row is hidden in
builds that don't report.

## Source maps

`pnpm build` writes hidden maps, uploads them when `SENTRY_AUTH_TOKEN` is set (release
is `arcadeclub@<version>+<short sha>`, or `SENTRY_RELEASE`), and `scripts/generate-sw.mjs` deletes the public
client copies. Without a token the upload is skipped. EAS builds upload native and JS
maps through the Expo plugin with the EAS secret.

## Convex forwarder

The free plan has no managed Convex integration, so a reader forwards failed
executions (including scheduled functions). The script is the toolkit's forwarder
([sentry-monitoring setup](../standards/sentry-monitoring/setup.md)), copied unchanged;
the `app` tag defaults to `arcadeclub-convex` from the package name. It replays the
last 100 entries on restart, skips failures Convex will retry, and deduplicates by a
stable event id; it has no durable queue, so failures while it is down are lost. Run
one reader per deployment, and stop it if you adopt managed reporting.

### Production

Since 30 Nov 2026 the deployment reports its own failed crons and scheduled
jobs (APP-1032); the incident inbox on Eric's Mac that forwarded production
failures is off. `convex/jobFailures.ts` runs every cron's target through
`jobFailures.runCron`, which makes each run a scheduled job. Its hourly
`report` cron reads the jobs created since its last run from
`_scheduled_functions` and watches each one that has not succeeded
(`jobFailureWatch`, cursor in `jobFailureCursor`) until it succeeds or its
failure reaches this app's Sentry project, so a job scheduled weeks ahead or a
delivery Sentry refused is still reported. Tag `app=arcadeclub-convex`, `func` = the
function, `environment=production`, one Sentry issue per failing function. It
sends the function name and a built-in error class (else `Error`): never the
message or stack
(Convex puts argument keys, IDs and values in it) or arguments; the full error
stays in the Convex dashboard. The
first run reads every retained job, so jobs queued before the change are
watched too, but sends no failure older than itself. A failure
of `runCron` or `report` itself shows only in the Convex dashboard's logs. The
Maintainer's hourly incident check files new Sentry issues in Linear.

- Variable: `SENTRY_DSN` on `chatty-ram-217` (production; the staging web's own `blessed-blackbird-8` stays without it, so a staging failure is never sent as production), the same public value
  as `VITE_SENTRY_DSN`. Without it `report` sends nothing. Set it alone with
  `npx convex env set --prod SENTRY_DSN '<dsn>'`; `env.manifest.ts` routes
  Infisical `sentry-dsn` there for `pnpm env:apply production --only convex`.
- A new cron goes through `internal.jobFailures.runCron` with
  `viaScheduler(target, args)`; `convex/jobFailures.test.ts` fails otherwise.
- Failures of queries, mutations and actions a client calls are reported by
  the client; see [Client calls](#client-calls).

Do not run `pnpm sentry:convex` against production: Sentry would get each
scheduled failure twice.

### Manual runs

For a one-off or a dev deployment, run the reader in a checkout:

```sh
pnpm env:exec local -- pnpm sentry:convex --deployment zany-parakeet-507
```

`env:exec local` sets `SENTRY_CONVEX_DSN` (`local-tooling`) to the public project DSN
(Infisical `sentry-dsn`, the same value as `VITE_SENTRY_DSN`). It needs Convex CLI
auth. Do not read production by hand: `convex/jobFailures.ts` already reports
its scheduled failures, which would arrive twice.
