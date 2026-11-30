// @vitest-environment jsdom
import * as Sentry from "@sentry/react";
import { renderHook } from "@testing-library/react";
import {
	ConvexProvider,
	ConvexReactClient,
	useAction,
	useMutation,
} from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import type { ReactNode } from "react";
import { afterAll, beforeEach, expect, it } from "vitest";
import { instrumentConvexClient, reportHostOnlyRejection } from "./convex";

// The real browser SDK, so the test sees what would leave the browser.
const sent: Sentry.ErrorEvent[] = [];
Sentry.init({
	dsn: "https://public@o0.ingest.sentry.io/0",
	defaultIntegrations: false,
	beforeSend: (event) => {
		sent.push(event);
		return null;
	},
});
afterAll(() => Sentry.close());
beforeEach(() => {
	sent.length = 0;
});

const SERVER_ERROR =
	"[CONVEX M(sessions:create)] [Request ID: 1] Server Error\nUncaught TypeError: jane@example.nl\n    at jane (https://jane.invalid/jane.js:1:2)";

/** The real client and hooks, with the wire replaced by `wire`. */
function client(wire: Record<string, () => unknown>) {
	const convex = new ConvexReactClient("https://example-123.convex.cloud");
	Object.assign(convex, { cachedSync: wire });
	instrumentConvexClient(convex);
	const wrapper = ({ children }: { children: ReactNode }) => (
		<ConvexProvider client={convex}>{children}</ConvexProvider>
	);
	return { convex, wrapper };
}

it("reports a useMutation failure the UI catches once, without its message", async () => {
	const error = new Error(SERVER_ERROR);
	const { wrapper } = client({ mutation: () => Promise.reject(error) });
	const { result } = renderHook(
		() => useMutation(makeFunctionReference<"mutation">("sessions:create")),
		{ wrapper },
	);
	const caught = await result.current({}).catch((e: unknown) => e);
	expect(caught).toBe(error);
	// What an error boundary or the rejection handler would do next.
	Sentry.captureException(error);
	await Sentry.flush(100);

	expect(sent).toHaveLength(1);
	expect(JSON.stringify(sent[0])).not.toContain("jane");
	expect(sent[0]).toMatchObject({
		tags: { func: "sessions:create", func_type: "mutation" },
		fingerprint: ["convex-call-failure", "sessions:create"],
		exception: {
			values: [
				{
					type: "ConvexCallFailed",
					value: "sessions:create: TypeError (message withheld)",
				},
			],
		},
	});
	expect(
		sent[0].exception?.values?.[0]?.stacktrace?.frames?.length,
	).toBeGreaterThan(0);
});

it("reports a failed useAction and a one-off query", async () => {
	const { convex, wrapper } = client({
		action: () => Promise.reject(new Error("action broke")),
		query: () => Promise.reject(new Error("query broke")),
		localQueryResult: () => undefined,
	});
	const { result } = renderHook(
		() => useAction(makeFunctionReference<"action">("hitster:create")),
		{ wrapper },
	);
	await result.current({}).catch(() => {});
	await convex
		.query(makeFunctionReference<"query">("sessions:get"), {})
		.catch(() => {});
	await Sentry.flush(100);
	expect(sent.map((event) => event.tags)).toEqual([
		expect.objectContaining({ func: "hitster:create", func_type: "action" }),
		expect.objectContaining({ func: "sessions:get", func_type: "query" }),
	]);
});

it("leaves keyed ConvexErrors to the UI", async () => {
	const error = new ConvexError({ code: "roomNotFound" });
	const { wrapper } = client({ mutation: () => Promise.reject(error) });
	const { result } = renderHook(
		() => useMutation(makeFunctionReference<"mutation">("sessions:joinByCode")),
		{ wrapper },
	);
	await expect(result.current({})).rejects.toBe(error);
	await Sentry.flush(100);
	expect(sent).toHaveLength(0);
});

it("reports a hostOnly rejection once, however many saves follow", async () => {
	reportHostOnlyRejection("sudoku:saveProgress");
	reportHostOnlyRejection("sudoku:saveProgress");
	reportHostOnlyRejection("sudoku:setPaused");
	await Sentry.flush(100);
	expect(sent).toHaveLength(1);
	expect(sent[0]).toMatchObject({
		message: "Sudoku write refused: hostOnly",
		level: "warning",
		tags: { operation: "sudoku:saveProgress", handled: true },
	});
});
