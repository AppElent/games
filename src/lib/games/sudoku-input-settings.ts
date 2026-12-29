import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	normalizeSudokuInputSettings,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import {
	createSudokuInputSettingsStore,
	type SudokuInputCloud,
} from "@arcadeclub/core/sudoku-input-sync";
import { useAuth } from "@clerk/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { readJson, readStored, writeJson } from "#/lib/games/local-store";
import { api } from "../../../convex/_generated/api";

/**
 * This browser's Sudoku input settings (tap cycle, corner-note layout,
 * hints). They are a player's habit rather than part of a puzzle, so they
 * stay with the device instead of each saved board. A signed-in player's
 * settings also follow them to every device (APP-2196, through
 * `@arcadeclub/core/sudoku-input-sync`); a guest's stay here.
 */
const KEY = "arcade-club.sudoku.input-settings";
/** Which account those settings belong to, and whether a change waits to sync. */
const SYNC_KEY = "arcade-club.sudoku.input-sync";

export function loadSudokuInputSettings(): SudokuInputSettings {
	return readStored(
		KEY,
		(raw) => normalizeSudokuInputSettings(JSON.parse(raw)),
		DEFAULT_SUDOKU_INPUT_SETTINGS,
	);
}

export function saveSudokuInputSettings(settings: SudokuInputSettings) {
	writeJson(KEY, settings);
}

function createStore() {
	return createSudokuInputSettingsStore({
		readSettings: loadSudokuInputSettings,
		writeSettings: saveSudokuInputSettings,
		readMark: () => readJson<unknown>(SYNC_KEY, null),
		writeMark: (mark) => writeJson(SYNC_KEY, mark),
	});
}

/**
 * The settings for one Sudoku board, kept in step with the account while it
 * is open: claimed at sign-in, a change sent as it is made, and a change on
 * another device taken as it arrives. Render it in the browser only.
 */
export function useSudokuInputSettings() {
	const [store] = useState(createStore);
	const settings = useSyncExternalStore(store.subscribe, store.get, store.get);
	const { userId } = useAuth();
	const { isAuthenticated } = useConvexAuth();
	const account = userId && isAuthenticated ? userId : null;
	const claim = useMutation(api.sudokuSettings.claimInputSettings);
	const set = useMutation(api.sudokuSettings.setInputSettings);
	const cloud = useMemo<SudokuInputCloud>(
		() => ({
			claim: (next, expectedSubject) =>
				claim({ settings: next, expectedSubject }),
			set: (next, expectedSubject) => set({ settings: next, expectedSubject }),
		}),
		[claim, set],
	);
	const accountSettings = useQuery(
		api.sudokuSettings.inputSettings,
		account ? {} : "skip",
	);

	const sync = useCallback(
		(userId: string) => {
			// The Convex client instrument reports a failed call. The change
			// stays here, marked pending, and the next change or visit retries.
			store.sync(userId, cloud).catch(() => {});
		},
		[store, cloud],
	);

	useEffect(() => {
		if (account) sync(account);
	}, [account, sync]);

	useEffect(() => {
		if (account && accountSettings !== undefined) {
			store.applyAccount(accountSettings, account);
		}
	}, [store, account, accountSettings]);

	const change = useCallback(
		(next: SudokuInputSettings) => {
			store.change(next, userId ?? null);
			if (account) sync(account);
		},
		[store, userId, account, sync],
	);
	return [settings, change] as const;
}
