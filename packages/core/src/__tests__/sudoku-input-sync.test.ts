import { describe, expect, it, vi } from "vitest";
import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "../sudoku-input";
import {
	createSudokuInputSettingsStore,
	normalizeSudokuInputSyncMark,
	type SudokuInputAccount,
	type SudokuInputCloud,
	type SudokuInputSyncMark,
} from "../sudoku-input-sync";

const ERIC = "user_eric";
const OTHER = "user_other";

const CYCLE_OFF: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	tapCycle: { corner: false, center: false, color: false },
};
const TOP_RIGHT: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	cornerLayout: "topRight",
};
const BEGINNER: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	hintsUpTo: "beginner",
};

/** Storage as a device keeps it, so a "restart" is a new store on it. */
function memory(settings?: unknown, mark?: SudokuInputSyncMark) {
	const disk: { settings: unknown; mark: unknown; broken: boolean } = {
		settings,
		mark,
		broken: false,
	};
	return {
		disk,
		storage: {
			readSettings: () => disk.settings,
			writeSettings: (next: SudokuInputSettings) => {
				if (!disk.broken) disk.settings = next;
			},
			readMark: () => disk.mark,
			writeMark: (next: SudokuInputSyncMark) => {
				if (!disk.broken) disk.mark = next;
			},
		},
	};
}

/** The row without the token, which tests do not pin. */
function rowOf(row: Row) {
	return row && { settings: row.settings, revision: row.revision };
}

type Row = (SudokuInputAccount & { token?: string }) | null;

/** One account on the server, as `convex/sudokuSettings.ts` treats it. */
function server(saved: SudokuInputSettings | null = null) {
	const state: { row: Row; offline: boolean; loseAnswers: boolean } = {
		row: saved ? { settings: saved, revision: 1 } : null,
		offline: false,
		loseAnswers: false,
	};
	/** A change saved directly, as another device would. */
	function saveElsewhere(settings: SudokuInputSettings, token = "elsewhere") {
		state.row = { settings, revision: (state.row?.revision ?? 0) + 1, token };
		return state.row;
	}
	const cloud = {
		claim: vi.fn(
			async (
				settings: SudokuInputSettings,
				token: string,
				_userId: string,
			): Promise<SudokuInputAccount & { token?: string }> => {
				if (state.offline) throw new Error("offline");
				state.row ??= { settings, revision: 1, token };
				// The claim committed, but its answer never reaches the device.
				if (state.loseAnswers) throw new Error("answer lost");
				return { ...state.row };
			},
		),
		set: vi.fn(
			async (
				settings: SudokuInputSettings,
				base: number,
				token: string,
				_userId: string,
			): Promise<SudokuInputAccount & { applied: boolean; token?: string }> => {
				if (state.offline) throw new Error("offline");
				if (state.row && state.row.revision !== base) {
					return { applied: false, ...state.row };
				}
				const row = saveElsewhere(settings, token);
				// The save committed, but its answer never reaches the device.
				if (state.loseAnswers) throw new Error("answer lost");
				return { applied: true, ...row };
			},
		),
	} satisfies SudokuInputCloud;
	return { state, cloud, saveElsewhere };
}

describe("normalizeSudokuInputSyncMark", () => {
	it("reads a mark and refuses anything else", () => {
		const pending = { settings: TOP_RIGHT, base: 2, id: 1, token: "t" };
		expect(
			normalizeSudokuInputSyncMark({
				v: 1,
				account: ERIC,
				known: 2,
				pending,
				sent: ["t", 3],
			}),
		).toEqual({ v: 1, account: ERIC, known: 2, pending, sent: ["t"] });
		expect(
			normalizeSudokuInputSyncMark({
				v: 1,
				account: ERIC,
				known: 2,
				pending: true,
			}),
		).toEqual({ v: 1, account: ERIC, known: 2 });
		// A mark from before versions, or of another version, is not misread.
		expect(
			normalizeSudokuInputSyncMark({ account: ERIC, known: 2 }),
		).toBeNull();
		expect(
			normalizeSudokuInputSyncMark({ v: 2, account: ERIC, known: 2 }),
		).toBeNull();
		expect(normalizeSudokuInputSyncMark({ v: 1, account: ERIC })).toBeNull();
		expect(
			normalizeSudokuInputSyncMark({ v: 1, account: "", known: 1 }),
		).toBeNull();
		expect(normalizeSudokuInputSyncMark("x")).toBeNull();
		expect(normalizeSudokuInputSyncMark(null)).toBeNull();
	});
});

