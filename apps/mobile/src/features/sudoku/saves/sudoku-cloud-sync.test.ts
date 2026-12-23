import { MAX_FOLDED_RUNNING_SECONDS } from "@arcadeclub/core/elapsed";
import {
	createBoardState,
	serializeBoard,
} from "@arcadeclub/core/sudoku-board";
import { addDays, utcDailyDate } from "@arcadeclub/core/sudoku-daily";
import { ConvexError } from "convex/values";
import type { Id } from "../../../convex/api";
import { createDailySave } from "../daily/create-daily-save";
import {
	clearGuestDays,
	dismissMovedNotice,
	guestDaysMoved,
	readGuestDays,
	solveGuestDaily,
	startGuestDaily,
} from "../daily/daily-store";
import {
	type AccountSession,
	type CloudBundle,
	createSyncRunner,
	type SudokuCloud,
	type SyncAccount,
	saveFromBundle,
	syncSudokuSaves,
} from "./sudoku-cloud-sync";
import {
	type CloudLink,
	deleteSudokuSave,
	type GridSave,
	hiddenSudokuSessions,
	listSudokuSaves,
	openSudokuSave,
	readSudokuSave,
	writeSudokuSave,
} from "./sudoku-save-store";

const ME = "user_me";
const SESSION = "session_1" as Id<"gameSessions">;

function gridSave(id: string, updatedAt: number, digit = 0): GridSave {
	const givens = new Array(81).fill(0);
	givens[0] = 5;
	const board = serializeBoard(createBoardState(givens));
	return {
		id,
		variant: "classic",
		difficulty: "easy",
		updatedAt,
		elapsedSeconds: 10,
		status: "active",
		board: { ...board, digits: `0${digit}${"0".repeat(79)}` },
		solution: "1".repeat(81),
		autoCleanup: true,
	};
}

function account(overrides: Partial<SyncAccount> = {}): SyncAccount {
	return {
		userId: ME,
		displayName: "Me",
		titleOf: () => "Classic · Easy",
		isCurrent: () => true,
		...overrides,
	};
}

