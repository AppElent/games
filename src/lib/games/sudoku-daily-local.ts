import {
	type DailySolve,
	type GuestDays,
	parseGuestDays,
	solveGuestDay,
	startGuestDay,
	withoutSentDays,
} from "@arcadeclub/core/sudoku-daily";
import { useSyncExternalStore } from "react";
import { readJson, removeStored, writeJson } from "#/lib/games/local-store";

/**
 * The daily Sudokus a guest played in this browser; `saveId` is the Convex
 * session holding the board. Signing in moves them to the account
 * (`useMoveGuestDailies`), which leaves a mark until the Sudoku page has said
 * so once, and says which of the account's boards took over from a guest's.
 */
const DAYS_KEY = "arcade-club.sudoku.daily";
const MOVED_KEY = "arcade-club.sudoku.daily-moved";
const BOARDS_KEY = "arcade-club.sudoku.daily-boards";
const STORED_KEYS = [DAYS_KEY, MOVED_KEY, BOARDS_KEY];
/** More than the archive holds; the oldest go first. */
const BOARDS_LIMIT = 60;

/** The board that took over from a guest's, and the account it belongs to. */
export type AccountBoard = {
	/** The daily both boards are of. */
	date: string;
	sessionId: string;
	userId: string;
	/**
	 * The versions at the copy: of the guest's board, and of the account's
	 * after it. None when the account already had its own board.
	 */
	copied?: { from: number; to: number; hints?: number; mistakes?: number };
};
/** Keyed by the guest's session. */
type AccountBoards = Record<string, AccountBoard>;

type LocalDailies = { days: GuestDays; moved: boolean; boards: AccountBoards };

const NOTHING: LocalDailies = { days: {}, moved: false, boards: {} };

function parseBoards(stored: unknown): AccountBoards {
	if (typeof stored !== "object" || stored === null) return {};
	return Object.fromEntries(
		Object.entries(stored).filter(
			([, board]) =>
				typeof board?.date === "string" &&
				typeof board.sessionId === "string" &&
				typeof board.userId === "string",
		),
	);
}

/** What this page last read or wrote; storage may refuse to keep it. */
let current: LocalDailies | null = null;
let failedWriteBase: string | null = null;
const listeners = new Set<() => void>();

function read(): LocalDailies {
	if (current) return current;
	failedWriteBase = null;
	current = {
		days: parseGuestDays(readJson<unknown>(DAYS_KEY, null)),
		moved: readJson<unknown>(MOVED_KEY, false) === true,
		boards: parseBoards(readJson<unknown>(BOARDS_KEY, null)),
	};
	return current;
}

function set(next: LocalDailies) {
	current = next;
	for (const listener of listeners) listener();
}

function setDays(days: GuestDays) {
	writeJson(DAYS_KEY, days);
	set({ ...read(), days });
}

function subscribe(listener: () => void) {
	// Another tab solved or moved a day.
	const onStorage = (event: StorageEvent) => {
		if (!event.key || STORED_KEYS.includes(event.key)) {
			current = null;
			listener();
		}
	};
	listeners.add(listener);
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

/**
 * The guest boards of a daily this browser knows: those still to move and
 * those that moved to an account. The guest claim leaves them to the move.
 */
export function localDailyBoards() {
	const { days, boards } = read();
	return [
		...Object.entries(days).flatMap(([date, day]) =>
			day.saveId ? [{ sessionId: day.saveId, date }] : [],
		),
		...Object.entries(boards).map(([sessionId, board]) => ({
			sessionId,
			date: board.date,
		})),
	];
}

export function useLocalDailies(): LocalDailies {
	return useSyncExternalStore(subscribe, read, () => NOTHING);
}

/** Forgets what this page read, so a test can start from storage. */
export function reloadLocalDailies() {
	current = null;
}

export function startLocalDaily(date: string, sessionId: string) {
	setDays(startGuestDay(read().days, date, sessionId));
}

export function solveLocalDaily(solve: DailySolve) {
	setDays(solveGuestDay(read().days, solve));
}

/** The `sent` days are in the account now; `announce` when one was a solve. */
export function clearLocalDailies(sent: GuestDays, announce: boolean) {
	const days = withoutSentDays(read().days, sent);
	if (Object.keys(days).length) writeJson(DAYS_KEY, days);
	else removeStored(DAYS_KEY);
	if (announce) writeJson(MOVED_KEY, true);
	set({ ...read(), days, moved: announce || read().moved });
}

// The account page may have no storage listener. Recheck storage before
// editing, including on retries after a failed write.
function latestBoards() {
	const stored = parseBoards(readJson<unknown>(BOARDS_KEY, read().boards));
	// Keep memory-only changes while storage is unchanged.
	const retry =
		failedWriteBase !== null && failedWriteBase === JSON.stringify(stored);
	return { stored, latest: retry ? read().boards : stored, retry };
}

function setBoards(previous: AccountBoards, boards: AccountBoards) {
	failedWriteBase = writeJson(BOARDS_KEY, boards)
		? null
		: JSON.stringify(previous);
	set({ ...read(), boards });
}

export function forgetLocalBoards(userId: string) {
	const { stored, latest, retry } = latestBoards();
	const entries = Object.entries(latest);
	const remaining = entries.filter(([, board]) => board.userId !== userId);
	if (retry || remaining.length !== entries.length) {
		setBoards(stored, Object.fromEntries(remaining));
	} else {
		set({ ...read(), boards: stored });
	}
}

/** From now on `board` is where its account plays the guest's `sessionId`. */
export function moveLocalBoard(sessionId: string, board: AccountBoard) {
	const { stored, latest } = latestBoards();
	const { [sessionId]: _, ...rest } = latest;
	const boards = Object.fromEntries(
		[...Object.entries(rest), [sessionId, board] as const].slice(-BOARDS_LIMIT),
	);
	setBoards(stored, boards);
}

/** The player has read that their days moved. */
export function dismissMovedNotice() {
	removeStored(MOVED_KEY);
	set({ ...read(), moved: false });
}
