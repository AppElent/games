/**
 * A player's stats on Profile (phone) and My games (web), from the rows
 * `profile.overview` reads: one implementation, so both platforms show the same
 * numbers (APP-1233, designs/profile/APP-1233-data-model.md).
 */
import type { GameType } from "./games";
import type { SessionStatus } from "./sessions";
import { SUDOKU_DIFFICULTIES, type SudokuDifficulty } from "./sudoku";

/** One of the player's seats, with what its game adds to the stats. */
export type ProfileSeat = {
	gameType: GameType;
	status: SessionStatus;
	/** The player's seat is among the session's winners. */
	won: boolean;
	/** A solved Sudoku: its time, and difficulty when the puzzle had one. */
	sudoku?: { difficulty: SudokuDifficulty | null; seconds: number } | null;
	/** A finished Yatzy table: the player's total. */
	yatzyScore?: number | null;
};

export type GameStats = {
	gameType: GameType;
	/** Finished games. */
	played: number;
	won: number;
	/** Wins out of finished games, 0 to 1. */
	winRate: number;
};

export type ProfileStats = {
	/** Finished games, multiplayer and solo. */
	gamesPlayed: number;
	wins: number;
	/** The game with the most finished games; ties go to the one finished most recently. */
	playedMost: GameType | null;
	/** Per game, most played first. */
	games: GameStats[];
	/** Fastest solve in seconds per difficulty; a difficulty never solved is absent. */
	bestSudoku: Partial<Record<SudokuDifficulty, number>>;
	bestYatzy: number | null;
	/** The longest Daily Sudoku streak, from `sudokuDailyResults`. */
	bestStreak: number;
};

/**
 * Only finished games count: one still in play has no result yet, and one its
 * host called off in the waiting room was never played. Seats come newest
 * first, which breaks a tie in "played most".
 */
export function buildProfileStats(
	seats: readonly ProfileSeat[],
	bestStreak = 0,
): ProfileStats {
	const byGame = new Map<GameType, GameStats>();
	const bestSudoku: Partial<Record<SudokuDifficulty, number>> = {};
	let bestYatzy: number | null = null;
	for (const seat of seats) {
		if (seat.status !== "completed") continue;
		const entry = byGame.get(seat.gameType) ?? {
			gameType: seat.gameType,
			played: 0,
			won: 0,
			winRate: 0,
		};
		entry.played += 1;
		if (seat.won) entry.won += 1;
		byGame.set(seat.gameType, entry);
		const solve = seat.sudoku;
		if (solve?.difficulty && solve.seconds > 0) {
			const best = bestSudoku[solve.difficulty];
			if (best === undefined || solve.seconds < best) {
				bestSudoku[solve.difficulty] = solve.seconds;
			}
		}
		if (typeof seat.yatzyScore === "number") {
			bestYatzy = Math.max(bestYatzy ?? 0, seat.yatzyScore);
		}
	}
	// Map order is first-seen, so newest first: a stable sort keeps that on ties.
	const games = [...byGame.values()]
		.map((entry) => ({ ...entry, winRate: entry.won / entry.played }))
		.sort((a, b) => b.played - a.played);
	return {
		gamesPlayed: games.reduce((sum, game) => sum + game.played, 0),
		wins: games.reduce((sum, game) => sum + game.won, 0),
		playedMost: games[0]?.gameType ?? null,
		games,
		bestSudoku: Object.fromEntries(
			SUDOKU_DIFFICULTIES.flatMap((difficulty) =>
				bestSudoku[difficulty] === undefined
					? []
					: [[difficulty, bestSudoku[difficulty]]],
			),
		),
		bestYatzy,
		bestStreak,
	};
}

/** A win rate as a whole percentage. */
export function winPercent(rate: number): number {
	return Math.round(rate * 100);
}
