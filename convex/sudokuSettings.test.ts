import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import { describe, expect, it } from "vitest";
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
		await player(t).mutation(api.sudokuSettings.setInputSettings, {
			settings: CUSTOM,
			expectedSubject: HOST_USER,
		});
		expect(await read(t)).toEqual(CUSTOM);
		expect(await read(t, OTHER_USER)).toBeNull();
		expect(await t.query(api.sudokuSettings.inputSettings, {})).toBeNull();
	});
});

describe("claimInputSettings", () => {
	it("keeps a first sign-in's device settings on the account", async () => {
		const t = setup();
		const result = await player(t).mutation(
			api.sudokuSettings.claimInputSettings,
			{ settings: CUSTOM, expectedSubject: HOST_USER },
		);
		expect(result).toEqual(CUSTOM);
		expect(await read(t)).toEqual(CUSTOM);
	});

	it("returns the account's settings and keeps them when it has some", async () => {
		const t = setup();
		await player(t).mutation(api.sudokuSettings.claimInputSettings, {
			settings: CUSTOM,
			expectedSubject: HOST_USER,
		});
		const second = await player(t).mutation(
			api.sudokuSettings.claimInputSettings,
			{ settings: DEFAULT_SUDOKU_INPUT_SETTINGS, expectedSubject: HOST_USER },
		);
		expect(second).toEqual(CUSTOM);
		expect(await read(t)).toEqual(CUSTOM);
		expect(await rows(t)).toHaveLength(1);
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
	it("replaces the account's settings, one row per account", async () => {
		const t = setup();
		await player(t).mutation(api.sudokuSettings.setInputSettings, {
			settings: CUSTOM,
			expectedSubject: HOST_USER,
		});
		await player(t).mutation(api.sudokuSettings.setInputSettings, {
			settings: DEFAULT_SUDOKU_INPUT_SETTINGS,
			expectedSubject: HOST_USER,
		});
		expect(await read(t)).toEqual(DEFAULT_SUDOKU_INPUT_SETTINGS);
		expect(await rows(t)).toHaveLength(1);
	});

	it("refuses a guest and a call meant for another account", async () => {
		const t = setup();
		await expectCode(
			t.mutation(api.sudokuSettings.setInputSettings, {
				settings: CUSTOM,
				expectedSubject: HOST_USER,
			}),
			"signInRequired",
		);
		await expectCode(
			player(t, OTHER_USER).mutation(api.sudokuSettings.setInputSettings, {
				settings: CUSTOM,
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
				expectedSubject: HOST_USER,
			}),
		).rejects.toThrow(/Validator|validator/);
		await expect(
			player(t).mutation(api.sudokuSettings.setInputSettings, {
				settings: {
					...CUSTOM,
					tapCycle: { corner: true },
				} as unknown as SudokuInputSettings,
				expectedSubject: HOST_USER,
			}),
		).rejects.toThrow(/Validator|validator/);
		expect(await rows(t)).toEqual([]);
	});
});