/** A server that answers at once, recording each call. */
function fakeCloud(overrides: Partial<SudokuCloud> = {}) {
	const calls: { name: string; args: unknown }[] = [];
	const record =
		(name: string, answer: unknown = null) =>
		async (args: unknown) => {
			calls.push({ name, args });
			return answer;
		};
	const cloud: SudokuCloud = {
		create: record("create", {
			sessionId: SESSION,
			updatedAt: 1_000,
		}) as SudokuCloud["create"],
		startDaily: record("startDaily", {
			sessionId: SESSION,
			updatedAt: 1_000,
		}) as SudokuCloud["startDaily"],
		mergeGuestDays: record("mergeGuestDays"),
		saveProgress: record("saveProgress", {
			saved: true,
			updatedAt: 2_000,
		}) as SudokuCloud["saveProgress"],
		setPaused: record("setPaused"),
		complete: record("complete"),
		listSessions: async () => [],
		getBundle: async () => null,
		...overrides,
	};
	const names = () => calls.map((call) => call.name);
	return { cloud, calls, names };
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

describe("sudoku cloud sync", () => {
	beforeEach(() => {
		for (const owner of [null, ME, "user_other"]) {
			for (const item of listSudokuSaves(owner)) deleteSudokuSave(item.id);
		}
	});

	it("uploads a guest save once, then marks it synced", async () => {
		writeSudokuSave(gridSave("a", 1, 3));
		const { cloud, calls, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now: () => 100 });
		expect(names()).toEqual(["create", "saveProgress", "setPaused"]);
		// The player's digits go with the progress save, never with create.
		expect(calls[0].args).not.toHaveProperty("digits");
		expect(calls[0].args).toMatchObject({
			title: "Classic · Easy",
			displayName: "Me",
			source: "generated",
			givens: gridSave("a", 1).board.givens,
		});
		expect(calls[1].args).toMatchObject({
			sessionId: SESSION,
			digits: gridSave("a", 1, 3).board.digits,
			elapsedSeconds: 10,
		});
		expect(calls[2].args).toEqual({ sessionId: SESSION, paused: true });
		expect(readSudokuSave("a")?.cloud).toEqual({
			userId: ME,
			sessionId: SESSION,
			synced: true,
			title: "Classic · Easy",
			baseUpdatedAt: 2_000,
		});
		expect(calls[1].args).toHaveProperty("baseUpdatedAt", 1_000);

		await syncSudokuSaves(account(), cloud);
		expect(names()).toHaveLength(3);
	});

	it("uploads a scanned puzzle as a scan, without solution or difficulty", async () => {
		const {
			solution: _solution,
			difficulty: _difficulty,
			...rest
		} = gridSave("scan", 1);
		writeSudokuSave({ ...rest, source: "scan" });
		const { cloud, calls } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now: () => 100 });
		expect(calls[0].args).toMatchObject({ source: "scan" });
		expect(calls[0].args).toHaveProperty("solution", undefined);
		expect(calls[0].args).toHaveProperty("difficulty", undefined);
	});

	it("leaves a guest's saves alone until someone signs in", () => {
		writeSudokuSave(gridSave("a", 1));
		expect(readSudokuSave("a")?.cloud).toBeUndefined();
		expect(listSudokuSaves(null).map((item) => item.id)).toEqual(["a"]);
	});

	it("never sends another account's saves", async () => {
		writeSudokuSave({
			...gridSave("theirs", 1),
			cloud: { userId: "user_other", synced: false },
		});
		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual([]);
		expect(readSudokuSave("theirs")?.cloud?.userId).toBe("user_other");
	});

	it("keeps a save whose upload fails and retries it on the next run", async () => {
		writeSudokuSave(gridSave("a", 1));
		const errors: unknown[] = [];
		const failing = fakeCloud({
			create: async () => {
				throw new Error("network");
			},
		});
		await syncSudokuSaves(account(), failing.cloud, {
			onError: (error) => errors.push(error),
		});
		expect(errors).toHaveLength(1);
		const kept = readSudokuSave("a");
		expect(kept?.cloud).toMatchObject({ userId: ME, synced: false });
		expect(kept?.cloud?.sessionId).toBeUndefined();

		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["create", "saveProgress", "setPaused"]);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(true);
	});

	it("sends moves made offline, after the create comes back, without a second create", async () => {
		writeSudokuSave(gridSave("a", 1));
		const answer = deferred<{
			sessionId: Id<"gameSessions">;
			updatedAt: number;
		}>();
		const { cloud, calls, names } = fakeCloud({
			create: async () => {
				calls.push({ name: "create", args: null });
				return answer.promise;
			},
		});
		const runner = createSyncRunner(() => syncSudokuSaves(account(), cloud));
		const first = runner.request();
		await Promise.resolve();
		// Offline: the create waits; the player keeps playing.
		writeSudokuSave(gridSave("a", 2, 7));
		void runner.request();
		void runner.request();
		answer.resolve({ sessionId: SESSION, updatedAt: 1_000 });
		await first;
		expect(names().filter((name) => name === "create")).toHaveLength(1);
		const progress = calls.filter((call) => call.name === "saveProgress");
		expect(progress.at(-1)?.args).toMatchObject({
			digits: gridSave("a", 2, 7).board.digits,
		});
		expect(readSudokuSave("a")?.cloud).toMatchObject({
			sessionId: SESSION,
			synced: true,
		});
	});

	it("keeps a save unsynced when a move lands while it is being sent", async () => {
		writeSudokuSave({
			...gridSave("a", 1),
			cloud: { userId: ME, sessionId: SESSION, synced: false },
		});
		const { cloud } = fakeCloud({
			saveProgress: async () => {
				writeSudokuSave(gridSave("a", 5, 9));
				return { saved: true, updatedAt: 2_000 };
			},
		});
		await syncSudokuSaves(account(), cloud);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(false);
	});

	it("finds the session a create made before the app closed, instead of making another", async () => {
		writeSudokuSave({
			...gridSave("a", 1),
			cloud: {
				userId: ME,
				synced: false,
				createStartedAt: 1_000_000,
				title: "Classic · Easy",
			},
		});
		const sessions: AccountSession[] = [
			{
				sessionId: "older" as Id<"gameSessions">,
				title: "Classic · Easy",
				status: "active",
				createdAt: 1,
			},
			{
				sessionId: SESSION,
				title: "Classic · Easy",
				status: "active",
				createdAt: 1_000_500,
			},
		];
		const bundles: Id<"gameSessions">[] = [];
		const { cloud, names } = fakeCloud({
			listSessions: async () => sessions,
			getBundle: async (sessionId) => {
				bundles.push(sessionId);
				return {
					state: { givens: gridSave("a", 1).board.givens },
				} as CloudBundle;
			},
		});
		await syncSudokuSaves(account(), cloud);
		expect(bundles).toEqual([SESSION]);
		expect(names()).toEqual(["saveProgress", "setPaused"]);
		expect(readSudokuSave("a")?.cloud).toMatchObject({
			sessionId: SESSION,
			synced: true,
		});
		expect(readSudokuSave("a")?.cloud?.createStartedAt).toBeUndefined();
	});

	it("creates the session when an unanswered create never reached the server", async () => {
		writeSudokuSave({
			...gridSave("a", 1),
			cloud: {
				userId: ME,
				synced: false,
				createStartedAt: 1_000_000,
				title: "Classic · Easy",
			},
		});
		const { cloud, names } = fakeCloud({
			listSessions: async () => [
				{
					sessionId: "other" as Id<"gameSessions">,
					title: "Classic · Easy",
					status: "active",
					createdAt: 1_000_500,
				},
			],
			getBundle: async () =>
				({ state: { givens: "9".repeat(81) } }) as CloudBundle,
		});
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["create", "saveProgress", "setPaused"]);
	});

	it("makes no second session when the account list comes back empty after a sign-out", async () => {
		writeSudokuSave({
			...gridSave("a", 1),
			cloud: {
				userId: ME,
				synced: false,
				createStartedAt: 1_000_000,
				title: "Classic · Easy",
			},
		});
		let signedIn = true;
		const { cloud, names } = fakeCloud({
			// A dropped session lists nothing.
			listSessions: async () => {
				signedIn = false;
				return [];
			},
		});
		await syncSudokuSaves(account({ isCurrent: () => signedIn }), cloud);
		expect(names()).toEqual([]);
		expect(readSudokuSave("a")?.cloud).toMatchObject({
			synced: false,
			createStartedAt: 1_000_000,
		});
	});

	it("does not pause the server session while the puzzle is open", async () => {
		writeSudokuSave(gridSave("a", 1, 3));
		const leave = openSudokuSave("a");
		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["create", "saveProgress"]);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(true);
		// Leaving writes the save once more, and that send pauses the session.
		leave();
		writeSudokuSave(gridSave("a", 2, 3));
		const next = fakeCloud();
		await syncSudokuSaves(account(), next.cloud);
		expect(next.names()).toEqual(["saveProgress", "setPaused"]);
	});

	it("pauses the server session when the open puzzle's own clock is paused", async () => {
		writeSudokuSave({ ...gridSave("a", 1, 3), status: "paused" });
		const leave = openSudokuSave("a");
		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		leave();
		expect(names()).toEqual(["create", "saveProgress", "setPaused"]);
	});

	it("completes a solved puzzle", async () => {
		writeSudokuSave({ ...gridSave("a", 1), status: "completed" });
		const { cloud, calls, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["create", "saveProgress", "complete"]);
		expect(calls[2].args).toMatchObject({ sessionId: SESSION });
	});

	it("re-creates a session the server no longer has, keeping the puzzle", async () => {
		writeSudokuSave({
			...gridSave("a", 1),
			cloud: { userId: ME, sessionId: "gone", synced: false },
		});
		const gone = fakeCloud({
			saveProgress: async () => {
				throw new ConvexError({ code: "gameNotFound" });
			},
		});
		await syncSudokuSaves(account(), gone.cloud);
		expect(readSudokuSave("a")?.cloud).toMatchObject({
			userId: ME,
			synced: false,
		});
		expect(readSudokuSave("a")?.cloud?.sessionId).toBeUndefined();

		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["create", "saveProgress", "setPaused"]);
	});

	it("hides a session whose save was deleted while it was created", async () => {
		writeSudokuSave(gridSave("a", 1));
		const { cloud } = fakeCloud({
			create: async () => {
				deleteSudokuSave("a");
				return { sessionId: SESSION, updatedAt: 1_000 };
			},
		});
		await syncSudokuSaves(account(), cloud);
		expect(hiddenSudokuSessions().has(SESSION)).toBe(true);
	});

	it("stops when the player signs out mid-run", async () => {
		writeSudokuSave(gridSave("a", 1));
		writeSudokuSave(gridSave("b", 2));
		let signedIn = true;
		const { cloud, names } = fakeCloud({
			create: async () => {
				signedIn = false;
				return { sessionId: SESSION, updatedAt: 1_000 };
			},
		});
		await syncSudokuSaves(account({ isCurrent: () => signedIn }), cloud, {
			now: () => 1_000_000,
		});
		expect(names()).toEqual([]);
		// The answer may belong to whoever signs in next, so it is not linked;
		// the start time stays for the owner's next run to look it up.
		expect(readSudokuSave("a")?.cloud?.sessionId).toBeUndefined();
		expect(readSudokuSave("a")?.cloud?.createStartedAt).toBe(1_000_000);

		deleteSudokuSave("b");
		const back = fakeCloud({
			listSessions: async () => [
				{
					sessionId: SESSION,
					title: "Classic · Easy",
					status: "active",
					createdAt: 1_000_100,
				},
			],
			getBundle: async () =>
				({ state: { givens: gridSave("a", 1).board.givens } }) as CloudBundle,
		});
		await syncSudokuSaves(account(), back.cloud);
		expect(back.names()).not.toContain("create");
		expect(readSudokuSave("a")?.cloud?.sessionId).toBe(SESSION);
	});

	it("runs one sync at a time and queues one more for requests meanwhile", async () => {
		const gate = deferred<void>();
		let runs = 0;
		const runner = createSyncRunner(async () => {
			runs += 1;
			if (runs === 1) await gate.promise;
		});
		const first = runner.request();
		void runner.request();
		void runner.request();
		gate.resolve();
		await first;
		expect(runs).toBe(2);
	});
});

