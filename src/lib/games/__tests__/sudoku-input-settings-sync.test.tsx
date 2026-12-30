// @vitest-environment jsdom
import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import type { SudokuInputAccount } from "@arcadeclub/core/sudoku-input-sync";
import {
	act,
	cleanup,
	render,
	renderHook,
	waitFor,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
	userId: null as string | null,
	account: null as SudokuInputAccount | null,
	calls: [] as { name: string; args: Record<string, unknown> }[],
}));

vi.mock("@clerk/react", () => ({
	useAuth: () => ({ userId: backend.userId, isSignedIn: !!backend.userId }),
}));
vi.mock("convex/react", () => {
	type Ref = Parameters<typeof getFunctionName>[0];
	const client = {
		mutation: async (ref: Ref, args: Record<string, unknown>) => {
			const name = getFunctionName(ref);
			backend.calls.push({ name, args });
			const settings = args.settings as SudokuInputSettings;
			if (name === "sudokuSettings:claimInputSettings") {
				backend.account ??= { settings, revision: 1 };
				return backend.account;
			}
			if (backend.account && backend.account.revision !== args.base) {
				return { applied: false, ...backend.account };
			}
			backend.account = {
				settings,
				revision: (backend.account?.revision ?? 0) + 1,
			};
			return { applied: true, ...backend.account, token: args.token };
		},
	};
	return {
		useConvex: () => client,
		useConvexAuth: () => ({
			isAuthenticated: !!backend.userId,
			isLoading: false,
		}),
		useQuery: (_ref: Ref, args: unknown) =>
			args === "skip" ? undefined : backend.account,
	};
});

type Module = typeof import("#/lib/games/sudoku-input-settings");

const CYCLE_OFF: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	tapCycle: { corner: false, center: false, color: false },
};
const TOP_RIGHT: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	cornerLayout: "topRight",
};

/** A fresh localStorage per test; newer Node ships an empty global one that hides jsdom's. */
function memoryStorage(): Storage {
	const items = new Map<string, string>();
	return {
		get length() {
			return items.size;
		},
		clear: () => items.clear(),
		getItem: (key) => items.get(key) ?? null,
		key: (index) => [...items.keys()][index] ?? null,
		removeItem: (key) => {
			items.delete(key);
		},
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
}

describe("Sudoku input settings on the web", () => {
	let mod: Module;

	beforeEach(async () => {
		vi.stubGlobal("localStorage", memoryStorage());
		backend.userId = null;
		backend.account = null;
		backend.calls = [];
		// A fresh page: the settings store is one per page.
		vi.resetModules();
		mod = await import("#/lib/games/sudoku-input-settings");
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	function page() {
		const { SudokuInputSettingsSync, useSudokuInputSettings } = mod;
		render(<SudokuInputSettingsSync />);
		return renderHook(() => useSudokuInputSettings());
	}

	it("keeps a guest's change in this browser only", () => {
		const { result } = page();
		act(() => result.current[1](TOP_RIGHT));
		expect(result.current[0]).toEqual(TOP_RIGHT);
		expect(mod.loadSudokuInputSettings()).toEqual(TOP_RIGHT);
		expect(backend.calls).toEqual([]);
	});

	it("shows the settings saved on the phone when signed in", async () => {
		backend.userId = "user_eric";
		backend.account = { settings: CYCLE_OFF, revision: 3 };
		const { result } = page();
		await waitFor(() => expect(result.current[0]).toEqual(CYCLE_OFF));
		expect(mod.loadSudokuInputSettings()).toEqual(CYCLE_OFF);
	});

	it("keeps a guest's settings at a first sign-in, without opening Sudoku", async () => {
		mod.saveSudokuInputSettings(TOP_RIGHT);
		backend.userId = "user_eric";
		render(<mod.SudokuInputSettingsSync />);
		await waitFor(() =>
			expect(backend.account).toEqual({ settings: TOP_RIGHT, revision: 1 }),
		);
		expect(backend.calls).toEqual([
			{
				name: "sudokuSettings:claimInputSettings",
				args: {
					settings: TOP_RIGHT,
					token: expect.any(String),
					expectedSubject: "user_eric",
				},
			},
		]);
	});

	it("claims again once the account's Arcade Club data was deleted", async () => {
		mod.saveSudokuInputSettings(TOP_RIGHT);
		backend.userId = "user_eric";
		const { rerender } = render(<mod.SudokuInputSettingsSync />);
		await waitFor(() =>
			expect(backend.account).toEqual({ settings: TOP_RIGHT, revision: 1 }),
		);
		// The live query shows the claimed row, then none once it is deleted
		// from the account portal.
		rerender(<mod.SudokuInputSettingsSync />);
		backend.account = null;
		rerender(<mod.SudokuInputSettingsSync />);
		await waitFor(() =>
			expect(backend.account).toEqual({ settings: TOP_RIGHT, revision: 1 }),
		);
		expect(backend.calls.map((call) => call.name)).toEqual([
			"sudokuSettings:claimInputSettings",
			"sudokuSettings:claimInputSettings",
		]);
	});

	it("sends a signed-in change to the account on its revision", async () => {
		backend.userId = "user_eric";
		const { result } = page();
		await waitFor(() => expect(backend.calls).toHaveLength(1));
		act(() => result.current[1](CYCLE_OFF));
		await waitFor(() =>
			expect(backend.account).toEqual({ settings: CYCLE_OFF, revision: 2 }),
		);
		expect(backend.calls.at(-1)).toEqual({
			name: "sudokuSettings:setInputSettings",
			args: {
				settings: CYCLE_OFF,
				base: 1,
				token: expect.any(String),
				expectedSubject: "user_eric",
			},
		});
	});

	it("leaves a guest's change alone when a claim answers after sign-out", async () => {
		backend.userId = "user_eric";
		backend.account = { settings: CYCLE_OFF, revision: 3 };
		const { result, rerender } = renderHook(() => {
			mod.SudokuInputSettingsSync();
			return mod.useSudokuInputSettings();
		});
		backend.userId = null;
		rerender();
		act(() => result.current[1](TOP_RIGHT));
		await waitFor(() => expect(backend.calls).toHaveLength(1));
		await Promise.resolve();
		expect(result.current[0]).toEqual(TOP_RIGHT);
	});

	it("shares one store between boards, so a change shows on each", async () => {
		const first = renderHook(() => mod.useSudokuInputSettings());
		const second = renderHook(() => mod.useSudokuInputSettings());
		act(() => first.result.current[1](TOP_RIGHT));
		expect(second.result.current[0]).toEqual(TOP_RIGHT);
	});
});
