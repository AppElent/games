import { describe, expect, it, vi } from "vitest";
import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "../sudoku-input";
import {
	createSudokuInputSettingsStore,
	normalizeSudokuInputSyncMark,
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

/** Storage as a device keeps it, so a "restart" is a new store on it. */
function memory(settings?: unknown, mark?: SudokuInputSyncMark) {
	const disk: { settings: unknown; mark: unknown } = { settings, mark };
	return {
		disk,
		storage: {
			readSettings: () => disk.settings,
			writeSettings: (next: SudokuInputSettings) => {
				disk.settings = next;
			},
			readMark: () => disk.mark,
			writeMark: (next: SudokuInputSyncMark) => {
				disk.mark = next;
			},
		},
	};
}

/** An account on the server, as the mutations treat it. */
function server(saved: SudokuInputSettings | null = null) {
	const state = { saved, offline: false };
	const cloud = {
		claim: vi.fn(async (settings: SudokuInputSettings, _userId: string) => {
			if (state.offline) throw new Error("offline");
			state.saved ??= settings;
			return state.saved;
		}),
		set: vi.fn(async (settings: SudokuInputSettings, _userId: string) => {
			if (state.offline) throw new Error("offline");
			state.saved = settings;
			return null;
		}),
	} satisfies SudokuInputCloud;
	return { state, cloud };
}

describe("normalizeSudokuInputSyncMark", () => {
	it("reads a mark and refuses anything else", () => {
		expect(
			normalizeSudokuInputSyncMark({ account: ERIC, pending: TOP_RIGHT }),
		).toEqual({ account: ERIC, pending: TOP_RIGHT });
		expect(
			normalizeSudokuInputSyncMark({ account: ERIC, pending: true }),
		).toEqual({ account: ERIC });
		expect(normalizeSudokuInputSyncMark({ account: ERIC })).toEqual({
			account: ERIC,
		});
		expect(normalizeSudokuInputSyncMark({ account: "" })).toBeNull();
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
		expect(cloud.claim).toHaveBeenCalledWith(TOP_RIGHT, ERIC);
		expect(state.saved).toEqual(TOP_RIGHT);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ account: ERIC });
	});

	it("takes the account's settings when it has some", async () => {
		const { disk, storage } = memory(TOP_RIGHT);
		const { state, cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		const listener = vi.fn();
		store.subscribe(listener);
		await store.sync(ERIC, cloud);
		expect(state.saved).toEqual(CYCLE_OFF);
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
			account: ERIC,
		});
		const { cloud } = server(TOP_RIGHT);
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(OTHER, cloud);
		expect(cloud.claim).toHaveBeenCalledWith(
			DEFAULT_SUDOKU_INPUT_SETTINGS,
			OTHER,
		);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ account: OTHER });
	});

	it("keeps a change made during the claim and sends it next", async () => {
		const { storage } = memory();
		const { state, cloud } = server(CYCLE_OFF);
		const store = createSudokuInputSettingsStore(storage);
		cloud.claim.mockImplementationOnce(async () => {
			store.change(TOP_RIGHT, ERIC);
			return CYCLE_OFF;
		});
		await store.sync(ERIC, cloud);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(state.saved).toEqual(TOP_RIGHT);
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
		expect(disk.mark).toEqual({ account: ERIC, pending: CYCLE_OFF });
		await store.sync(ERIC, cloud);
		expect(cloud.set).toHaveBeenCalledWith(CYCLE_OFF, ERIC);
		expect(state.saved).toEqual(CYCLE_OFF);
		expect(disk.mark).toEqual({ account: ERIC });
	});

	it("keeps an offline change through a restart and sends it once online", async () => {
		const { state, cloud, disk, storage, store } = await signedIn();
		state.offline = true;
		store.change(CYCLE_OFF, ERIC);
		await expect(store.sync(ERIC, cloud)).rejects.toThrow("offline");
		expect(disk.mark).toEqual({ account: ERIC, pending: CYCLE_OFF });

		const restarted = createSudokuInputSettingsStore(storage);
		expect(restarted.get()).toEqual(CYCLE_OFF);
		// The account's old value must not undo the change still waiting.
		restarted.applyAccount(DEFAULT_SUDOKU_INPUT_SETTINGS, ERIC);
		expect(restarted.get()).toEqual(CYCLE_OFF);

		state.offline = false;
		await restarted.sync(ERIC, cloud);
		expect(state.saved).toEqual(CYCLE_OFF);
		expect(disk.mark).toEqual({ account: ERIC });
	});

	it("sends a second change made while the first was on its way", async () => {
		const { state, cloud, disk, store } = await signedIn();
		cloud.set.mockImplementationOnce(async (settings) => {
			state.saved = settings;
			store.change(TOP_RIGHT, ERIC);
			void store.sync(ERIC, cloud);
			return null;
		});
		store.change(CYCLE_OFF, ERIC);
		await store.sync(ERIC, cloud);
		expect(cloud.set).toHaveBeenCalledTimes(2);
		expect(state.saved).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ account: ERIC });
	});
});

describe("the account's settings from another device", () => {
	it("replace this device's once it has claimed", async () => {
		const { storage } = memory();
		const { cloud } = server();
		const store = createSudokuInputSettingsStore(storage);
		await store.sync(ERIC, cloud);
		store.applyAccount(CYCLE_OFF, ERIC);
		expect(store.get()).toEqual(CYCLE_OFF);
	});

	it("wait for the claim, and never apply to another account's device", () => {
		const { storage } = memory(TOP_RIGHT, { account: OTHER });
		const store = createSudokuInputSettingsStore(storage);
		store.applyAccount(CYCLE_OFF, ERIC);
		expect(store.get()).toEqual(TOP_RIGHT);
	});

	it("leave the device's settings when the account has none", async () => {
		const { storage } = memory(TOP_RIGHT, { account: ERIC });
		const store = createSudokuInputSettingsStore(storage);
		store.applyAccount(null, ERIC);
		expect(store.get()).toEqual(TOP_RIGHT);
	});
});

describe("switching account or signing out", () => {
	it("drops a claim's answer once another account is signed in", async () => {
		const { disk, storage } = memory();
		const eric = server(CYCLE_OFF);
		const other = server(DEFAULT_SUDOKU_INPUT_SETTINGS);
		const store = createSudokuInputSettingsStore(storage);
		let answer: (settings: SudokuInputSettings) => void = () => {};
		eric.cloud.claim.mockImplementationOnce(
			() => new Promise<SudokuInputSettings>((done) => (answer = done)),
		);
		const first = store.sync(ERIC, eric.cloud);
		// The other account signs in and changes a setting before Eric's answer.
		store.change(TOP_RIGHT, OTHER);
		void store.sync(OTHER, other.cloud);
		answer(CYCLE_OFF);
		await first;
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(other.state.saved).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ account: OTHER });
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
		store.change(TOP_RIGHT, null);
		expect(store.get()).toEqual(TOP_RIGHT);
		expect(disk.mark).toEqual({ account: ERIC, pending: CYCLE_OFF });

		state.offline = false;
		await store.sync(ERIC, cloud);
		expect(state.saved).toEqual(CYCLE_OFF);
		expect(store.get()).toEqual(CYCLE_OFF);
		expect(disk.mark).toEqual({ account: ERIC });
	});
});
