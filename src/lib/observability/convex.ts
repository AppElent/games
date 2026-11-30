import {
	type ConvexCallFailure,
	reportConvexCallFailures,
	withholdConvexCallFailure,
} from "@arcadeclub/core/convex-failures";
import * as Sentry from "@sentry/react";
import type { ConvexReactClient } from "convex/react";
import { getFunctionName } from "convex/server";

const reported = new WeakSet<Error>();

/**
 * Reports a failed Convex call once, as its function name and error class
 * only (APP-1055): the message can hold argument values and player text. The
 * SDK marks the error as captured, so an error boundary or the
 * unhandled-rejection handler does not send it again with its message.
 */
export function reportConvexCallFailure(
	error: unknown,
	failure: ConvexCallFailure,
) {
	const value =
		error instanceof Error ? error : new Error("Non-Error value thrown");
	if (reported.has(value)) return;
	reported.add(value);
	Sentry.withScope((scope) => {
		scope.addEventProcessor((event) =>
			withholdConvexCallFailure(event, failure),
		);
		Sentry.captureException(value);
	});
}

let hostOnlyReported = false;

/**
 * Reports that a sudoku write was refused with `hostOnly`, once per page
 * load: the caller does not own the puzzle, so every later save fails the
 * same way. The keyed error is expected for the client instrument above and
 * is skipped there; this is the one place it becomes a signal.
 */
export function reportHostOnlyRejection(operation: string) {
	if (hostOnlyReported) return;
	hostOnlyReported = true;
	Sentry.captureMessage("Sudoku write refused: hostOnly", {
		level: "warning",
		tags: { operation, handled: true },
	});
}

/**
 * Instruments the shared client: every query, mutation and action, including
 * those made through `useMutation` and `useAction` and caught by the UI,
 * reports an unexpected failure. Keyed `ConvexError`s are left to the UI.
 */
export function instrumentConvexClient(client: ConvexReactClient) {
	reportConvexCallFailures(client, {
		functionName: getFunctionName,
		report: reportConvexCallFailure,
	});
	return client;
}
