/**
 * Sudoku input settings that follow a signed-in player across devices
 * (APP-2196). Each device keeps its settings locally, as before, so a guest
 * sees no change and the board never waits for the network. For a signed-in
 * player the device also keeps a sync mark: which account its settings belong
 * to, and a change made here that still has to reach that account.
 *
 * - At sign-in (no mark for this account yet), the device offers its settings
 *   with `claim`: the server keeps them only when the account has none, and
 *   returns the account's settings either way, which the device takes.
 * - A change while signed in is kept locally first and copied into the mark
 *   as pending, then sent with `set`. A pending change survives an app kill
 *   and a sign-out, and goes out on the next run for its account, so a change
 *   made offline syncs once the device is back. A guest's later edits change
 *   only the device's settings, never the account's pending change.
 * - The account's settings, as a live query reports them, replace the local
 *   ones unless a change made here is still pending.
 *
 * The web and the phone app each give this a storage and the Convex calls.
 */
import {
	normalizeSudokuInputSettings,
	type SudokuInputSettings,
} from "./sudoku-input";

/**
 * The account this device's settings belong to, and the change made here for
 * it that the account does not have yet (absent when none waits).
 */
export type SudokuInputSyncMark = {
	account: string;
	pending?: SudokuInputSettings;
};

export type SudokuInputSyncStorage = {
	readSettings(): unknown;
	writeSettings(settings: SudokuInputSettings): void;
	readMark(): unknown;
	writeMark(mark: SudokuInputSyncMark): void;
};

export type SudokuInputCloud = {
	/**
	 * Saves `settings` unless the account has some; returns the account's.
	 * Both calls name the account, so the server refuses one that reaches it
	 * after a switch to another account.
	 */
	claim(
		settings: SudokuInputSettings,
		userId: string,
	): Promise<SudokuInputSettings>;
	/** Replaces the account's settings. */
	set(settings: SudokuInputSettings, userId: string): Promise<unknown>;
};

/** A stored mark, or null when it is missing or not a mark. */
export function normalizeSudokuInputSyncMark(
	value: unknown,
): SudokuInputSyncMark | null {
	if (typeof value !== "object" || value === null) return null;
	const { account, pending } = value as Record<string, unknown>;
	if (typeof account !== "string" || account === "") return null;
	return typeof pending === "object" && pending !== null
		? { account, pending: normalizeSudokuInputSettings(pending) }
		: { account };
}

export function sameSudokuInputSettings(
	a: SudokuInputSettings,
	b: SudokuInputSettings,
): boolean {
	return (
		a.tapCycle.corner === b.tapCycle.corner &&
		a.tapCycle.center === b.tapCycle.center &&
		a.tapCycle.color === b.tapCycle.color &&
		a.cornerLayout === b.cornerLayout &&
		a.hintsUpTo === b.hintsUpTo &&
		a.showHintLevel === b.showHintLevel
	);
}

export type SudokuInputSettingsStore = ReturnType<
	typeof createSudokuInputSettingsStore
>;

/**
 * One device's settings and sync mark, with listeners for screens that show
 * them. Create one per app, so every screen and the sync share it.
 */
export function createSudokuInputSettingsStore(
	storage: SudokuInputSyncStorage,
) {
	let settings = normalizeSudokuInputSettings(storage.readSettings());
	const listeners = new Set<() => void>();
	let running = false;
	let again = false;
	let latest: { userId: string; cloud: SudokuInputCloud } | null = null;

	function mark() {
		return normalizeSudokuInputSyncMark(storage.readMark());
	}

	function put(next: SudokuInputSettings) {
		if (sameSudokuInputSettings(settings, next)) return;
		settings = next;
		storage.writeSettings(next);
		for (const listener of listeners) listener();
	}

	async function runOnce(userId: string, cloud: SudokuInputCloud) {
		const current = mark();
		if (current?.account === userId && current.pending) {
			const sent = current.pending;
			await cloud.set(sent, userId);
			const after = mark();
			// A change made while this one was on its way, or another account's
			// mark, stays as it is; the next run handles it.
			if (
				after?.account !== userId ||
				!after.pending ||
				!sameSudokuInputSettings(after.pending, sent)
			) {
				again = true;
				return;
			}
			storage.writeMark({ account: userId });
			// Still signed in as this account: its settings are the ones sent.
			if (latest?.userId === userId) put(sent);
			return;
		}
		if (current?.account === userId) return;
		const account = await cloud.claim(settings, userId);
		const after = mark();
		// The player switched account or made a change during the claim: the
		// answer is stale, and what waits goes out on the next run. A change
		// another account left unsent is dropped once this account takes the mark.
		if (
			latest?.userId !== userId ||
			(after?.account === userId && after.pending)
		) {
			again = true;
			return;
		}
		put(normalizeSudokuInputSettings(account));
		storage.writeMark({ account: userId });
	}

	return {
		get: () => settings,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		/**
		 * A change the player made. Signed in, it waits in the mark for their
		 * account; call `sync` afterwards to send it. A guest's stays on this
		 * device, beside any change a signed-out account still waits to send.
		 */
		change(next: SudokuInputSettings, userId: string | null) {
			put(next);
			if (userId) storage.writeMark({ account: userId, pending: next });
		},
		/**
		 * The account's settings as the server reports them (null when it has
		 * none). Taken unless this device has not claimed for the account yet
		 * or holds a change still on its way.
		 */
		applyAccount(account: SudokuInputSettings | null, userId: string) {
			if (!account) return;
			const current = mark();
			if (current?.account !== userId || current.pending) return;
			put(normalizeSudokuInputSettings(account));
		},
		/**
		 * Claims at sign-in, or sends a pending change. One run at a time; a
		 * call during a run runs once more after it, for the latest account. Rejects when a call fails,
		 * leaving the mark so the next run tries again.
		 */
		async sync(userId: string, cloud: SudokuInputCloud) {
			latest = { userId, cloud };
			if (running) {
				again = true;
				return;
			}
			running = true;
			try {
				do {
					again = false;
					await runOnce(latest.userId, latest.cloud);
				} while (again);
			} finally {
				running = false;
				again = false;
			}
		},
	};
}
