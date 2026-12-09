import { digitsToString } from "@arcadeclub/core/puzzle";
import { parseGrid } from "@arcadeclub/core/sudoku";
import {
	createBoardState,
	serializeBoard,
} from "@arcadeclub/core/sudoku-board";
import { dailyPuzzle, dailySolution } from "@arcadeclub/core/sudoku-daily";
import { type GridSave, newSaveId } from "../saves/sudoku-save-store";

/**
 * A fresh board of the daily of `date`, from the stock in the app. A replay
 * is an ordinary puzzle: its solve records no day.
 */
export function createDailySave(
	date: string,
	{ replay }: { replay: boolean },
	now = Date.now(),
): GridSave {
	const puzzle = dailyPuzzle(date);
	const solution = puzzle && dailySolution(puzzle.givens);
	if (!solution) throw new Error(`No daily Sudoku for ${date}`);
	return {
		id: newSaveId(now),
		variant: "classic",
		difficulty: puzzle.difficulty,
		updatedAt: now,
		elapsedSeconds: 0,
		status: "active",
		board: serializeBoard(createBoardState(parseGrid(puzzle.givens))),
		solution: digitsToString(solution),
		autoCleanup: true,
		...(!replay && { daily: { date, mistakes: 0, hints: 0 } }),
	};
}
