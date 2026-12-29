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

/** The account's settings and their revision, which each saved change raises. */
export type SudokuInputAccount = {
	settings: SudokuInputSettings;
	revision: number;
};

/**
 * A change made on this device: the settings, the account revision it was
 * made on, and its number on this device, which tells changes apart.
 */
export type SudokuInputChange = {
	settings: SudokuInputSettings;
	base: number;
	id: number;
};

/**
 * The account this device's settings belong to, the account revision it last
 * knew, and the change made here that the account does not have yet (absent
 * when none waits).
 */
export type SudokuInputSyncMark = {
	account: string;
	known: number;
	pending?: SudokuInputChange;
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
	): Promise<SudokuInputAccount>;
	/**
	 * Saves a change made on revision `base` if the account is still at it;
	 * otherwise (`applied: false`) another device saved first, which also
	 * covers this change sent again after its answer was lost. Returns the
	 * account's settings either way.
	 */
	set(
		settings: SudokuInputSettings,
		base: number,
		userId: string,
	): Promise<SudokuInputAccount & { applied: boolean }>;
};

function isCount(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** A stored mark, or null when it is missing or not a mark. */
export function normalizeSudokuInputSyncMark(
	value: unknown,
): SudokuInputSyncMark | null {
	if (typeof value !== "object" || value === null) return null;
	const { account, known, pending } = value as Record<string, unknown>;
	if (typeof account !== "string" || account === "" || !isCount(known)) {
		return null;
	}
	if (typeof pending !== "object" || pending === null) {
		return { account, known };
	}
	const { settings, base, id } = pending as Record<string, unknown>;
	if (!isCount(base) || !isCount(id)) return { account, known };
	return {
		account,
		known,
		pending: { settings: normalizeSudokuInputSettings(settings), base, id },
	};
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
 * them. Create one per app, so every screen and the sync share it. Both are
 * kept in memory as well, so a device whose storage refuses writes still
 * syncs while the app runs; only a restart forgets what was not stored.
 */
export function createSudokuInputSettingsStore(
	storage: SudokuInputSyncStorage,
) {
	let settings = normalizeSudokuInputSettings(storage.readSettings());
	let mark = normalizeSudokuInputSyncMark(storage.readMark());
	const listeners = new Set<() => void>();
	let running = false;
	let again = false;
	let latest: { userId: string; cloud: SudokuInputCloud } | null = null;

	function put(next: SudokuInputSettings) {
		if (sameSudokuInputSettings(settings, next)) return;
		settings = next;
		storage.writeSettings(next);
		for (const listener of listeners) listener();
	}

	function setMark(next: SudokuInputSyncMark) {
		mark = next;
		storage.writeMark(next);
	}

	/** Takes the account's settings while this account is the one signed in. */
	function take(userId: string, account: SudokuInputAccount) {
		if (latest?.userId === userId) {
			put(normalizeSudokuInputSettings(account.settings));
		}
	}

	async function runOnce(userId: string, cloud: SudokuInputCloud) {
		const current = mark;
		// Revisions start at 1, so a mark still at 0 has not claimed yet: a
		// change made before the claim answered goes out after the claim.
		const claimed = current?.account === userId && current.known > 0;
		if (claimed && current.pending) {
			const sent = current.pending;
			const answer = await cloud.set(sent.settings, sent.base, userId);
			if (mark?.account !== userId || !mark.pending) {
				again = true;
				return;
			}
			if (mark.pending.id !== sent.id && answer.applied) {
				// A later change made here builds on the one just saved.
				setMark({
					account: userId,
					known: answer.revision,
					pending: { ...mark.pending, base: answer.revision },
				});
				again = true;
				return;
			}
			// Saved, or another device saved first: the account's settings
			// stand, and changes made here on the older revision give way.
			setMark({ account: userId, known: answer.revision });
			take(userId, answer);
			return;
		}
		if (claimed) return;
		const account = await cloud.claim(settings, userId);
		// The player signed out or switched account during the claim: the
		// answer is stale, and the next sign-in claims again.
		if (latest?.userId !== userId) {
			again = latest !== null;
			return;
		}
		if (mark?.account === userId && mark.pending) {
			// A change made during the claim is newer than what the account
			// holds: it goes out next, on the revision the claim returned.
			setMark({
				account: userId,
				known: account.revision,
				pending: { ...mark.pending, base: account.revision },
			});
			again = true;
			return;
		}
		setMark({ account: userId, known: account.revision });
		take(userId, account);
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
			if (!userId) return;
			// Before this account's claim answers, the device knows no revision
			// yet (0); the claim's answer rebases the change. A change another
			// account left unsent is dropped once this account takes the mark.
			const mine = mark?.account === userId ? mark : null;
			const known = mine?.known ?? 0;
			setMark({
				account: userId,
				known,
				pending: {
					settings: next,
					base: mine?.pending?.base ?? known,
					id: (mine?.pending?.id ?? 0) + 1,
				},
			});
		},
		/**
		 * The account's settings as the server reports them (null when it has
		 * none). Taken unless this device has not claimed for the account yet
		 * or holds a change still on its way.
		 */
		applyAccount(account: SudokuInputAccount | null, userId: string) {
			if (!account) return;
			if (mark?.account !== userId || mark.pending) return;
			setMark({ account: userId, known: account.revision });
			put(normalizeSudokuInputSettings(account.settings));
		},
		/**
		 * The player signed out: an answer still on its way no longer touches
		 * the device's settings, which are now a guest's, and nothing more is
		 * sent until the next `sync`. A pending change stays in the mark.
		 */
		signOut() {
			latest = null;
		},
		/**
		 * Claims at sign-in, or sends a pending change. One run at a time; a
		 * call during a run runs once more after it, for the latest account,
		 * even when the run failed. Rejects when the last attempt failed,
		 * leaving the mark so the next run tries again.
		 */
		async sync(userId: string, cloud: SudokuInputCloud) {
			latest = { userId, cloud };
			if (running) {
				again = true;
				return;
			}
			running = true;
			let failure: { error: unknown } | null = null;
			try {
				do {
					again = false;
					failure = null;
					try {
						await runOnce(latest.userId, latest.cloud);
					} catch (error) {
						failure = { error };
					}
				} while (again);
			} finally {
				running = false;
			}
			if (failure) throw failure.error;
		},
	};
}
