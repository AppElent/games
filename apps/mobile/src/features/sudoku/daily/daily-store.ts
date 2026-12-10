/**
 * What this phone keeps of the daily Sudokus, besides their boards
 * (`sudoku-save-store.ts`):
 *
 * - the days a guest played. Signing in moves them to the account
 *   (`sudoku-cloud-sync.ts`) and leaves a mark until the Sudoku screen has
 *   said so once;
 * - the history the account last answered, so a signed-in player's streak is
 *   there at once and offline.
 */
import {
	type DailyHistory,
	type DailySolve,
	type GuestDays,
	parseGuestDays,
	solveGuestDay,
	startGuestDay,
	withoutSentDays,
} from "@arcadeclub/core/sudoku-daily";
import {
	readJson,
	remove,
	STORAGE_KEYS,
	writeJson,
} from "../../../storage/local-store";
import type { SudokuSaveSummary } from "../saves/sudoku-save-store";

const listeners = new Set<() => void>();

/** Called after the guest days or the mark change. */
export function onDailiesWritten(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function emit() {
	for (const listener of listeners) listener();
}

export function readGuestDays(): GuestDays {
	return readJson(STORAGE_KEYS.sudokuDaily, parseGuestDays) ?? {};
}

function writeGuestDays(days: GuestDays) {
	writeJson(STORAGE_KEYS.sudokuDaily, days);
	emit();
}

/** A guest starts the daily of `date` on the board saved as `saveId`. */
export function startGuestDaily(date: string, saveId: string) {
	writeGuestDays(startGuestDay(readGuestDays(), date, saveId));
}

export function solveGuestDaily(solve: DailySolve) {
	writeGuestDays(solveGuestDay(readGuestDays(), solve));
}

/** The `sent` days are in the account now; `announce` when one was a solve. */
export function clearGuestDays(
	sent: GuestDays,
	{ announce }: { announce: boolean },
) {
	const days = withoutSentDays(readGuestDays(), sent);
	if (Object.keys(days).length > 0) writeJson(STORAGE_KEYS.sudokuDaily, days);
	else remove(STORAGE_KEYS.sudokuDaily);
	if (announce) writeJson(STORAGE_KEYS.sudokuDailyMoved, true);
	emit();
}

/** Whether the player still has to read that their days moved. */
export function guestDaysMoved() {
	return (
		readJson(STORAGE_KEYS.sudokuDailyMoved, (value) => value === true) ?? false
	);
}

export function dismissMovedNotice() {
	remove(STORAGE_KEYS.sudokuDailyMoved);
	emit();
}

/** The solve a save records: a daily this phone finished. */
export function dailySolveOf(save: SudokuSaveSummary): DailySolve | null {
	const { daily } = save;
	if (save.status !== "completed" || !daily?.solvedOn) return null;
	return {
		date: daily.date,
		solvedAt: save.updatedAt,
		seconds: save.elapsedSeconds,
		mistakes: daily.mistakes,
		hints: daily.hints,
		counted: daily.solvedOn === daily.date,
	};
}

type AccountHistory = { userId: string; history: DailyHistory };

/** The history `userId`'s account last answered on this phone. */
export function readAccountHistory(userId: string): DailyHistory | null {
	return readJson(STORAGE_KEYS.sudokuDailyAccount, (value) => {
		const stored = value as AccountHistory | null;
		const history = stored?.history;
		return stored?.userId === userId &&
			Array.isArray(history?.days) &&
			typeof history.current === "number" &&
			typeof history.best === "number" &&
			typeof history.bestBefore === "number"
			? history
			: null;
	});
}

export function writeAccountHistory(userId: string, history: DailyHistory) {
	writeJson(STORAGE_KEYS.sudokuDailyAccount, { userId, history });
}

/** After the account is deleted: its history leaves the phone too. */
export function forgetAccountHistory() {
	remove(STORAGE_KEYS.sudokuDailyAccount);
}