describe("a save the server refuses", () => {
	const linked = (link: Partial<CloudLink> = {}) => ({
		userId: ME,
		sessionId: SESSION,
		synced: false,
		baseUpdatedAt: 1_000,
		...link,
	});
	const refuse = async () => ({ saved: false, updatedAt: 9_000 });

	/** The account's copy, as another device last saved it. */
	function serverBundle(digits: string, overrides: object = {}) {
		return {
			session: { _id: SESSION, title: "Classic · Easy" },
			state: {
				status: "active",
				givens: gridSave("a", 1).board.givens,
				digits,
				cornerNotes: new Array(81).fill(0),
				centerNotes: new Array(81).fill(0),
				colors: new Array(81).fill(0),
				autoCleanup: true,
				elapsedSeconds: 300,
				createdAt: 500,
				updatedAt: 9_000,
				difficulty: "easy",
				...overrides,
			},
		} as unknown as CloudBundle;
	}
	const WEB = gridSave("a", 1, 8).board.digits;
	const digitsOf = (id: string) => {
		const save = readSudokuSave(id);
		return save?.variant === "classic" ? save.board.digits : undefined;
	};

	beforeEach(() => {
		for (const item of listSudokuSaves(ME)) deleteSudokuSave(item.id);
	});

	it("replaces the stale phone copy with the server's newer board", async () => {
		writeSudokuSave({ ...gridSave("a", 1, 3), cloud: linked() });
		const { cloud, names } = fakeCloud({
			saveProgress: refuse,
			getBundle: async () => serverBundle(WEB),
		});
		await syncSudokuSaves(account(), cloud);
		expect(digitsOf("a")).toBe(WEB);
		expect(readSudokuSave("a")).toMatchObject({
			elapsedSeconds: 300,
			// The server never sends it; the phone keeps its own.
			solution: gridSave("a", 1).solution,
			cloud: { synced: true, baseUpdatedAt: 9_000, loadedUpdatedAt: 9_000 },
		});
		// The puzzle another device is playing is not paused either.
		expect(names()).toEqual([]);
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual([]);
	});

	it("drops later writes from a screen still showing the stale board", async () => {
		const stale = { ...gridSave("a", 1, 3), cloud: linked() };
		writeSudokuSave(stale);
		const { cloud } = fakeCloud({
			saveProgress: refuse,
			getBundle: async () => serverBundle(WEB),
		});
		await syncSudokuSaves(account(), cloud);
		writeSudokuSave({ ...stale, elapsedSeconds: 11 });
		expect(digitsOf("a")).toBe(WEB);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(true);
		// A screen that opened the newer board writes as usual.
		const opened = readSudokuSave("a");
		if (opened) writeSudokuSave({ ...opened, elapsedSeconds: 301 });
		expect(readSudokuSave("a")).toMatchObject({
			elapsedSeconds: 301,
			cloud: { synced: false, baseUpdatedAt: 9_000 },
		});
	});

	it("takes a puzzle another device finished", async () => {
		writeSudokuSave({ ...gridSave("a", 1, 3), cloud: linked() });
		const { cloud } = fakeCloud({
			saveProgress: refuse,
			getBundle: async () => serverBundle(WEB, { status: "completed" }),
		});
		await syncSudokuSaves(account(), cloud);
		expect(readSudokuSave("a")?.status).toBe("completed");
	});

	it("still completes a puzzle solved on the phone", async () => {
		writeSudokuSave({
			...gridSave("a", 1, 3),
			status: "completed",
			cloud: linked(),
		});
		const { cloud, names } = fakeCloud({ saveProgress: refuse });
		await syncSudokuSaves(account(), cloud);
		expect(names()).toEqual(["complete"]);
		expect(digitsOf("a")).toBe(gridSave("a", 1, 3).board.digits);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(true);
	});

	it("keeps a board solved while the refusal was on its way, then completes it", async () => {
		const save = { ...gridSave("a", 1, 3), cloud: linked() };
		writeSudokuSave(save);
		const { cloud, names } = fakeCloud({
			saveProgress: async () => {
				writeSudokuSave({ ...gridSave("a", 2, 4), status: "completed" });
				return refuse();
			},
			getBundle: async () => serverBundle(WEB),
		});
		await syncSudokuSaves(account(), cloud);
		expect(digitsOf("a")).toBe(gridSave("a", 2, 4).board.digits);
		expect(readSudokuSave("a")?.status).toBe("completed");
		expect(names()).toEqual([]);

		const next = fakeCloud({ saveProgress: refuse });
		await syncSudokuSaves(account(), next.cloud);
		expect(next.names()).toEqual(["complete"]);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(true);
	});

	it("keeps the phone's copy while the server's cannot be read", async () => {
		writeSudokuSave({ ...gridSave("a", 1, 3), cloud: linked() });
		const { cloud } = fakeCloud({
			saveProgress: refuse,
			getBundle: async () => {
				throw new Error("network");
			},
		});
		await syncSudokuSaves(account(), cloud);
		expect(digitsOf("a")).toBe(gridSave("a", 1, 3).board.digits);
		expect(readSudokuSave("a")?.cloud?.synced).toBe(false);
	});

	it("does not mistake its own unanswered save for another device's", async () => {
		writeSudokuSave({ ...gridSave("a", 1, 3), cloud: linked() });
		// The save reaches the server, but the answer does not come back.
		await syncSudokuSaves(
			account(),
			fakeCloud({
				saveProgress: async () => {
					throw new Error("closed");
				},
			}).cloud,
		);
		expect(readSudokuSave("a")?.cloud?.sending).toBeDefined();
		// The player goes on before the next run.
		writeSudokuSave(gridSave("a", 2, 4));
		const { cloud, calls } = fakeCloud({
			getBundle: async () => serverBundle(gridSave("a", 1, 3).board.digits),
		});
		await syncSudokuSaves(account(), cloud);
		expect(calls[0]).toMatchObject({
			name: "saveProgress",
			args: {
				digits: gridSave("a", 2, 4).board.digits,
				baseUpdatedAt: 9_000,
			},
		});
		expect(digitsOf("a")).toBe(gridSave("a", 2, 4).board.digits);
		expect(readSudokuSave("a")?.cloud?.sending).toBeUndefined();
	});

	it("keeps its base when the unanswered save never arrived", async () => {
		writeSudokuSave({
			...gridSave("a", 1, 3),
			cloud: linked({ sending: "[]" }),
		});
		const { cloud, calls } = fakeCloud({
			getBundle: async () => serverBundle(WEB),
		});
		await syncSudokuSaves(account(), cloud);
		expect(calls[0].args).toHaveProperty("baseUpdatedAt", 1_000);
	});

	it("sends no base for a link from before saves were checked", async () => {
		writeSudokuSave({
			...gridSave("a", 1, 3),
			cloud: { userId: ME, sessionId: SESSION, synced: false },
		});
		const { cloud, calls } = fakeCloud();
		await syncSudokuSaves(account(), cloud);
		expect(calls[0].args).toHaveProperty("baseUpdatedAt", undefined);
		expect(readSudokuSave("a")?.cloud?.baseUpdatedAt).toBe(2_000);
	});
});

