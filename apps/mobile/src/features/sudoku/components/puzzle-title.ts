import type { PuzzleDifficulty } from "@arcadeclub/core/puzzle";
import type { SudokuVariant } from "@arcadeclub/core/sudoku";
import { dailyBoardTitle } from "@arcadeclub/core/sudoku-daily-view";
import type { Messages } from "../../../i18n";

type Puzzle = {
	variant: SudokuVariant;
	difficulty?: PuzzleDifficulty;
	source?: "scan";
	daily?: { date: string };
};

/**
 * "Killer · Hard": how the phone names a puzzle it started. A daily is named
 * by its date, and a puzzle read from a photo is a "Scanned puzzle"; one with
 * no difficulty (a scan from the web) is named by its variant alone.
 */
export function puzzleTitle(copy: Messages["games"]["sudoku"], puzzle: Puzzle) {
	if (puzzle.daily) return dailyBoardTitle({ sudoku: copy }, puzzle.daily.date);
	if (puzzle.source === "scan") return copy.scan.scannedTitle;
	const variant = copy.variant[puzzle.variant];
	return puzzle.difficulty
		? `${variant} · ${copy.difficulty[puzzle.difficulty]}`
		: variant;
}

/** A save's name in its header and in the list: the account's title first. */
export function saveTitle(
	copy: Messages["games"]["sudoku"],
	save: Puzzle & { cloud?: { title?: string } },
) {
	return save.cloud?.title || puzzleTitle(copy, save);
}
