// @vitest-environment jsdom
import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
	userId: null as string | null,
	account: null as SudokuInputSettings | null,
	calls: [] as { name: string; args: Record<string, unknown> }[],
}));

vi.mock("@clerk/react", () => ({
	useAuth: () => ({ userId: backend.userId, isSignedIn: !!backend.userId }),
}));
vi.mock("convex/react", () => {
	type Ref = Parameters<typeof getFunctionName>[0];
	return {
		useConvexAuth: () => ({
			isAuthenticated: !!backend.userId,
			isLoading: false,
		}),
		useQuery: (_ref: Ref, args: unknown) =>
			args === "skip" ? undefined : backend.account,
		useMutation: (ref: Ref) => async (args: Record<string, unknown>) => {
			const name = getFunctionName(ref);
			backend.calls.push({ name, args });
			const settings = args.settings as SudokuInputSettings;
			if (name === "sudokuSettings:claimInputSettings") {
				backend.account ??= settings;
				return backend.account;
			}
			backend.account = settings;
			return null;
		},
	};
});

import {
	loadSudokuInputSettings,
	saveSudokuInputSettings,
	useSudokuInputSettings,
} from "#/lib/games/sudoku-input-settings";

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

describe("useSudokuInputSettings", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", memoryStorage());
		backend.userId = null;
		backend.account = null;
		backend.calls = [];
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	it("keeps a guest's change in this browser only", () => {
		const { result } = renderHook(() => useSudokuInputSettings());
		act(() => result.current[1](TOP_RIGHT));
		expect(result.current[0]).toEqual(TOP_RIGHT);
		expect(loadSudokuInputSettings()).toEqual(TOP_RIGHT);
		expect(backend.calls).toEqual([]);
	});

	it("shows the settings saved on the phone when signed in", async () => {
		backend.userId = "user_eric";
		backend.account = CYCLE_OFF;
		const { result } = renderHook(() => useSudokuInputSettings());
		await waitFor(() => expect(result.current[0]).toEqual(CYCLE_OFF));
		expect(loadSudokuInputSettings()).toEqual(CYCLE_OFF);
	});

	it("keeps a guest's settings at a first sign-in", async () => {
		saveSudokuInputSettings(TOP_RIGHT);
		backend.userId = "user_eric";
		const { result } = renderHook(() => useSudokuInputSettings());
		await waitFor(() => expect(backend.account).toEqual(TOP_RIGHT));
		expect(result.current[0]).toEqual(TOP_RIGHT);
		expect(backend.calls[0]).toEqual({
			name: "sudokuSettings:claimInputSettings",
			args: { settings: TOP_RIGHT, expectedSubject: "user_eric" },
		});
	});

	it("sends a signed-in change to the account", async () => {
		backend.userId = "user_eric";
		const { result } = renderHook(() => useSudokuInputSettings());
		await waitFor(() => expect(backend.calls).toHaveLength(1));
		act(() => result.current[1](CYCLE_OFF));
		await waitFor(() => expect(backend.account).toEqual(CYCLE_OFF));
		expect(backend.calls.at(-1)).toEqual({
			name: "sudokuSettings:setInputSettings",
			args: { settings: CYCLE_OFF, expectedSubject: "user_eric" },
		});
	});
});