describe("saveFromBundle", () => {
	const state = {
		status: "active",
		variant: undefined,
		givens: "5".padEnd(81, "0"),
		digits: "0".repeat(81),
		cornerNotes: new Array(81).fill(0),
		centerNotes: new Array(81).fill(0),
		colors: new Array(81).fill(0),
		autoCleanup: false,
		elapsedSeconds: 30,
		lastResumedAt: 10_000,
		updatedAt: 9_000,
		difficulty: "hard",
	};
	const bundle = {
		session: { _id: SESSION, title: "Hard sudoku · Nov 18" },
		state,
	} as unknown as CloudBundle;

	it("turns an account session into a synced save the screens can open", () => {
		writeSudokuSave(
			saveFromBundle(bundle, { id: SESSION, userId: ME, now: 25_000 }),
		);
		const save = readSudokuSave(SESSION);
		expect(save).toMatchObject({
			variant: "classic",
			difficulty: "hard",
			// The 15 s it ran since its last resume count too.
			elapsedSeconds: 45,
			status: "active",
		});
		expect(save?.variant === "classic" && save.solution).toBeUndefined();
	});

	it("counts a session still running elsewhere, within the bound", () => {
		// Resumed 2 minutes ago: played on the web right now.
		const save = saveFromBundle(bundle, {
			id: SESSION,
			userId: ME,
			now: 10_000 + 120_000,
		});
		expect(save.elapsedSeconds).toBe(30 + 120);
	});

	it("does not fold the idle time of a killed app into the clock", () => {
		// Left running for a day: the app was killed before it could pause.
		const save = saveFromBundle(bundle, {
			id: SESSION,
			userId: ME,
			now: 10_000 + 24 * 3600_000,
		});
		expect(save.elapsedSeconds).toBe(30 + MAX_FOLDED_RUNNING_SECONDS);
	});

	it("ignores a resume time ahead of the phone's clock", () => {
		expect(
			saveFromBundle(bundle, { id: SESSION, userId: ME, now: 0 })
				.elapsedSeconds,
		).toBe(30);
	});

	it("reads a binary session", () => {
		const binary = {
			session: { _id: SESSION, title: "Binary" },
			state: {
				...state,
				variant: "binary",
				size: 6,
				givens: "0".repeat(36),
				digits: "1".repeat(36),
				status: "completed",
				lastResumedAt: undefined,
			},
		} as unknown as CloudBundle;
		expect(
			saveFromBundle(binary, { id: "b", userId: ME, now: 0 }),
		).toMatchObject({
			variant: "binary",
			size: 6,
			entries: "1".repeat(36),
			status: "completed",
			elapsedSeconds: 30,
			cloud: {
				userId: ME,
				sessionId: SESSION,
				synced: true,
				title: "Binary",
				baseUpdatedAt: 9_000,
				loadedUpdatedAt: 9_000,
			},
		});
	});
});

