import type { IllustratedGame } from "./game-art";

export const sections = {
	party: ["hitster", "beat-the-clock"],
	table: ["card-games", "dice-games"],
	solo: ["sudoku", "backgammon"],
} as const satisfies Record<string, readonly IllustratedGame[]>;

/** Keep only enough distinct completions to retire the welcome card. */
export function welcomeState(
	stored: unknown,
	completed: readonly string[] = [],
) {
	if (stored === true) return true;
	const previous = Array.isArray(stored)
		? stored.filter(
				(id): id is string => typeof id === "string" && id.length > 0,
			)
		: [];
	const games = [...new Set([...previous, ...completed])];
	return games.length >= 3 ? true : games;
}
