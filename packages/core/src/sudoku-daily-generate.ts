/**
 * Makes and grades the dailies of the stock. `pnpm sudoku:dailies` and the
 * stock's tests use it; no app does.
 *
 * `generatePuzzle` only aims at a clue count, so a daily is graded on what it
 * asks of the player too: how many clues it has and the hardest technique the
 * hint engine needs to solve it. The clue bands do not overlap, so a puzzle
 * has one grade or none.
 */
import {
	digitsFromString,
	digitsToString,
	PUZZLE_DIFFICULTIES,
	type PuzzleDifficulty,
} from "./puzzle";
import { mulberry32, seedFromString } from "./random";
import { generatePuzzle, solveSudoku } from "./sudoku";
import { dailyDifficulty } from "./sudoku-daily";
import {
	findHint,
	HINT_LEVELS,
	type HintHistory,
	type HintTechniqueLevel,
	rememberHint,
} from "./sudoku-hints";

const GRADES: Record<
	PuzzleDifficulty,
	{ clues: [min: number, max: number]; techniques: HintTechniqueLevel[] }
> = {
	easy: { clues: [36, 45], techniques: ["beginner"] },
	medium: { clues: [31, 35], techniques: ["beginner", "intermediate"] },
	hard: { clues: [27, 30], techniques: ["intermediate", "advanced"] },
	expert: { clues: [17, 26], techniques: ["advanced", "expert"] },
};

/** The hardest technique needed to solve `givens`, or null when guessing is. */
function hardestTechnique(givens: number[]): HintTechniqueLevel | null {
	const solution = solveSudoku(givens);
	if (!solution) return null;
	const grid = [...givens];
	let history: HintHistory = [];
	let hardest = 0;
	while (grid.includes(0)) {
		const hint = findHint(grid, { givens, solution, history });
		if (
			!hint ||
			hint.technique === "reveal-cell" ||
			(hint.placements.length === 0 && hint.eliminations.length === 0)
		) {
			return null;
		}
		hardest = Math.max(hardest, HINT_LEVELS.indexOf(hint.level));
		for (const { cell, digit } of hint.placements) grid[cell] = digit;
		history = rememberHint(history, grid, hint);
	}
	return HINT_LEVELS[hardest];
}

/** The difficulty of a puzzle with one solution; null when it fits none. */
export function gradeDaily(givens: string): PuzzleDifficulty | null {
	const cells = digitsFromString(givens);
	const clues = cells.filter((digit) => digit !== 0).length;
	const band = PUZZLE_DIFFICULTIES.find((difficulty) => {
		const [min, max] = GRADES[difficulty].clues;
		return clues >= min && clues <= max;
	});
	if (!band) return null;
	const technique = hardestTechnique(cells);
	return technique && GRADES[band].techniques.includes(technique) ? band : null;
}

/** The givens for `date`: the first puzzle of its seed that earns its grade. */
export function generateDaily(date: string): string {
	const difficulty = dailyDifficulty(date);
	for (let attempt = 0; ; attempt += 1) {
		const rng = mulberry32(seedFromString(`daily:${date}:${attempt}`));
		const givens = digitsToString(generatePuzzle(difficulty, rng).givens);
		if (gradeDaily(givens) === difficulty) return givens;
	}
}
