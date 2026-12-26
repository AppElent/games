import { FEATURES } from "@arcadeclub/core/features";
import {
	historyResult,
	rankedResults,
	resultActions,
	resultStat,
	resultSummary,
	tableResult,
} from "@arcadeclub/core/game-result";
import { GAME_TYPES } from "@arcadeclub/core/games";
import { messages } from "@arcadeclub/core/messages";
import { buildProfileStats } from "@arcadeclub/core/profile-stats";
import { expect, it } from "vitest";

it("requires a replay policy for every mobile game", () => {
	expect(Object.keys(resultActions).sort()).toEqual(
		FEATURES.filter(
			(f) =>
				GAME_TYPES.some((game) => game === f.id) &&
				f.platforms.some((p) => p === "mobile"),
		)
			.map((f) => f.id)
			.sort(),
	);
});
it("uses the profile totals and leaves unsaved games uncounted", () => {
	const stats = buildProfileStats(
		[
			{ gameType: "dice-games", status: "completed", won: true },
			{ gameType: "dice-games", status: "active", won: false },
		],
		5,
	);
	expect(resultStat(messages.en, "dice-games", stats)).toBe("1 played · 1 won");
	expect(resultStat(messages.en, "sudoku", stats)).toBe(
		"Best daily streak · 5",
	);
	expect(resultStat(messages.nl, "hitster", stats)).toBeNull();
	expect(
		resultSummary(messages.nl, {
			game: "sudoku",
			title: "",
			shareText: "Sudoku · 1:15",
		}),
	).toBe("Sudoku · 1:15");
});

it("keeps all tied winners, their seat identities and avatars, without celebrating a tie", () => {
	const input = {
		game: "card-games" as const,
		title: "Tie",
		table: {
			you: 0,
			seats: [{ hue: "pink" as const }, { hue: "amber" as const }],
		},
		nameOf: () => "Anna",
	};
	const tie = tableResult({ ...input, winners: [1, 0] });
	expect(tie.winners).toEqual([
		{ id: "1", name: "Anna", hue: "amber" },
		{ id: "0", name: "Anna", hue: "pink" },
	]);
	expect(tie.celebrate).toBe(false);
	expect(tableResult({ ...input, winners: [0] }).celebrate).toBe(true);
	expect(tableResult({ ...input, winners: [1] }).celebrate).toBe(false);
});

it("shares first place, then skips to third in either score direction", () => {
	const scores = [24, 31, 31].map((score, seat) => ({ score, seat }));
	expect(rankedResults(scores).map((row) => [row.seat, row.rank])).toEqual([
		[1, 1],
		[2, 1],
		[0, 3],
	]);
	expect(rankedResults(scores, true).map((row) => row.rank)).toEqual([1, 2, 2]);
});
it("reports a collective loss in both languages without naming a winner", () => {
	for (const t of [messages.en, messages.nl]) {
		const result = historyResult(t, "hitster", [{ name: "Anna", won: false }], {
			coopResult: "lost",
		});
		expect(result.title).toBe(t.games.hitster.stage.coopLost);
		expect(result.winners).toEqual([]);
		expect(resultSummary(t, result)).not.toContain("Anna");
	}
});