describe("dailies", () => {
	const TODAY = utcDailyDate(Date.UTC(2026, 11, 8, 12));
	const now = () => Date.UTC(2026, 11, 8, 12);
	const solve = {
		date: TODAY,
		solvedAt: 5,
		seconds: 372,
		mistakes: 2,
		hints: 1,
		counted: true,
	};

	function solvedDaily(date = TODAY): GridSave {
		const save = createDailySave(date, { replay: false }, 1);
		return {
			...save,
			status: "completed",
			daily: { date, mistakes: 2, hints: 1, solvedOn: TODAY },
		};
	}

	beforeEach(() => {
		for (const owner of [null, ME]) {
			for (const item of listSudokuSaves(owner)) deleteSudokuSave(item.id);
		}
		clearGuestDays(readGuestDays(), { announce: false });
		dismissMovedNotice();
	});

	it("starts a daily as the account's one session for its date", async () => {
		writeSudokuSave(createDailySave(TODAY, { replay: false }, 1));
		const { cloud, calls, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now });
		expect(names()).toEqual(["startDaily", "saveProgress", "setPaused"]);
		expect(calls[0].args).toEqual({
			expectedSubject: ME,
			date: TODAY,
			title: "Classic · Easy",
			displayName: "Me",
		});
		// Refused when another device already played it.
		expect(calls[1].args).toMatchObject({
			baseUpdatedAt: 1_000,
			mistakes: 0,
			hints: 0,
		});
	});

	it("sends a solved daily whatever another device saved, with the day it was solved", async () => {
		writeSudokuSave(solvedDaily());
		const { cloud, calls, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now });
		expect(names()).toEqual(["startDaily", "saveProgress", "complete"]);
		expect(calls[1].args).toMatchObject({ mistakes: 2, hints: 1 });
		expect(calls[1].args).toHaveProperty("baseUpdatedAt", undefined);
		expect(calls[2].args).toMatchObject({ solvedOn: TODAY });
	});

	it("sends the original counts when the web already completed the archive board", async () => {
		writeSudokuSave(solvedDaily());
		const { cloud, calls } = fakeCloud({
			saveProgress: async () => ({ saved: false, updatedAt: 9000 }),
		});
		await syncSudokuSaves(account(), cloud, {
			now: () => Date.UTC(2026, 11, 9),
		});
		expect(calls.at(-1)).toMatchObject({
			name: "complete",
			args: {
				solvedOn: TODAY,
				onDay: { expectedSubject: ME, mistakes: 2, hints: 1 },
			},
		});
	});

	it("carries an on-day result past the archive without starting an expired daily", async () => {
		writeSudokuSave(solvedDaily());
		const { cloud, calls, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud, {
			now: () => Date.UTC(2027, 0, 15),
		});
		expect(names()).toEqual(["create", "saveProgress", "complete"]);
		expect(calls[2].args).toMatchObject({
			solvedOn: TODAY,
			onDay: { expectedSubject: ME, mistakes: 2, hints: 1 },
		});
	});

	it("keeps a board from before the archive as an ordinary puzzle", async () => {
		writeSudokuSave(createDailySave(addDays(TODAY, -35), { replay: false }, 1));
		const { cloud, names } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now });
		expect(names()[0]).toBe("create");
	});

	it("gives way to the account's board of that day already on this phone", async () => {
		writeSudokuSave({
			...createDailySave(TODAY, { replay: false }, 1),
			id: "account",
			cloud: { userId: ME, sessionId: SESSION, synced: true },
		});
		writeSudokuSave({
			...createDailySave(TODAY, { replay: false }, 2),
			id: "guest",
		});
		const { cloud } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now });
		expect(listSudokuSaves(ME).map((item) => item.id)).toEqual(["account"]);
	});

	it("moves the days played as a guest to the account, and says so once", async () => {
		const yesterday = addDays(TODAY, -1);
		solveGuestDaily({ ...solve, date: yesterday });
		startGuestDaily(TODAY, "unfinished");
		const { cloud, calls } = fakeCloud();
		await syncSudokuSaves(account(), cloud, { now });
		expect(calls).toEqual([
			{
				name: "mergeGuestDays",
				args: {
					expectedSubject: ME,
					days: [{ ...solve, date: yesterday }],
				},
			},
		]);
		expect(readGuestDays()).toEqual({});
		expect(guestDaysMoved()).toBe(true);
		await syncSudokuSaves(account(), cloud, { now });
		expect(calls).toHaveLength(1);
	});

	it("keeps a day solved while the others were being sent", async () => {
		const yesterday = addDays(TODAY, -1);
		solveGuestDaily({ ...solve, date: yesterday });
		const { cloud } = fakeCloud({
			mergeGuestDays: async () => solveGuestDaily(solve),
		});
		await syncSudokuSaves(account(), cloud, { now });
		expect(Object.keys(readGuestDays())).toEqual([TODAY]);
	});

	it("keeps the guest days when the server sees another account", async () => {
		solveGuestDaily(solve);
		writeSudokuSave(gridSave("unsent", 1));
		const errors: unknown[] = [];
		const { cloud, names } = fakeCloud({
			mergeGuestDays: async () => {
				throw new ConvexError({ code: "accountChanged" });
			},
		});
		await syncSudokuSaves(account(), cloud, {
			now,
			onError: (error) => errors.push(error),
		});
		expect(Object.keys(readGuestDays())).toEqual([TODAY]);
		expect(names()).toEqual([]);
		expect(errors).toEqual([]);
	});

	it("doesn't send the days again after a switch that came behind them", async () => {
		solveGuestDaily(solve);
		let signedIn = true;
		const { cloud } = fakeCloud({
			mergeGuestDays: async () => {
				signedIn = false;
			},
		});
		await syncSudokuSaves(account({ isCurrent: () => signedIn }), cloud, {
			now,
		});
		expect(readGuestDays()).toEqual({});
	});

	it("keeps the guest days when sending them fails", async () => {
		solveGuestDaily(solve);
		const errors: unknown[] = [];
		const { cloud } = fakeCloud({
			mergeGuestDays: async () => {
				throw new Error("network");
			},
		});
		await syncSudokuSaves(account(), cloud, {
			now,
			onError: (error) => errors.push(error),
		});
		expect(errors).toHaveLength(1);
		expect(readGuestDays()[TODAY]).toMatchObject({ seconds: 372 });
		expect(guestDaysMoved()).toBe(false);
	});

	it("opens the account's daily with its counts", () => {
		const { board } = createDailySave(TODAY, { replay: false }, 1);
		const bundle = {
			daily: TODAY,
			session: { _id: SESSION, title: "Daily puzzle" },
			state: {
				status: "active",
				variant: "classic",
				givens: board.givens,
				digits: board.digits,
				elapsedSeconds: 60,
				mistakes: 3,
				updatedAt: 9,
				autoCleanup: true,
			},
		} as unknown as CloudBundle;
		expect(
			saveFromBundle(bundle, { id: "a", userId: ME, now: 0 }).daily,
		).toEqual({ date: TODAY, mistakes: 3, hints: 0 });
	});
});