describe("a guest", () => {
	it("keeps settings on the device and never calls the server", () => {
		const { disk, storage } = memory();
		const store = createSudokuInputSettingsStore(storage);
		expect(store.get()).toEqual(DEFAULT_SUDOKU_INPUT_SETTINGS);
		store.change(TOP_RIGHT, null);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.settings).toEqual(TOP_RIGHT);
		expect(disk.mark).toBeUndefined();
	});

	it("reads old or corrupt stored settings as usable settings", () => {
		const { storage } = memory({ cornerLayout: "topRight", tapCycle: "x" });
		expect(createSudokuInputSettingsStore(storage).get()).toEqual(TOP_RIGHT);
	});
});

describe("signing in", () => {
	it("keeps a guest's settings on an account that has none", async () => {
		const { disk, storage } = memory(TOP_RIGHT);
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		expect(cloud.claim).toHaveBeenCalledWith(
			TOP_RIGHT,
			expect.any(String),
			ERIC,
		);
		expect(state.row?.settings).toEqual(TOP_RIGHT);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 1 });
	});

	it("takes the account's settings when it has some", async () => {
		const { disk, storage } = memory(TOP_RIGHT);
		const { state, cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		const listener = vi.fn();
		store.subscribe(listener);
		await store.sync(ERIC, cloud);
		expect(state.row?.settings).toEqual(CYCLE_OFF);
		expect(store.get()).toEqual(CYCLE_OFF);
		expect(disk.settings).toEqual(CYCLE_OFF);
		expect(listener).toHaveBeenCalledOnce();
	});

	it("claims once per account, then only sends changes", async () => {
		const { storage } = memory();
		const { cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		await store.sync(ERIC, cloud);
		expect(cloud.claim).toHaveBeenCalledOnce();
		expect(cloud.set).not.toHaveBeenCalled();
	});

	it("claims again for another account on the same device", async () => {
		const { disk, storage } = memory(undefined, {
			v: 1,
			account: ERIC,
			known: 1,
		});
		const { cloud } = server(TOP_RIGHT);
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(OTHER, cloud);
		expect(cloud.claim).toHaveBeenCalledWith(
			DEFAULT_SUDOKU_INPUT_SETTINGS,
			expect.any(String),
			OTHER,
		);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ v: 1, account: OTHER, known: 1 });
	});

	it("offers a change waiting for the account, never a later guest's", async () => {
		const { storage } = memory();
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		store.signedIn(null);
		store.change(BEGINNER, null);
		state.offline = false;
		await store.sync(ERIC, cloud);
		expect(cloud.claim).toHaveBeenLastCalledWith(
			CYCLE_OFF,
			expect.any(String),
			ERIC,
		);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 1 });
		expect(store.get()).toEqual(CYCLE_OFF);
	});

	it("lets a change made before a lost claim answer give way to a later one", async () => {
		const { storage } = memory();
		const { state, cloud, saveElsewhere } = server(
			DEFAULT_SUDOKU_INPUT_SETTINGS,
		);
		const store = createSudokuInputSettingsStore(storage);
		store.change(CYCLE_OFF, ERIC);
		cloud.claim.mockRejectedValueOnce(new Error("answer lost"));
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		saveElsewhere(TOP_RIGHT);

		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 2 });
		expect(restarted.get()).toEqual(TOP_RIGHT);
		expect(cloud.set).not.toHaveBeenCalled();
	});

	it("keeps a change made while a lost claim answer was on its way", async () => {
		const { storage } = memory(TOP_RIGHT);
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		state.loseAnswers = true;
		const claim = cloud.claim.getMockImplementation();
		cloud.claim.mockImplementationOnce(async (...args) => {
			store.change(CYCLE_OFF, ERIC);
			return claim?.(...args) ?? Promise.reject(new Error("no claim"));
		});
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		state.loseAnswers = false;
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 1 });

		const restarted = createSudokuInputSettingsStore(storage);
		expect(restarted.get()).toEqual(CYCLE_OFF);
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(restarted.get()).toEqual(CYCLE_OFF);
	});

	it("keeps a change made during a lost claim that offered an earlier one", async () => {
		const { storage } = memory();
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		// A change waits for the account before its claim.
		state.offline = true;
		store.change(BEGINNER, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		state.offline = false;
		state.loseAnswers = true;
		const claim = cloud.claim.getMockImplementation();
		cloud.claim.mockImplementationOnce(async (...args) => {
			store.change(CYCLE_OFF, ERIC);
			return claim?.(...args) ?? Promise.reject(new Error("no claim"));
		});
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		state.loseAnswers = false;
		expect(rowOf(state.row)).toEqual({ settings: BEGINNER, revision: 1 });

		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(restarted.get()).toEqual(CYCLE_OFF);
	});

	it("takes its own claim once a lost answer is retried without a later change", async () => {
		const { disk, storage } = memory();
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		state.offline = true;
		store.change(BEGINNER, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		state.offline = false;
		state.loseAnswers = true;
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		state.loseAnswers = false;

		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(cloud.set).not.toHaveBeenCalled();
		expect(rowOf(state.row)).toEqual({ settings: BEGINNER, revision: 1 });
		expect(restarted.get()).toEqual(BEGINNER);
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 1 });
	});

	it("keeps a change made during the claim and sends it next", async () => {
		const { storage } = memory();
		const { state, cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		cloud.claim.mockImplementationOnce(async () => {
			store.change(TOP_RIGHT, ERIC);
			return { settings: CYCLE_OFF, revision: 1 };
		});
		await store.sync(ERIC, cloud);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 2 });
	});
});

