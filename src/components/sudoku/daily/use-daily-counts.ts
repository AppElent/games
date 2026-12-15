import type { SudokuBoardState } from "@arcadeclub/core/sudoku-board";
import { dailySolution, newMistakes } from "@arcadeclub/core/sudoku-daily";
import { useState } from "react";
import type { PuzzleStateDoc } from "../useSoloPuzzleSession";

/** A solved daily as the board knows it. */
export type SolvedDaily = {
	seconds: number;
	/** The player's date at the solve. */
	solvedOn: string;
	mistakes: number;
	hints: number;
};

export type DailyPlay = {
	date: string;
	/** Runs once, at the solve; `recorded` settles when the server has it. */
	onSolved: (solve: SolvedDaily, recorded: Promise<unknown>) => void;
};

/**
 * A daily's mistakes and hints, from what its board was saved with. They are
 * kept outside React state, since nothing on the board shows them: each save
 * reads them. Any other puzzle counts nothing and saves no counts.
 */
export function useDailyCounts(state: PuzzleStateDoc, isDaily: boolean) {
	const [counts] = useState(() => {
		const total = { mistakes: state.mistakes ?? 0, hints: state.hints ?? 0 };
		const solution = isDaily ? dailySolution(state.givens) : null;
		return {
			/** Undo, redo and restart place nothing, so they never count. */
			placed(before: SudokuBoardState, next: SudokuBoardState) {
				if (solution) total.mistakes += newMistakes(before, next, solution);
			},
			/** Whether the hint counted. */
			hintShown() {
				if (isDaily) total.hints += 1;
				return isDaily;
			},
			total: () => ({ ...total }),
			/** What a save carries. */
			read: () => (isDaily ? { ...total } : {}),
		};
	});
	return counts;
}
