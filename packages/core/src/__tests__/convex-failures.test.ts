import { describe, expect, it, vi } from "vitest";
import {
	type ConvexCallClient,
	convexCallFailure,
	errorClass,
	reportConvexCallFailures,
	withholdConvexCallFailure,
	withholdMessage,
	withholdStackMessage,
} from "../convex-failures";

const SERVER = "[CONVEX M(sessions:create)] [Request ID: 7f] Server Error";

describe("errorClass", () => {
	it.each([
		["Uncaught TypeError: x of undefined", "TypeError"],
		[`${SERVER}\nUncaught TypeError: jane@example.nl`, "TypeError"],
		[
			`${SERVER}\nArgumentValidationError: Value: "Jane's room"`,
			"ArgumentValidationError",
		],
		[`${SERVER}\n  Called by client`, "Error"],
		["[CONVEX A(x:y)] Connection lost while action was in flight", "Error"],
		["Uncaught JanesRoomError: details", "Error"],
		["Uncaught Error: TypeError mentioned in the message", "Error"],
		["", "Error"],
	])("reads %j as %s", (text, expected) => {
		expect(errorClass(text)).toBe(expected);
	});

	it("withholds the message", () => {
		expect(withholdMessage("Uncaught RangeError: 42 jane")).toBe(
			"RangeError (message withheld)",
		);
	});
});

describe("convexCallFailure", () => {
	it("leaves an expected ConvexError out", () => {
		const refusal = Object.assign(new Error('{"code":"roomNotFound"}'), {
			name: "ConvexError",
			data: { code: "roomNotFound" },
		});
		expect(
			convexCallFailure(refusal, "sessions:joinByCode", "mutation"),
		).toBeNull();
	});

	it("leaves a dropped connection out", () => {
		const lost = new Error(
			"[CONVEX A(hitster:create)] Connection lost while action was in flight\n  Called by client",
		);
		expect(convexCallFailure(lost, "hitster:create", "action")).toBeNull();
	});

	it("keeps only the function name, kind and error class", () => {
		expect(
			convexCallFailure(
				new Error(`${SERVER}\nUncaught TypeError: jane@example.nl`),
				"sessions:create",
				"mutation",
			),
		).toEqual({
			func: "sessions:create",
			kind: "mutation",
			errorClass: "TypeError",
		});
	});
});

describe("withholdConvexCallFailure", () => {
	it("replaces the message and keeps the client stack", () => {
		const stacktrace = { frames: [{ filename: "app:///lobby.js" }] };
		const event = withholdConvexCallFailure(
			{
				tags: { app: "arcadeclub-web" },
				exception: {
					values: [
						{ type: "Error", value: 'Value: "Jane\'s room"', stacktrace },
					],
				},
			},
			{ func: "sessions:rename", kind: "mutation", errorClass: "Error" },
		);
		expect(JSON.stringify(event)).not.toContain("Jane");
		expect(event).toEqual({
			level: "error",
			tags: {
				app: "arcadeclub-web",
				func: "sessions:rename",
				func_type: "mutation",
			},
			fingerprint: ["convex-call-failure", "sessions:rename"],
			exception: {
				values: [
					{
						type: "ConvexCallFailed",
						value: "sessions:rename: Error (message withheld)",
						stacktrace,
						mechanism: { type: "convex.client", handled: true },
					},
				],
			},
		});
	});
});

describe("withholdStackMessage", () => {
	it("removes message lines that would parse as frames", () => {
		const error = new Error(
			`${SERVER}\nUncaught Error: at jane (https://jane.invalid/jane.js:1:2)`,
		);
		withholdStackMessage(error);
		expect(error.stack).not.toContain("jane");
		expect(error.stack).toContain("convex-failures.test");
		expect(error.message).toContain("jane");
	});
});

describe("reportConvexCallFailures", () => {
	function client(outcome: () => Promise<unknown>) {
		const calls = {
			query: vi.fn(outcome),
			mutation: vi.fn(outcome),
			action: vi.fn(outcome),
		};
		const report = vi.fn();
		const target = { ...calls } as unknown as ConvexCallClient;
		reportConvexCallFailures(target, {
			functionName: (ref) => String(ref),
			report,
		});
		return { target, calls, report };
	}

	it.each(["query", "mutation", "action"] as const)(
		"reports a failed %s and still rejects with the same error",
		async (kind) => {
			const error = new Error("boom");
			const { target, calls, report } = client(() => Promise.reject(error));
			const run = target[kind] as unknown as (
				...a: unknown[]
			) => Promise<unknown>;
			await expect(run("sessions:get", { id: 1 })).rejects.toBe(error);
			expect(calls[kind]).toHaveBeenCalledWith("sessions:get", { id: 1 });
			expect(report).toHaveBeenCalledWith(error, {
				func: "sessions:get",
				kind,
				errorClass: "Error",
			});
		},
	);

	it("reports nothing for a success or an expected ConvexError", async () => {
		const ok = client(() => Promise.resolve("fine"));
		const run = ok.target.mutation as unknown as (
			...a: unknown[]
		) => Promise<unknown>;
		await expect(run("sessions:rename")).resolves.toBe("fine");
		expect(ok.report).not.toHaveBeenCalled();

		const refusal = Object.assign(new Error("Room not found"), {
			name: "ConvexError",
		});
		const refused = client(() => Promise.reject(refusal));
		const action = refused.target.action as unknown as (
			...a: unknown[]
		) => Promise<unknown>;
		await expect(action("hitster:create")).rejects.toBe(refusal);
		expect(refused.report).not.toHaveBeenCalled();
	});

	it("reports a call that throws before returning a promise", () => {
		const error = new Error("cached failure");
		const { target, report } = client(() => {
			throw error;
		});
		const run = target.query as unknown as (...a: unknown[]) => unknown;
		expect(() => run("sessions:get", {})).toThrow(error);
		expect(report).toHaveBeenCalledWith(error, {
			func: "sessions:get",
			kind: "query",
			errorClass: "Error",
		});
	});

	it("never lets a throwing reporter reach the caller", async () => {
		const error = new Error("boom");
		const target = {
			query: () => Promise.reject(error),
			mutation: () => Promise.reject(error),
			action: () => Promise.reject(error),
		} as unknown as ConvexCallClient;
		reportConvexCallFailures(target, {
			functionName: () => "x:y",
			report: () => {
				throw new Error("sdk down");
			},
		});
		const run = target.action as unknown as () => Promise<unknown>;
		await expect(run()).rejects.toBe(error);
	});
});