describe("changing a setting while signed in", () => {
	async function signedIn(saved: SudokuInputSettings | null = null) {
		const device = memory();
		const account = server(saved);
		const store = createSudokuInputSettingsStore(device.storage);
		await store.sync(ERIC, account.cloud);
		return { ...device, ...account, store };
	}

	it("sends the change to the account", async () => {
		const { state, cloud, disk, store } = await signedIn();
		store.change(CYCLE_OFF, ERIC);
		expect(disk.mark).toEqual({
			v: 1,
			account: ERIC,
			known: 1,
			pending: {
				settings: CYCLE_OFF,
				base: 1,
				id: 1,
				token: expect.any(String),
			},
		});
		await store.sync(ERIC, cloud);
		expect(cloud.set).toHaveBeenCalledWith(
			CYCLE_OFF,
			1,
			expect.any(String),
			ERIC,
		);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 2 });
	});

	it("sends each change in turn, each on the one saved before", async () => {
		const { state, cloud, store } = await signedIn();
		store.change(CYCLE_OFF, ERIC);
		await store.sync(ERIC, cloud);
		store.change(TOP_RIGHT, ERIC);
		await store.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 3 });
		expect(store.get()).toEqual(TOP_RIGHT);
	});

	it("keeps an offline change through a restart and sends it once online", async () => {
		const { state, cloud, disk, storage, store } = await signedIn();
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");

		const restarted = createSudokuInputSettingsStore(storage);
		expect(restarted.get()).toEqual(CYCLE_OFF);
		// The account's old value must not undo the change still waiting.
		restarted.applyAccount(
			{ settings: DEFAULT_SUDOKU_INPUT_SETTINGS, revision: 1 },
			ERIC,
		);
		expect(restarted.get()).toEqual(CYCLE_OFF);

		state.offline = false;
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 2 });
	});

	it("sends a second change made while the first was on its way", async () => {
		const { state, cloud, disk, store, saveElsewhere } = await signedIn();
		cloud.set.mockImplementationOnce(async (settings) => {
			const row = saveElsewhere(settings);
			store.change(TOP_RIGHT, ERIC);
			void store.sync(ERIC, cloud);
			return { applied: true, ...row };
		});
		store.change(CYCLE_OFF, ERIC);
		await store.sync(ERIC, cloud);
		expect(cloud.set).toHaveBeenCalledTimes(2);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 3 });
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 3 });
	});

	it("gives way to a later change saved on another device", async () => {
		const { state, cloud, store, saveElsewhere } = await signedIn();
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		saveElsewhere(TOP_RIGHT);
		state.offline = false;
		await store.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 2 });
		expect(store.get()).toEqual(TOP_RIGHT);
	});

	it("does not replay a saved change over a later one after a lost answer", async () => {
		const { state, cloud, storage, saveElsewhere, store } = await signedIn();
		state.loseAnswers = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		state.loseAnswers = false;
		saveElsewhere(TOP_RIGHT);

		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 3 });
		expect(restarted.get()).toEqual(TOP_RIGHT);
	});

	it("sends a change made after a lost answer on top of its own saved one", async () => {
		const { state, cloud, storage, store } = await signedIn();
		state.loseAnswers = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("answer lost");
		state.loseAnswers = false;
		state.offline = true;
		store.change(TOP_RIGHT, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		state.offline = false;

		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 3 });
		expect(restarted.get()).toEqual(TOP_RIGHT);
	});

	it("keeps syncing in memory when storage refuses writes", async () => {
		const { state, cloud, disk, store } = await signedIn(CYCLE_OFF);
		disk.broken = true;
		store.change(TOP_RIGHT, ERIC);
		await store.sync(ERIC, cloud);
		expect(cloud.claim).toHaveBeenCalledOnce();
		expect(state.row?.settings).toEqual(TOP_RIGHT);
		expect(store.get()).toEqual(TOP_RIGHT);
	});
});

