import {
	DEFAULT_SUDOKU_INPUT_SETTINGS,
	type SudokuInputSettings,
} from "@arcadeclub/core/sudoku-input";
import type { SudokuInputAccount } from "@arcadeclub/core/sudoku-input-sync";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { remove, STORAGE_KEYS } from "../../../storage/local-store";
import {
	sudokuInputSettings,
	useSudokuInputSettings,
	useSudokuInputSettingsSync,
} from "./use-sudoku-input-settings";

const CYCLE_OFF: SudokuInputSettings = {
	...DEFAULT_SUDOKU_INPUT_SETTINGS,
	tapCycle: { corner: false, center: false, color: false },
};

const mockBackend = {
	userId: null as string | null,
	account: null as SudokuInputAccount | null,
	offline: false,
	calls: [] as string[],
};

jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: mockBackend.userId }),
}));
jest.mock("../../sessions/use-backend-auth-ready", () => ({
	useBackendAuthReady: () => ({ ready: !!mockBackend.userId }),
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: (_ref: unknown, args: unknown) =>
		args === "skip" ? undefined : mockBackend.account,
}));
jest.mock("../../../observability/report", () => ({ reportError: jest.fn() }));
jest.mock("convex/react", () => {
	const client = {
		mutation: async (
			ref: unknown,
			args: { settings: SudokuInputSettings; base?: number },
		) => {
			const { getFunctionName } = jest.requireActual("convex/server");
			const name: string = getFunctionName(ref);
			mockBackend.calls.push(name);
			if (mockBackend.offline) throw new Error("offline");
			if (name === "sudokuSettings:claimInputSettings") {
				mockBackend.account ??= { settings: args.settings, revision: 1 };
				return mockBackend.account;
			}
			const row = mockBackend.account;
			if (row && row.revision !== args.base) return { applied: false, ...row };
			mockBackend.account = {
				settings: args.settings,
				revision: (row?.revision ?? 0) + 1,
			};
			return { applied: true, ...mockBackend.account };
		},
	};
	return { useConvex: () => client };
});

describe("sudoku input settings sync on the phone", () => {
	beforeEach(() => {
		remove(STORAGE_KEYS.sudokuInputSync);
		sudokuInputSettings.change(DEFAULT_SUDOKU_INPUT_SETTINGS, null);
		mockBackend.userId = null;
		mockBackend.account = null;
		mockBackend.offline = false;
		mockBackend.calls = [];
	});

	it("leaves a guest's settings on the phone", async () => {
		const { result } = await renderHook(() => {
			useSudokuInputSettingsSync();
			return useSudokuInputSettings();
		});
		await act(async () => result.current[1](CYCLE_OFF));
		expect(result.current[0]).toEqual(CYCLE_OFF);
		expect(mockBackend.calls).toEqual([]);
	});

	it("takes the settings saved on another device at sign-in", async () => {
		mockBackend.userId = "user_eric";
		mockBackend.account = { settings: CYCLE_OFF, revision: 4 };
		const { result } = await renderHook(() => {
			useSudokuInputSettingsSync();
			return useSudokuInputSettings();
		});
		await waitFor(() => expect(result.current[0]).toEqual(CYCLE_OFF));
	});

	it("claims again once the account's Arcade Club data was deleted", async () => {
		// The store lives for the app run: another account claims afresh.
		mockBackend.userId = "user_deleted";
		const { rerender } = await renderHook(() => useSudokuInputSettingsSync());
		await waitFor(() => expect(mockBackend.account).not.toBeNull());
		// The live query shows the claimed row, then none once it is deleted
		// from the account portal.
		await rerender({});
		mockBackend.account = null;
		await rerender({});
		await waitFor(() =>
			expect(mockBackend.account).toEqual({
				settings: DEFAULT_SUDOKU_INPUT_SETTINGS,
				revision: 1,
			}),
		);
		expect(mockBackend.calls).toEqual([
			"sudokuSettings:claimInputSettings",
			"sudokuSettings:claimInputSettings",
		]);
	});

	it("sends an offline change once the phone is back online", async () => {
		// The store lives for the app run: another account claims afresh.
		mockBackend.userId = "user_phone";
		const { result, rerender, unmount } = await renderHook(() => {
			useSudokuInputSettingsSync();
			return useSudokuInputSettings();
		});
		await waitFor(() =>
			expect(mockBackend.account).toEqual({
				settings: DEFAULT_SUDOKU_INPUT_SETTINGS,
				revision: 1,
			}),
		);
		mockBackend.offline = true;
		await act(async () => result.current[1](CYCLE_OFF));
		expect(mockBackend.account?.settings).toEqual(
			DEFAULT_SUDOKU_INPUT_SETTINGS,
		);
		// The account's older settings arrive; the waiting change stays.
		await rerender({});
		expect(result.current[0]).toEqual(CYCLE_OFF);

		mockBackend.offline = false;
		// Opened again with signal: the waiting change goes out.
		await unmount();
		await renderHook(() => useSudokuInputSettingsSync());
		await waitFor(() =>
			expect(mockBackend.account).toEqual({ settings: CYCLE_OFF, revision: 2 }),
		);
	});
});
