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
 * so once.
 */
const DAYS_KEY = "arcade-club.sudoku.daily";
const MOVED_KEY = "arcade-club.sudoku.daily-moved";

type LocalDailies = { days: GuestDays; moved: boolean };

const NOTHING: LocalDailies = { days: {}, moved: false };

/** What this page last read or wrote; storage may refuse to keep it. */
let current: LocalDailies | null = null;
const listeners = new Set<() => void>();

function read(): LocalDailies {
	current ??= {
		days: parseGuestDays(readJson<unknown>(DAYS_KEY, null)),
		moved: readJson<unknown>(MOVED_KEY, false) === true,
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
		if (event.key === DAYS_KEY || event.key === MOVED_KEY || !event.key) {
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
	set({ days, moved: announce || read().moved });
}

/** The player has read that their days moved. */
export function dismissMovedNotice() {
	removeStored(MOVED_KEY);
	set({ ...read(), moved: false });
}
