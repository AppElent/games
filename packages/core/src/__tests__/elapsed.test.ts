import { describe, expect, it } from "vitest";
import {
	formatElapsed,
	MAX_FOLDED_RUNNING_SECONDS,
	playedSeconds,
} from "../elapsed";

describe("formatElapsed", () => {
	it("shows minutes, and hours once there are any", () => {
		expect([0, 9, 401, 3729, -5].map(formatElapsed)).toEqual([
			"0:00",
			"0:09",
			"6:41",
			"1:02:09",
			"0:00",
		]);
	});
});

describe("playedSeconds", () => {
	const at = 1_000_000;

	it("adds the running time to an active puzzle only", () => {
		const puzzle = { elapsedSeconds: 60, lastResumedAt: at };
		expect(playedSeconds({ ...puzzle, status: "active" }, at + 30_000)).toBe(
			90,
		);
		expect(playedSeconds({ ...puzzle, status: "paused" }, at + 30_000)).toBe(
			60,
		);
	});

	it("stops adding after a few minutes nobody saved", () => {
		expect(
			playedSeconds(
				{ status: "active", elapsedSeconds: 60, lastResumedAt: at },
				at + 86_400_000,
			),
		).toBe(60 + MAX_FOLDED_RUNNING_SECONDS);
	});

	it("never runs back when the clocks disagree", () => {
		expect(
			playedSeconds(
				{ status: "active", elapsedSeconds: 60, lastResumedAt: at },
				at - 5_000,
			),
		).toBe(60);
	});
});