describe("the account's settings from another device", () => {
	it("replace this device's once it has claimed", async () => {
		const { disk, storage } = memory();
		const { cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		store.applyAccount({ settings: CYCLE_OFF, revision: 2 }, ERIC);
		expect(store.get()).toEqual(CYCLE_OFF);
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 2 });
	});

	it("wait for the claim, and never apply to another account's device", () => {
		const { storage } = memory(TOP_RIGHT, { v: 1, account: OTHER, known: 1 });
		const store = createSudokuInputSettingsStore(storage);
		store.applyAccount({ settings: CYCLE_OFF, revision: 1 }, ERIC);
		expect(store.get()).toEqual(TOP_RIGHT);
	});

	it("leave the device's settings, and ask to claim again, when the account has none", () => {
		const { disk, storage } = memory(TOP_RIGHT, {
			v: 1,
			account: ERIC,
			known: 1,
		});
		const store = createSudokuInputSettingsStore(storage);
		expect(store.applyAccount(null, ERIC)).toBe(true);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 0 });
	});

	it("are claimed again after the account's data was deleted", async () => {
		const { disk, storage } = memory(TOP_RIGHT);
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		// Arcade Club data deleted from the account portal, then signed in again.
		state.row = null;
		const restarted = createSudokuInputSettingsStore(storage);
		await restarted.sync(ERIC, cloud);
		expect(restarted.applyAccount(null, ERIC)).toBe(true);
		await restarted.sync(ERIC, cloud);
		expect(cloud.claim).toHaveBeenCalledTimes(2);
		expect(rowOf(state.row)).toEqual({ settings: TOP_RIGHT, revision: 1 });
		expect(restarted.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ v: 1, account: ERIC, known: 1 });
	});

	it("ask nothing more when the account has none before the claim or with a change waiting", async () => {
		const unclaimed = memory(TOP_RIGHT, { v: 1, account: ERIC, known: 0 });
		expect(
			createSudokuInputSettingsStore(unclaimed.storage).applyAccount(
				null,
				ERIC,
			),
		).toBe(false);
		const other = memory(TOP_RIGHT, { v: 1, account: OTHER, known: 1 });
		expect(
			createSudokuInputSettingsStore(other.storage).applyAccount(null, ERIC),
		).toBe(false);
		// A waiting change recreates the row itself when it is sent.
		const { state, cloud } = server();
		const device = memory();
		const store = createSudokuInputSettingsStore(device.storage);
		await store.sync(ERIC, cloud);
		state.row = null;
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		expect(store.applyAccount(null, ERIC)).toBe(false);
		state.offline = false;
		await store.sync(ERIC, cloud);
		expect(rowOf(state.row as Row)?.settings).toEqual(CYCLE_OFF);
		expect(cloud.claim).toHaveBeenCalledOnce();
	});
});

