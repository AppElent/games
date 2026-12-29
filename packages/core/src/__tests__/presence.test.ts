import { describe, expect, it } from "vitest";
import {
	awayPlayers,
	CLOCK_OFFSET_STEP_MS,
	CLOCK_SAMPLE_MAX_ROUND_TRIP_MS,
	createServerClock,
	GAMES_WITH_HEARTBEAT,
	HEARTBEAT_MS,
	SEAT_SILENT_AFTER_MS,
} from "../presence";

const NOW = 10 * SEAT_SILENT_AFTER_MS;
const quiet = NOW - SEAT_SILENT_AFTER_MS - 1;

describe("awayPlayers", () => {
	it("lists players who went quiet, not the viewer, watchers or removed players", () => {
		const rows = [
			{ _id: "me", role: "host", lastSeen: quiet },
			{ _id: "away", role: "player", lastSeen: quiet },
			{ _id: "here", role: "player", lastSeen: NOW - SEAT_SILENT_AFTER_MS },
			{ _id: "watcher", role: "watcher", lastSeen: quiet },
			{ _id: "removed", role: "player", lastSeen: quiet, kickedAt: 1 },
		];
		expect(awayPlayers(rows, "me", NOW).map((row) => row._id)).toEqual([
			"away",
		]);
		expect(awayPlayers(rows, null, NOW).map((row) => row._id)).toEqual([
			"me",
			"away",
		]);
	});
});

describe("createServerClock", () => {
	const SKEW = 2 * 60_000;

	it("judges silence by the server's time whatever this device's clock says", () => {
		for (const skew of [SKEW, -SKEW]) {
			let local = NOW + skew;
			const clock = createServerClock(() => local);
			// A heartbeat sent now comes back 200 ms later with the server's time.
			clock.sample(local, NOW + 100, local + 200);
			local += 200;
			const rows = [
				{ _id: "here", role: "player", lastSeen: NOW - HEARTBEAT_MS },
				{ _id: "quiet", role: "player", lastSeen: quiet },
			];
			expect(
				awayPlayers(rows, null, clock.now()).map((row) => row._id),
			).toEqual(["quiet"]);
			// A tick later the heartbeating player went quiet too.
			local += SEAT_SILENT_AFTER_MS;
			expect(
				awayPlayers(rows, null, clock.now()).map((row) => row._id),
			).toEqual(["here", "quiet"]);
		}
	});

	it("uses the device's clock until a reply arrives, and ignores slow replies", () => {
		let local = NOW;
		const clock = createServerClock(() => local);
		expect(clock.now()).toBe(NOW);
		clock.sample(local, NOW + SKEW, local + CLOCK_SAMPLE_MAX_ROUND_TRIP_MS + 1);
		expect(clock.now()).toBe(NOW);
		clock.sample(local, NOW + SKEW, local);
		local += 1_000;
		expect(clock.now()).toBe(NOW + SKEW + 1_000);
	});

	it("tells subscribers when its guess changes", () => {
		const clock = createServerClock(() => NOW);
		let calls = 0;
		const stop = clock.subscribe(() => calls++);
		clock.sample(NOW, NOW + SKEW, NOW);
		// A few milliseconds of jitter between replies changes nothing.
		clock.sample(NOW, NOW + SKEW + CLOCK_OFFSET_STEP_MS - 1, NOW);
		expect(clock.now()).toBe(NOW + SKEW);
		stop();
		clock.sample(NOW, NOW, NOW);
		expect(calls).toBe(1);
	});
});

describe("GAMES_WITH_HEARTBEAT", () => {
	it("holds every game played with others online, and no solo game", () => {
		for (const game of [
			"hitster",
			"card-games",
			"dice-games",
			"beat-the-clock",
			"live-quiz",
			"signal-words",
			"bluff-dice",
			"chess",
			"backgammon",
			"connect-four",
		] as const) {
			expect(GAMES_WITH_HEARTBEAT.has(game)).toBe(true);
		}
		for (const game of ["sudoku", "word-links", "squad-surge"] as const) {
			expect(GAMES_WITH_HEARTBEAT.has(game)).toBe(false);
		}
	});
});
