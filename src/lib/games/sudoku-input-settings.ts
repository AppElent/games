import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	normalizeSudokuInputSettings,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import {
	createSudokuInputSettingsStore,
	type SudokuInputCloud,
	type SudokuInputSettingsStore,
} from "@arcadeclub/core/sudoku-input-sync";
import { useAuth } from "@clerk/react";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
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

let store: SudokuInputSettingsStore | null = null;

/** One store per page, shared by the root sync and every board. Browser only. */
export function sudokuInputSettingsStore(): SudokuInputSettingsStore {
	store ??= createSudokuInputSettingsStore({
		readSettings: loadSudokuInputSettings,
		writeSettings: saveSudokuInputSettings,
		readMark: () => readJson<unknown>(SYNC_KEY, null),
		writeMark: (mark) => writeJson(SYNC_KEY, mark),
	});
	return store;
}

const subscribe = (listener: () => void) =>
	sudokuInputSettingsStore().subscribe(listener);
const snapshot = () => sudokuInputSettingsStore().get();
const serverSnapshot = () => DEFAULT_SUDOKU_INPUT_SETTINGS;

/** The signed-in account Convex holds the token of, or null. */
function useAccount() {
	const { userId } = useAuth();
	const { isAuthenticated } = useConvexAuth();
	return userId && isAuthenticated ? userId : null;
}

function useCloud(): SudokuInputCloud {
	const convex = useConvex();
	return useMemo(
		() => ({
			claim: (settings, token, expectedSubject) =>
				convex.mutation(api.sudokuSettings.claimInputSettings, {
					settings,
					token,
					expectedSubject,
				}),
			set: (settings, base, token, expectedSubject) =>
				convex.mutation(api.sudokuSettings.setInputSettings, {
					settings,
					base,
					token,
					expectedSubject,
				}),
		}),
		[convex],
	);
}

/**
 * Claims, or sends what waits. The Convex client instrument reports a failed
 * call; the change stays here, marked pending, and the next run retries.
 */
function syncNow(userId: string, cloud: SudokuInputCloud) {
	sudokuInputSettingsStore()
		.sync(userId, cloud)
		.catch(() => {});
}

/**
 * Keeps a signed-in player's settings in step with their account on every
 * page, beside the guest claim: claimed at sign-in, so a guest's settings
 * reach the account even when they never reopen Sudoku, sent again when the
 * browser is back online, and a change on another device taken as it arrives.
 */
export function SudokuInputSettingsSync() {
	const { userId } = useAuth();
	const account = useAccount();
	const cloud = useCloud();
	const accountSettings = useQuery(
		api.sudokuSettings.inputSettings,
		account ? {} : "skip",
	);

	useEffect(() => {
		sudokuInputSettingsStore().signedIn(userId ?? null);
	}, [userId]);

	useEffect(() => {
		if (!account) return;
		syncNow(account, cloud);
		const online = () => syncNow(account, cloud);
		window.addEventListener("online", online);
		return () => window.removeEventListener("online", online);
	}, [account, cloud]);

	useEffect(() => {
		if (account && accountSettings !== undefined) {
			// The account has no settings although this browser claimed for it
			// (its Arcade Club data was deleted): claim again.
			if (sudokuInputSettingsStore().applyAccount(accountSettings, account)) {
				syncNow(account, cloud);
			}
		}
	}, [account, accountSettings, cloud]);

	return null;
}

/** The settings for a Sudoku board, and a change that syncs when signed in. */
export function useSudokuInputSettings() {
	const settings = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
	const { userId } = useAuth();
	const account = useAccount();
	const cloud = useCloud();
	const change = useCallback(
		(next: SudokuInputSettings) => {
			sudokuInputSettingsStore().change(next, userId ?? null);
			if (account) syncNow(account, cloud);
		},
		[userId, account, cloud],
	);
	return [settings, change] as const;
}