describe("switching account or signing out", () => {
	it("drops a claim's answer once another account is signed in", async () => {
		const { disk, storage } = memory();
		const eric = server(CYCLE_OFF);
		const other = server();
		const store = createSudokuInputSettingsStore(storage);
		let answer: (account: SudokuInputAccount) => void = () => {};
		eric.cloud.claim.mockImplementationOnce(
			() => new Promise<SudokuInputAccount>((done) => (answer = done)),
		);
		const first = store.sync(ERIC, eric.cloud);
		// The other account signs in and changes a setting before Eric's answer.
		store.signedIn(OTHER);
		void store.sync(OTHER, other.cloud);
		store.change(TOP_RIGHT, OTHER);
		answer({ settings: CYCLE_OFF, revision: 1 });
		await first;
		expect(rowOf(other.state.row)).toEqual({
			settings: TOP_RIGHT,
			revision: 1,
		});
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ v: 1, account: OTHER, known: 1 });
	});

	it("keeps a new account's edit made before the backend knows it", async () => {
		const { disk, storage } = memory();
		const eric = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		let answer: (account: SudokuInputAccount) => void = () => {};
		eric.cloud.claim.mockImplementationOnce(
			() => new Promise<SudokuInputAccount>((done) => (answer = done)),
		);
		const first = store.sync(ERIC, eric.cloud);
		// Clerk has switched to the other account; Convex has not caught up.
		store.signedIn(OTHER);
		store.change(TOP_RIGHT, OTHER);
		answer({ settings: CYCLE_OFF, revision: 1 });
		await first;
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toMatchObject({
			account: OTHER,
			pending: { settings: TOP_RIGHT },
		});
		expect(eric.cloud.claim).toHaveBeenCalledOnce();
	});

	it("leaves a guest's edits alone when a claim answers after sign-out", async () => {
		const { disk, storage } = memory();
		const { cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		let answer: (account: SudokuInputAccount) => void = () => {};
		cloud.claim.mockImplementationOnce(
			() => new Promise<SudokuInputAccount>((done) => (answer = done)),
		);
		const first = store.sync(ERIC, cloud);
		store.signedIn(null);
		store.change(TOP_RIGHT, null);
		answer({ settings: CYCLE_OFF, revision: 1 });
		await first;
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toBeUndefined();
		expect(cloud.claim).toHaveBeenCalledOnce();
	});

	it("leaves a guest's edits alone when a save answers after sign-out", async () => {
		const device = memory();
		const { state, cloud, saveElsewhere } = server();
		const store = createSudokuInputSettingsStore(device.storage);
		await store.sync(ERIC, cloud);
		let answer: () => void = () => {};
		cloud.set.mockImplementationOnce(async (settings) => {
			await new Promise<void>((done) => (answer = done));
			return { applied: true, ...saveElsewhere(settings) };
		});
		store.change(CYCLE_OFF, ERIC);
		const sending = store.sync(ERIC, cloud);
		store.signedIn(null);
		store.change(BEGINNER, null);
		answer();
		await sending;
		expect(store.get()).toEqual(BEGINNER);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(device.disk.mark).toEqual({ v: 1, account: ERIC, known: 2 });
	});

	it("still runs a sync asked for during one that fails", async () => {
		const { storage } = memory(TOP_RIGHT);
		const eric = server();
		const other = server();
		const store = createSudokuInputSettingsStore(storage);
		let fail: (error: Error) => void = () => {};
		eric.cloud.claim.mockImplementationOnce(
			() => new Promise<SudokuInputAccount>((_, reject) => (fail = reject)),
		);
		const first = store.sync(ERIC, eric.cloud);
		void store.sync(OTHER, other.cloud);
		fail(new Error("offline"));
		await first;
		expect(other.state.row?.settings).toEqual(TOP_RIGHT);
	});

	it("keeps a signed-out account's unsent change apart from a guest's edits", async () => {
		const { disk, storage } = memory();
		const { state, cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		// Signed out, a guest picks other settings on this device.
		store.change(BEGINNER, null);
		expect(store.get()).toEqual(BEGINNER);
		expect(disk.mark).toEqual({
			v: 1,
			account: ERIC,
			known: 1,
			pending: {
				settings: CYCLE_OFF,
				base: 1,
				id: 1,
				token: expect.any(String),
			},
			sent: [expect.any(String)],
		});

		state.offline = false;
		await store.sync(ERIC, cloud);
		expect(rowOf(state.row)).toEqual({ settings: CYCLE_OFF, revision: 2 });
		expect(store.get()).toEqual(CYCLE_OFF);
	});
});
