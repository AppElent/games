import { describe, expect, it } from "vitest";
import { buildProfileStats, type ProfileSeat } from "../profile-stats";

const seat = (over: Partial<ProfileSeat>): ProfileSeat => ({
	gameType: "chess",
	status: "completed",
	won: false,
	...over,
});

describe("buildProfileStats", () => {
	it("is empty without finished games", () => {
		expect(
			buildProfileStats([
				seat({ status: "cancelled" }),
				seat({ status: "active" }),
				seat({ status: "lobby" }),
			]),
		).toEqual({
			gamesPlayed: 0,
			wins: 0,
			playedMost: null,
			games: [],
			bestSudoku: {},
			bestYatzy: null,
			bestStreak: 0,
		});
	});

	it("counts finished games and wins per game, most played first", () => {
		const stats = buildProfileStats(
			[
				seat({ gameType: "backgammon", won: true }),
				seat({ gameType: "chess", won: true }),
				seat({ gameType: "chess" }),
				seat({ gameType: "chess", won: true }),
				seat({ gameType: "chess", status: "active" }),
			],
			12,
		);
		expect(stats.gamesPlayed).toBe(4);
		expect(stats.wins).toBe(3);
		expect(stats.playedMost).toBe("chess");
		expect(stats.bestStreak).toBe(12);
		expect(stats.games).toEqual([
			{ gameType: "chess", played: 3, won: 2, winRate: 2 / 3 },
			{ gameType: "backgammon", played: 1, won: 1, winRate: 1 },
		]);
	});

	it("breaks a played-most tie by the newest game", () => {
		const stats = buildProfileStats([
			seat({ gameType: "hitster" }),
			seat({ gameType: "chess" }),
		]);
		expect(stats.playedMost).toBe("hitster");
	});

	it("keeps the fastest Sudoku per difficulty and the best Yatzy", () => {
		const stats = buildProfileStats([
			seat({
				gameType: "sudoku",
				sudoku: { difficulty: "medium", seconds: 600 },
			}),
			seat({
				gameType: "sudoku",
				sudoku: { difficulty: "medium", seconds: 588 },
			}),
			seat({
				gameType: "sudoku",
				sudoku: { difficulty: "easy", seconds: 200 },
			}),
			// A scanned puzzle has no difficulty; an unsolved one no time.
			seat({ gameType: "sudoku", sudoku: { difficulty: null, seconds: 50 } }),
			seat({
				gameType: "sudoku",
				status: "active",
				sudoku: { difficulty: "hard", seconds: 9 },
			}),
			seat({ gameType: "dice-games", yatzyScore: 212 }),
			seat({ gameType: "dice-games", yatzyScore: 245 }),
			seat({ gameType: "dice-games", yatzyScore: null }),
		]);
		expect(stats.bestSudoku).toEqual({ easy: 200, medium: 588 });
		expect(Object.keys(stats.bestSudoku)).toEqual(["easy", "medium"]);
		expect(stats.bestYatzy).toBe(245);
	});
});
