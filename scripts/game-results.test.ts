import { readFileSync } from "node:fs";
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

const finishes = {
	"card-games": ["cards/EndOverlay", "cards/table/result-panel", "rematch"],
	"dice-games": ["dice/End", "dice/table/dice-end-panel", "rematch"],
	hitster: [
		"hitster/HitsterStage",
		"hitster/room/hitster-room-screen",
		"playAgain",
	],
	"beat-the-clock": [
		"beat-the-clock/ClockResult",
		"beat-the-clock/room/clock-result",
		"playAgain",
	],
	backgammon: [
		"backgammon/BackgammonMatch",
		"backgammon/components/match-panel",
		"rematch",
	],
	sudoku: ["sudoku/PuzzleChrome", "sudoku/components/puzzle-status", null],
} as const;

for (const feature of FEATURES) {
	if (
		!GAME_TYPES.some((game) => game === feature.id) ||
		!feature.platforms.some((p) => p === "mobile")
	)
		continue;
	it(`${feature.id} ends on both result screens with its supported replay action`, () => {
		const game = feature.id as keyof typeof finishes;
		const [web, phone, action] = finishes[game];
		expect(resultActions[game]).toBe(action);
		const source = (file: string) => readFileSync(`${file}.tsx`, "utf8");
		const desktop = source(`src/components/${web}`);
		const native = source(`apps/mobile/src/features/${phone}`);
		for (const code of [desktop, native])
			expect(code).toContain(`game: "${game}"`);
		if (game === "backgammon") {
			expect(desktop).toContain("<GameEndScreen");
			expect(source("src/components/games/GameEndScreen")).toContain(
				"<ResultScreen",
			);
		} else expect(desktop).toContain("<ResultScreen");
		expect(native).toContain("<ResultScreen");
	});
}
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
		const result = historyResult(
			t,
			"hitster",
			[{ name: "Anna", won: false }],
			"lost",
		);
		expect(result.title).toBe(t.games.hitster.stage.coopLost);
		expect(result.winners).toEqual([]);
		expect(resultSummary(t, result)).not.toContain("Anna");
	}
});
