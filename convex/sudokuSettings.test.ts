import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { expectCode, HOST_USER, setup, type T } from "./test.helpers";

const OTHER_USER = "user_other";

const CUSTOM: SudokuInputSettings = {
	tapCycle: { corner: false, center: true, color: false },
	cornerLayout: "topRight",
	hintsUpTo: "intermediate",
	showHintLevel: false,
};

const player = (t: T, subject = HOST_USER) => t.withIdentity({ subject });

function read(t: T, subject = HOST_USER) {
	return player(t, subject).query(api.sudokuSettings.inputSettings, {});
}

/** The clock the first revision is taken from. */
const NOW = 1_800_000_000_000;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
});
afterEach(() => {
	vi.useRealTimers();
});

function claim(t: T, settings: SudokuInputSettings, token?: string) {
	return player(t).mutation(api.sudokuSettings.claimInputSettings, {
		settings,
		...(token === undefined ? {} : { token }),
		expectedSubject: HOST_USER,
	});
}

function save(
	t: T,
	settings: SudokuInputSettings,
	base: number,
	token: string,
) {
	return player(t).mutation(api.sudokuSettings.setInputSettings, {
		settings,
		base,
		token,
		expectedSubject: HOST_USER,
	});
}

function rows(t: T) {
	return t.run((ctx) => ctx.db.query("sudokuInputSettings").collect());
}

describe("inputSettings", () => {
	it("is null for a guest and for an account that saved none", async () => {
		const t = setup();
		expect(await t.query(api.sudokuSettings.inputSettings, {})).toBeNull();
		expect(await read(t)).toBeNull();
	});

	it("shows each account only its own settings", async () => {
		const t = setup();
		await save(t, CUSTOM, 0, "first");
		expect(await read(t)).toEqual({ settings: CUSTOM, revision: NOW });
		expect(await read(t, OTHER_USER)).toBeNull();
		expect(await t.query(api.sudokuSettings.inputSettings, {})).toBeNull();
	});
});

describe("claimInputSettings", () => {
	it("keeps a first sign-in's device settings on the account", async () => {
		const t = setup();
		expect(await claim(t, CUSTOM)).toEqual({ settings: CUSTOM, revision: NOW });
		expect(await read(t)).toEqual({ settings: CUSTOM, revision: NOW });
	});

	it("returns the account's settings and keeps them when it has some", async () => {
		const t = setup();
		await claim(t, CUSTOM);
		expect(await claim(t, DEFAULT_SUDOKU_INPUT_SETTINGS)).toEqual({
			settings: CUSTOM,
			revision: NOW,
		});
		expect(await rows(t)).toHaveLength(1);
	});

	it("keeps the claim's token, so a lost answer is recognised", async () => {
		const t = setup();
		expect(await claim(t, CUSTOM, "claim-1")).toEqual({
			settings: CUSTOM,
			revision: NOW,
			token: "claim-1",
		});
		expect(await claim(t, DEFAULT_SUDOKU_INPUT_SETTINGS, "claim-2")).toEqual({
			settings: CUSTOM,
			revision: NOW,
			token: "claim-1",
		});
	});

	it("refuses a guest and a call meant for another account", async () => {
		const t = setup();
		await expectCode(
			t.mutation(api.sudokuSettings.claimInputSettings, {
				settings: CUSTOM,
				expectedSubject: HOST_USER,
			}),
			"signInRequired",
		);
		await expectCode(
			player(t, OTHER_USER).mutation(api.sudokuSettings.claimInputSettings, {
				settings: CUSTOM,
				expectedSubject: HOST_USER,
			}),
			"accountChanged",
		);
		expect(await rows(t)).toEqual([]);
	});
});

describe("setInputSettings", () => {
	it("saves a change made on the account's revision and raises it", async () => {
		const t = setup();
		await claim(t, CUSTOM);
		expect(await save(t, DEFAULT_SUDOKU_INPUT_SETTINGS, NOW, "a")).toEqual({
			applied: true,
			settings: DEFAULT_SUDOKU_INPUT_SETTINGS,
			revision: NOW + 1,
			token: "a",
		});
		expect(await read(t)).toEqual({
			settings: DEFAULT_SUDOKU_INPUT_SETTINGS,
			revision: NOW + 1,
		});
		expect(await rows(t)).toHaveLength(1);
	});

	it("keeps a later change, naming who saved it, when an older one arrives", async () => {
		const t = setup();
		await claim(t, DEFAULT_SUDOKU_INPUT_SETTINGS);
		// Another device saves first.
		await save(t, CUSTOM, NOW, "elsewhere");
		// This device's change, or a replay of one already saved, was made on NOW.
		expect(await save(t, DEFAULT_SUDOKU_INPUT_SETTINGS, NOW, "mine")).toEqual({
			applied: false,
			settings: CUSTOM,
			revision: NOW + 1,
			token: "elsewhere",
		});
		expect(await read(t)).toEqual({ settings: CUSTOM, revision: NOW + 1 });
	});

	it("never reuses an old revision after the settings were deleted", async () => {
		const t = setup();
		await claim(t, DEFAULT_SUDOKU_INPUT_SETTINGS);
		await t.run(async (ctx) => {
			for (const row of await ctx.db.query("sudokuInputSettings").collect()) {
				await ctx.db.delete(row._id);
			}
		});
		vi.setSystemTime(NOW + 60_000);
		await claim(t, CUSTOM);
		// An offline change made on the deleted row's revision gives way.
		const late = await save(t, DEFAULT_SUDOKU_INPUT_SETTINGS, NOW, "old");
		expect(late).toMatchObject({ applied: false, settings: CUSTOM });
		expect(await read(t)).toEqual({ settings: CUSTOM, revision: NOW + 60_000 });
	});

	it("refuses a guest and a call meant for another account", async () => {
		const t = setup();
		await expectCode(
			t.mutation(api.sudokuSettings.setInputSettings, {
				settings: CUSTOM,
				base: 0,
				token: "t0",
				expectedSubject: HOST_USER,
			}),
			"signInRequired",
		);
		await expectCode(
			player(t, OTHER_USER).mutation(api.sudokuSettings.setInputSettings, {
				settings: CUSTOM,
				base: 0,
				token: "t0",
				expectedSubject: HOST_USER,
			}),
			"accountChanged",
		);
		expect(await rows(t)).toEqual([]);
	});

	it("refuses settings outside the known values", async () => {
		const t = setup();
		await expect(
			player(t).mutation(api.sudokuSettings.setInputSettings, {
				settings: {
					...CUSTOM,
					cornerLayout: "sideways",
				} as unknown as SudokuInputSettings,
				base: 0,
				token: "t0",
				expectedSubject: HOST_USER,
			}),
		).rejects.toThrow(/Validator|validator/);
		await expect(
			player(t).mutation(api.sudokuSettings.setInputSettings, {
				settings: {
					...CUSTOM,
					tapCycle: { corner: true },
				} as unknown as SudokuInputSettings,
				base: 0,
				token: "t0",
				expectedSubject: HOST_USER,
			}),
		).rejects.toThrow(/Validator|validator/);
		expect(await rows(t)).toEqual([]);
	});
});
