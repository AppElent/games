/**
 * Everything this phone keeps between launches, and the only importer of
 * `expo-sqlite/kv-store`: the one Expo persistence module with synchronous
 * reads, which is what lets the first frame already be in the right language
 * and scheme and a game screen open its save without a loading state.
 *
 * Every read and write is best-effort. A store that will not open is a phone
 * that forgets something, not an error, and a value that does not parse reads
 * as nothing was saved: `readJson` returns `null` when the parser rejects the
 * value or throws, so a parser can lean on the decoders the game itself uses.
 */
import Storage from "expo-sqlite/kv-store";

/** Every key this app stores. Installed apps hold these, so they never change. */
export const STORAGE_KEYS = {
	locale: "arcade:locale",
	appearance: "arcade:appearance",
	guest: "arcade:guest",
	displayName: "arcade:display-name",
	seats: "arcade:seats",
	backgammonLocal: "arcade:backgammon:local",
	backgammonComputer: "arcade:backgammon:computer",
	coach: "arcade:coach",
	sudokuIndex: "arcade:sudoku:index",
	sudokuSave: (id: string) => `arcade:sudoku:save:${id}`,
	sudokuInputSettings: "arcade:sudoku:input-settings",
	/** Which account those settings belong to, and whether a change waits to sync. */
	sudokuInputSync: "arcade:sudoku:input-sync",
	sudokuHidden: "arcade:sudoku:hidden",
	sudokuDaily: "arcade:sudoku:daily",
	sudokuDailyMoved: "arcade:sudoku:daily-moved",
	sudokuDailyAccount: "arcade:sudoku:daily-account",
	welcome: "arcade:welcome",
	continueHidden: "arcade:continue:hidden",
	/** The release "What's new" last showed after an update (`seenReleaseKey`). */
	whatsNewSeen: "arcade:whats-new-seen",
	/** The last profile Convex answered, for one identity (`profile-cache`). */
	profile: "arcade:profile",
	/** The push token this phone registered, and the Clerk session it used (`push-device`). */
	pushRegistration: "arcade:push:registration",
	/** A sign-out's push release the server has not confirmed yet. */
	pushRelease: "arcade:push:release",
	/** The line before iOS's notification sheet was shown once. */
	pushExplained: "arcade:push:explained",
	/** The daily Sudoku reminder: on or off, and its local time (`sudoku-reminder`). */
	sudokuReminder: "arcade:sudoku:reminder",
	sudokuReminderDue: "arcade:sudoku:reminder:due",
} as const;

/** What was stored under this key, or `null` if nothing readable was. */
export function readText(key: string): string | null {
	try {
		return Storage.getItemSync(key);
	} catch {
		return null;
	}
}

/** Whether the value was saved: false when the store is full or locked. */
export function writeText(key: string, value: string): boolean {
	try {
		Storage.setItemSync(key, value);
		return true;
	} catch {
		// A full or locked store loses this write; the running game keeps working.
		return false;
	}
}

export function readJson<T>(
	key: string,
	parse: (value: unknown) => T | null,
): T | null {
	try {
		const raw = Storage.getItemSync(key);
		return raw ? parse(JSON.parse(raw)) : null;
	} catch {
		return null;
	}
}

export function writeJson(key: string, value: unknown): boolean {
	return writeText(key, JSON.stringify(value));
}

export function remove(key: string) {
	try {
		Storage.removeItemSync(key);
	} catch {
		// Readers validate what they get back, so a leftover value is harmless.
	}
}
