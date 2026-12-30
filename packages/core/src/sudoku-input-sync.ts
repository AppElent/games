/**
 * Sudoku input settings that follow a signed-in player across devices
 * (APP-2196). Each device keeps its settings locally, as before, so a guest
 * sees no change and the board never waits for the network. For a signed-in
 * player the device also keeps a sync mark: which account its settings belong
 * to, and a change made here that still has to reach that account.
 *
 * - At sign-in (no mark for this account yet), the device offers its settings
 *   with `claim` (a change already waiting for that account, if any): the
 *   server keeps them only when the account has none, and returns the
 *   account's settings either way, which the device takes. A claim carries a
 *   token too, so a device whose claim answer was lost recognises its own
 *   claim and still sends a change made meanwhile (APP-2341).
 * - When the account has no settings although the device claimed for it (its
 *   Arcade Club data was deleted), the device claims again.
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
 * made on, its number on this device (which tells changes apart during a
 * claim) and a random token the server keeps with the change it saved last.
 */
export type SudokuInputChange = {
	settings: SudokuInputSettings;
	base: number;
	id: number;
	token: string;
};

/** Bumped when the stored mark changes shape; an older mark is not misread. */
export const SUDOKU_INPUT_SYNC_MARK_VERSION = 1;

/**
 * The account this device's settings belong to, the account revision it last
 * knew (0 before its claim answered), the change made here that the account
 * does not have yet, and the tokens of changes sent but not yet answered, by
 * which a lost answer is recognised as this device's own saved change.
 */
export type SudokuInputSyncMark = {
	v: typeof SUDOKU_INPUT_SYNC_MARK_VERSION;
	account: string;
	known: number;
	pending?: SudokuInputChange;
	sent?: string[];
};

export type SudokuInputSyncStorage = {
	readSettings(): unknown;
	writeSettings(settings: SudokuInputSettings): void;
	readMark(): unknown;
	writeMark(mark: SudokuInputSyncMark): void;
};

export type SudokuInputCloud = {
	/**
	 * Saves `settings` with `token` unless the account has some; returns the
	 * account's, with the token of the claim or change saved last. Both calls
	 * name the account, so the server refuses one that reaches it after a
	 * switch to another account.
	 */
	claim(
		settings: SudokuInputSettings,
		token: string,
		userId: string,
	): Promise<SudokuInputAccount & { token?: string }>;
	/**
	 * Saves a change made on revision `base` if the account is still at it,
	 * keeping `token` with it; otherwise (`applied: false`) returns the
	 * account's settings with the token of the change saved last, so a device
	 * whose answer was lost knows when that change was its own.
	 */
	set(
		settings: SudokuInputSettings,
		base: number,
		token: string,
		userId: string,
	): Promise<SudokuInputAccount & { applied: boolean; token?: string }>;
};

/** Tokens of changes sent but not yet answered that a mark remembers. */
const SENT_KEPT = 8;

