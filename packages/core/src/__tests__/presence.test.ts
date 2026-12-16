import { describe, expect, it } from "vitest";
import { awayPlayers, SEAT_SILENT_AFTER_MS } from "../presence";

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
