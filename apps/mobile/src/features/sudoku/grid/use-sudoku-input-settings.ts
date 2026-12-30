/**
 * This phone's Sudoku input settings (tap cycle, corner-note layout, hints).
 * They are a player's habit rather than part of a puzzle, so they live in
 * their own store entry instead of each save. A signed-in player's settings
 * also follow them to every device (APP-2196): the phone keeps them first,
 * then `useSudokuInputSettingsSync` sends a change to the account, also one
 * made offline, and takes the account's settings from their other devices.
 */
import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	normalizeSudokuInputSettings,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import {
	createSudokuInputSettingsStore,
	type SudokuInputCloud,
} from "@arcadeclub/core/sudoku-input-sync";
import { useAuth } from "@clerk/expo";
import { useConvex } from "convex/react";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { reportError } from "../../../observability/report";
import {
	readJson,
	STORAGE_KEYS,
	writeJson,
} from "../../../storage/local-store";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";

export function readSudokuInputSettings(): SudokuInputSettings {
	return (
		readJson(STORAGE_KEYS.sudokuInputSettings, normalizeSudokuInputSettings) ??
		DEFAULT_SUDOKU_INPUT_SETTINGS
	);
}

/** One store for the app, shared by every Sudoku screen and the sync. */
export const sudokuInputSettings = createSudokuInputSettingsStore({
	readSettings: readSudokuInputSettings,
	writeSettings: (settings) =>
		writeJson(STORAGE_KEYS.sudokuInputSettings, settings),
	readMark: () => readJson(STORAGE_KEYS.sudokuInputSync, (value) => value),
	writeMark: (mark) => writeJson(STORAGE_KEYS.sudokuInputSync, mark),
});

/** Sends what waits, or claims at sign-in; a failure retries on the next run. */
function syncNow(userId: string, cloud: SudokuInputCloud) {
	sudokuInputSettings.sync(userId, cloud).catch(reportError);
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

export function useSudokuInputSettings() {
	const settings = useSyncExternalStore(
		sudokuInputSettings.subscribe,
		sudokuInputSettings.get,
	);
	const { userId } = useAuth();
	const { ready } = useBackendAuthReady();
	const cloud = useCloud();
	const change = useCallback(
		(next: SudokuInputSettings) => {
			sudokuInputSettings.change(next, userId ?? null);
			if (ready && userId) syncNow(userId, cloud);
		},
		[userId, ready, cloud],
	);
	return [settings, change] as const;
}

/**
 * Keeps a signed-in player's settings in step with their account while the
 * app runs: at sign-in, when the app comes to the foreground, and whenever
 * the account's settings change on another device. Mounted once, at the
 * root, so a change made offline is sent even when Sudoku is not reopened.
 */
export function useSudokuInputSettingsSync() {
	const { userId } = useAuth();
	const { ready } = useBackendAuthReady();
	const cloud = useCloud();
	const account = useQuery(
		api.sudokuSettings.inputSettings,
		ready && userId ? {} : "skip",
	);

	useEffect(() => {
		sudokuInputSettings.signedIn(userId ?? null);
	}, [userId]);

	useEffect(() => {
		if (!ready || !userId) return;
		syncNow(userId, cloud);
		const foreground = AppState.addEventListener("change", (state) => {
			if (state === "active") syncNow(userId, cloud);
		});
		return () => foreground.remove();
	}, [ready, userId, cloud]);

	useEffect(() => {
		if (ready && userId && account !== undefined) {
			// The account has no settings although this device claimed for it
			// (its Arcade Club data was deleted): claim again.
			if (sudokuInputSettings.applyAccount(account, userId)) {
				syncNow(userId, cloud);
			}
		}
	}, [ready, userId, account, cloud]);
}