function isCount(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function newToken(): string {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** A stored mark, or null when it is missing, of another version or not a mark. */
export function normalizeSudokuInputSyncMark(
	value: unknown,
): SudokuInputSyncMark | null {
	if (typeof value !== "object" || value === null) return null;
	const { v, account, known, pending, sent } = value as Record<string, unknown>;
	if (v !== SUDOKU_INPUT_SYNC_MARK_VERSION) return null;
	if (typeof account !== "string" || account === "" || !isCount(known)) {
		return null;
	}
	const mark: SudokuInputSyncMark = { v, account, known };
	if (Array.isArray(sent)) {
		const tokens = sent.filter((t): t is string => typeof t === "string");
		if (tokens.length > 0) mark.sent = tokens.slice(-SENT_KEPT);
	}
	if (typeof pending === "object" && pending !== null) {
		const { settings, base, id, token } = pending as Record<string, unknown>;
		if (isCount(base) && isCount(id) && typeof token === "string") {
			mark.pending = {
				settings: normalizeSudokuInputSettings(settings),
				base,
				id,
				token,
			};
		}
	}
	return mark;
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
	type Active = { userId: string; cloud: SudokuInputCloud };
	let latest: Active | null = null;
	/** The claim on its way, whose token a change made meanwhile remembers. */
	let claiming: { userId: string; token: string } | null = null;

	function put(next: SudokuInputSettings) {
		if (sameSudokuInputSettings(settings, next)) return;
		settings = next;
		storage.writeSettings(next);
		for (const listener of listeners) listener();
	}

	function setMark(next: Omit<SudokuInputSyncMark, "v">) {
		mark = { v: SUDOKU_INPUT_SYNC_MARK_VERSION, ...next };
		storage.writeMark(mark);
	}

	/** This account's mark, or null when the device's belongs to another. */
	function markOf(userId: string) {
		return mark?.account === userId ? mark : null;
	}

	/** Takes the account's settings while this account is the one signed in. */
	function take(userId: string, account: SudokuInputAccount) {
		if (latest?.userId === userId) {
			put(normalizeSudokuInputSettings(account.settings));
		}
	}

	async function send(userId: string, cloud: SudokuInputCloud) {
		const before = markOf(userId);
		if (!before?.pending) return;
		const change = before.pending;
		const sent = [...(before.sent ?? []), change.token].slice(-SENT_KEPT);
		setMark({ ...before, sent });
		const answer = await cloud.set(
			change.settings,
			change.base,
			change.token,
			userId,
		);
		const now = markOf(userId);
		// Another account took the device meanwhile; it starts afresh.
		if (!now) return;
		const savedLast = answer.applied ? change.token : answer.token;
		const mine =
			savedLast !== undefined && (now.sent ?? []).includes(savedLast);
		if (mine && now.pending && now.pending.token !== savedLast) {
			// The account holds this device's last sent change; a later one made
			// here builds on it and goes out next.
			setMark({
				account: userId,
				known: answer.revision,
				pending: { ...now.pending, base: answer.revision },
			});
			again = true;
			return;
		}
		// Saved, or another device saved first: the account's settings stand,
		// and changes made here on an older revision give way.
		setMark({ account: userId, known: answer.revision });
		take(userId, answer);
	}

	async function claim(userId: string, cloud: SudokuInputCloud) {
		// A change already waiting for this account was made before the device
		// knew its settings: it is what the device offers, never a guest's.
		const waiting = markOf(userId)?.pending;
		// The claim carries the waiting change's token, or a new one. A change
		// made while it is on its way remembers that token as sent, so the next
		// run recognises this claim if its answer is lost.
		const token = waiting?.token ?? newToken();
		claiming = { userId, token };
		let account: SudokuInputAccount & { token?: string };
		try {
			account = await cloud.claim(waiting?.settings ?? settings, token, userId);
		} finally {
			claiming = null;
		}
		// The player signed out or switched account during the claim: the
		// answer is stale, and the next sign-in claims again.
		if (latest?.userId !== userId) return;
		const now = markOf(userId);
		// The account holds a claim this device sent earlier whose answer was
		// lost: a change waiting here that is not that claim came after it.
		const mine =
			account.token !== undefined && (now?.sent ?? []).includes(account.token);
		if (
			now?.pending &&
			(now.pending.id !== waiting?.id ||
				(mine && now.pending.token !== account.token))
		) {
			// A change made during the claim, or during an earlier claim whose
			// answer was lost, is newer than what the account holds: it goes out
			// next, on the revision the claim returned.
			setMark({
				account: userId,
				known: account.revision,
				pending: { ...now.pending, base: account.revision },
			});
			again = true;
			return;
		}
		setMark({ account: userId, known: account.revision });
		take(userId, account);
	}

	async function runOnce(userId: string, cloud: SudokuInputCloud) {
		// Revisions are never 0, so a mark still at 0 has not claimed yet.
		const known = markOf(userId)?.known ?? 0;
		if (known > 0) await send(userId, cloud);
		else await claim(userId, cloud);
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
			// A change another account left unsent is dropped once this account
			// takes the mark.
			const mine = markOf(userId);
			const known = mine?.known ?? 0;
			let sent = mine?.sent;
			if (claiming?.userId === userId && !sent?.includes(claiming.token)) {
				sent = [...(sent ?? []), claiming.token].slice(-SENT_KEPT);
			}
			setMark({
				account: userId,
				known,
				pending: {
					settings: next,
					base: mine?.pending?.base ?? known,
					id: (mine?.pending?.id ?? 0) + 1,
					token: newToken(),
				},
				...(sent ? { sent } : {}),
			});
		},
		/**
		 * The account's settings as the server reports them (null when it has
		 * none). Taken unless this device has not claimed for the account yet
		 * or holds a change still on its way. Returns true when the account has
		 * none although this device claimed for it, as after its Arcade Club
		 * data was deleted: the mark is then unclaimed again, and `sync` claims
		 * with this device's settings.
		 */
		applyAccount(account: SudokuInputAccount | null, userId: string): boolean {
			const mine = markOf(userId);
			if (!mine || mine.known === 0 || mine.pending) return false;
			if (!account) {
				setMark({ account: userId, known: 0 });
				return true;
			}
			setMark({ account: userId, known: account.revision });
			put(normalizeSudokuInputSettings(account.settings));
			return false;
		},
		/**
		 * Who is signed in now (null: nobody). Call it as soon as that changes,
		 * before the backend knows: an answer still on its way for another
		 * account then no longer touches this device's settings, and nothing
		 * more goes out for it. Its pending change stays in the mark.
		 */
		signedIn(userId: string | null) {
			if (latest && latest.userId !== userId) latest = null;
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
				let run: Active | null = latest;
				while (run) {
					again = false;
					failure = null;
					try {
						await runOnce(run.userId, run.cloud);
					} catch (error) {
						failure = { error };
					}
					run = again || latest?.userId !== run.userId ? latest : null;
				}
			} finally {
				running = false;
			}
			if (failure) throw failure.error;
		},
	};
}
