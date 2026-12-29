import { addDays, dailyPuzzle } from "@arcadeclub/core/sudoku-daily";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { AppState, Dimensions, Share, StyleSheet } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { metrics } from "../../../theme";
import { SudokuPlayScreen } from "../play/sudoku-play-screen";
import {
	deleteSudokuSave,
	type GridSave,
	listSudokuSaves,
	readSudokuSave,
	sudokuSaveHref,
	writeSudokuSave,
} from "../saves/sudoku-save-store";
import { createDailySave } from "./create-daily-save";
import { DailyArchiveScreen } from "./daily-archive-screen";
import { DailyCard } from "./daily-card";
import { DailyCompletionScreen } from "./daily-completion-screen";
import {
	clearGuestDays,
	dismissMovedNotice,
	forgetAccountHistory,
	guestDaysMoved,
	readGuestDays,
	solveGuestDaily,
	startGuestDaily,
	writeAccountHistory,
} from "./daily-store";

type FocusEffect = () => undefined | (() => void);
const mockFocusEffects = new Set<FocusEffect>();
const mockRouter = {
	push: jest.fn(),
	replace: jest.fn(),
	dismissTo: jest.fn(),
	setParams: jest.fn(),
};
let mockParams: { open?: string } = {};
const mockAuth: { isSignedIn: boolean; userId: string | null } = {
	isSignedIn: false,
	userId: null,
};
jest.mock("expo-router", () => {
	const { useEffect } = jest.requireActual("react");
	const { Text } = jest.requireActual("react-native");
	return {
		Stack: { Screen: () => null },
		Redirect: ({ href }: { href: string }) => <Text>{`Sent to ${href}`}</Text>,
		useRouter: () => mockRouter,
		useLocalSearchParams: () => mockParams,
		useFocusEffect: (effect: FocusEffect) =>
			useEffect(() => {
				mockFocusEffects.add(effect);
				const cleanup = effect();
				return () => {
					mockFocusEffects.delete(effect);
					cleanup?.();
				};
			}, [effect]),
	};
});
jest.mock("@clerk/expo", () => ({
	useAuth: () => mockAuth,
	useUser: () => ({ user: null }),
}));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
	useConvex: () => ({}),
}));

const ME = "user_me";
const TODAY = "2026-12-08";
const YESTERDAY = "2026-12-07";

const solved = (date: string, over: object = {}) => ({
	date,
	solvedAt: 1,
	seconds: 372,
	mistakes: 2,
	hints: 0,
	counted: true,
	...over,
});

function signIn(history: unknown) {
	mockAuth.isSignedIn = true;
	mockAuth.userId = ME;
	// The completion's friends card reads friends' times and the avatar.
	jest.mocked(useQuery).mockImplementation(((fn: never) => {
		const name = getFunctionName(fn);
		if (name === "friends:friendsToday") return { seconds: 0, friends: [] };
		if (name === "profile:get") return { avatar: null, hue: null };
		return history;
	}) as never);
}

const streakOf5 = {
	days: [{ ...solved(TODAY), streak: 5 }],
	current: 5,
	best: 9,
	bestBefore: 9,
};
const onlySave = (owner: string | null) => {
	const [item] = listSudokuSaves(owner);
	return item ? (readSudokuSave(item.id) as GridSave) : null;
};
const press = (name: string | RegExp) =>
	fireEvent.press(screen.getByRole("button", { name }));

beforeEach(() => {
	jest.useFakeTimers({
		now: new Date(2026, 11, 8, 12),
		doNotFake: ["nextTick", "setImmediate", "queueMicrotask"],
	});
	for (const owner of [null, ME]) {
		for (const item of listSudokuSaves(owner)) deleteSudokuSave(item.id);
	}
	clearGuestDays(readGuestDays(), { announce: false });
	dismissMovedNotice();
	forgetAccountHistory();
	mockAuth.isSignedIn = false;
	mockAuth.userId = null;
	mockParams = {};
	jest.mocked(useQuery).mockReset();
	jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

describe("the daily card", () => {
	it("refreshes after midnight when the app returns from the background", async () => {
		const listeners = jest.mocked(AppState.addEventListener);
		await renderScreen(<DailyCard />);
		expect(screen.getByText("Tue 8 Dec · Medium")).toBeTruthy();
		const change = (state: "background" | "active") =>
			act(() => {
				for (const [event, listener] of listeners.mock.calls) {
					if (event === "change") listener(state);
				}
			});
		await change("background");
		jest.setSystemTime(new Date(2026, 11, 9, 0, 1));
		await change("active");
		expect(screen.getByText("Wed 9 Dec · Medium")).toBeTruthy();
	});

	it("plays the new daily when the screen regains focus after midnight", async () => {
		await renderScreen(<DailyCard />);
		expect(screen.getByText("Tue 8 Dec · Medium")).toBeTruthy();
		jest.setSystemTime(new Date(2026, 11, 9, 0, 1));
		await act(() => {
			for (const effect of mockFocusEffects) effect();
		});
		expect(screen.getByText("Wed 9 Dec · Medium")).toBeTruthy();
		await press("Play");
		expect(onlySave(null)).toMatchObject({
			daily: { date: "2026-12-09" },
			board: { givens: dailyPuzzle("2026-12-09")?.givens },
		});
	});

	it("starts today's puzzle as a guest's, kept on the phone", async () => {
		await renderScreen(<DailyCard />);
		expect(screen.getByText("Tue 8 Dec · Medium")).toBeTruthy();
		expect(screen.getByText("No streak yet")).toBeTruthy();
		expect(screen.queryByText(/^Best/)).toBeNull();
		await press("Play");
		const save = onlySave(null);
		expect(save).toMatchObject({
			difficulty: "medium",
			daily: { date: TODAY, mistakes: 0, hints: 0 },
		});
		expect(save?.board.givens).toBe(dailyPuzzle(TODAY)?.givens);
		expect(readGuestDays()).toEqual({
			[TODAY]: { counted: false, saveId: save?.id },
		});
		expect(mockRouter.push).toHaveBeenCalledWith(
			sudokuSaveHref(save?.id ?? "?"),
		);
	});

	it("starts an account's daily as a save to send", async () => {
		signIn(null);
		await renderScreen(<DailyCard />);
		await press("Play");
		expect(onlySave(ME)?.cloud).toEqual({ userId: ME, synced: false });
		expect(readGuestDays()).toEqual({});
	});

	it("continues a guest's board at its time", async () => {
		solveGuestDaily(solved(YESTERDAY));
		const save = createDailySave(TODAY, { replay: false });
		writeSudokuSave({ ...save, elapsedSeconds: 134 });
		startGuestDaily(TODAY, save.id);
		await renderScreen(<DailyCard />);
		expect(
			screen.getByText("You’re 2:14 in. Finish today to make it 2."),
		).toBeTruthy();
		await press("Continue · 2:14");
		expect(listSudokuSaves(null)).toHaveLength(1);
		expect(mockRouter.push).toHaveBeenCalledWith(sudokuSaveHref(save.id));
	});

	it("continues the board another device is playing", async () => {
		signIn({
			days: [
				{
					date: TODAY,
					counted: false,
					playing: { sessionId: "elsewhere", seconds: 65 },
				},
			],
			current: 0,
			best: 0,
			bestBefore: 0,
		});
		await renderScreen(<DailyCard />);
		await press("Continue · 1:05");
		expect(mockRouter.push).toHaveBeenCalledWith(sudokuSaveHref("elsewhere"));
	});

	it("shows an account's streak and best, and opens today's result", async () => {
		signIn(streakOf5);
		await renderScreen(<DailyCard />);
		expect(screen.getByText("5-day streak")).toBeTruthy();
		expect(screen.getByText("Best 9")).toBeTruthy();
		await press("See result");
		expect(mockRouter.push).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);
	});

	it("opens today's board from a reminder tapped the next day, once", async () => {
		// Sent yesterday; tapped now. Today's puzzle opens, not yesterday's.
		mockParams = { open: "today" };
		await renderScreen(<DailyCard />);
		const save = onlySave(null);
		expect(save?.daily?.date).toBe(TODAY);
		expect(mockRouter.setParams).toHaveBeenCalledWith({ open: undefined });
		expect(mockRouter.push).toHaveBeenCalledTimes(1);
		expect(mockRouter.push).toHaveBeenCalledWith(
			sudokuSaveHref(save?.id ?? "?"),
		);
	});

	it("opens today's result from a reminder once today is solved", async () => {
		signIn(streakOf5);
		mockParams = { open: "today" };
		await renderScreen(<DailyCard />);
		expect(mockRouter.push).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);
		expect(listSudokuSaves(ME)).toHaveLength(0);
	});

	it("waits for the live history before following a reminder, not yesterday's copy", async () => {
		// The phone last saw yesterday; today was solved on the web since.
		writeAccountHistory(ME, {
			days: [{ ...solved(YESTERDAY), streak: 4 }],
			current: 4,
			best: 4,
			bestBefore: 3,
		});
		signIn(undefined);
		mockParams = { open: "today" };
		const view = await renderScreen(<DailyCard />);
		expect(mockRouter.push).not.toHaveBeenCalled();
		signIn(streakOf5);
		await act(async () => view.rerender(<DailyCard />));
		expect(mockRouter.push).toHaveBeenCalledTimes(1);
		expect(mockRouter.push).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);
		expect(listSudokuSaves(ME)).toHaveLength(0);
	});

	it("follows a reminder on the saved copy once the server stops being waited for", async () => {
		writeAccountHistory(ME, {
			days: [{ ...solved(TODAY), streak: 5 }],
			current: 5,
			best: 5,
			bestBefore: 4,
		});
		signIn(undefined);
		mockParams = { open: "today" };
		await renderScreen(<DailyCard />);
		expect(mockRouter.push).not.toHaveBeenCalled();
		await act(async () => jest.advanceTimersByTime(5000));
		expect(mockRouter.push).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);
	});

	it("shows the last known streak without a connection, with a solve made since", async () => {
		writeAccountHistory(ME, {
			days: [{ ...solved(YESTERDAY), streak: 4 }],
			current: 4,
			best: 4,
			bestBefore: 3,
		});
		writeSudokuSave({
			...createDailySave(TODAY, { replay: false }),
			status: "completed",
			daily: { date: TODAY, mistakes: 0, hints: 0, solvedOn: TODAY },
			cloud: { userId: ME, synced: false },
		});
		signIn(undefined);
		await renderScreen(<DailyCard />);
		expect(screen.getByText("5-day streak")).toBeTruthy();
	});

	it("shows a streak past 30 days, with an older solve still on the phone", async () => {
		const older = addDays(TODAY, -30);
		writeSudokuSave({
			...createDailySave(older, { replay: false }),
			status: "completed",
			daily: { date: older, mistakes: 0, hints: 0, solvedOn: older },
			cloud: { userId: ME, synced: true },
		});
		signIn({
			days: Array.from({ length: 30 }, (_, index) => ({
				...solved(addDays(TODAY, index - 29)),
				streak: index + 16,
			})),
			current: 45,
			best: 45,
			bestBefore: 44,
		});
		await renderScreen(<DailyCard />);
		expect(screen.getByText("45-day streak")).toBeTruthy();
	});

	it("waits for a first answer, but not for long", async () => {
		signIn(undefined);
		await renderScreen(<DailyCard />);
		expect(screen.getByText("Loading your daily puzzle...")).toBeTruthy();
		await act(async () => jest.advanceTimersByTime(5000));
		expect(screen.getByText("No streak yet")).toBeTruthy();
	});

	it("shows nothing once the stock has run out", async () => {
		jest.setSystemTime(new Date(2099, 0, 1, 12));
		await renderScreen(<DailyCard />);
		expect(screen.queryByText("DAILY PUZZLE")).toBeNull();
	});
});

describe("the moved notice", () => {
	beforeEach(() => {
		clearGuestDays(readGuestDays(), { announce: true });
		signIn(streakOf5);
	});

	it("goes on OK", async () => {
		await renderScreen(<DailyCard />);
		expect(screen.getByText("Streak kept")).toBeTruthy();
		expect(
			screen.getByText(
				"Your days on this phone are now in your account. Streak: 5 days.",
			),
		).toBeTruthy();
		await press("OK");
		expect(screen.queryByText("Streak kept")).toBeNull();
		expect(guestDaysMoved()).toBe(false);
	});

	it("goes when the player leaves the screen", async () => {
		const view = await renderScreen(<DailyCard />);
		await view.unmount();
		await renderScreen(<DailyCard />);
		expect(screen.queryByText("Streak kept")).toBeNull();
	});
});

describe("the completion", () => {
	it("shows time, mistakes, hints, streak and best", async () => {
		signIn({
			...streakOf5,
			days: [{ ...solved(TODAY, { hints: 1 }), streak: 5 }],
		});
		await renderScreen(<DailyCompletionScreen date={TODAY} />);
		expect(screen.getByRole("header", { name: "Daily solved" })).toBeTruthy();
		for (const stat of ["Time: 6:12", "Mistakes: 2", "Hints: 1"]) {
			expect(screen.getByLabelText(stat)).toBeTruthy();
		}
		expect(screen.getByText("5-day streak")).toBeTruthy();
		expect(screen.getByText("Best 9")).toBeTruthy();
		expect(screen.getByText(/with hints/)).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
	});

	it("marks a new best", async () => {
		signIn({ ...streakOf5, best: 5, bestBefore: 4 });
		await renderScreen(<DailyCompletionScreen date={TODAY} />);
		expect(screen.getByText("New best")).toBeTruthy();
	});

	it("says an archive solve leaves the streak alone", async () => {
		signIn({
			days: [
				{ ...solved(YESTERDAY), streak: 4 },
				solved("2026-12-02", { counted: false }),
			],
			current: 4,
			best: 9,
			bestBefore: 9,
		});
		await renderScreen(<DailyCompletionScreen date="2026-12-02" />);
		expect(screen.getByText("Your streak stays at 4 days")).toBeTruthy();
		expect(screen.queryByText(/-day streak/)).toBeNull();
	});

	it("asks a guest to sign in, and shares the text", async () => {
		solveGuestDaily(solved(TODAY));
		const share = jest.spyOn(Share, "share").mockResolvedValue({
			action: "sharedAction",
			activityType: undefined,
		});
		await renderScreen(<DailyCompletionScreen date={TODAY} />);
		await press("Sign in");
		expect(mockRouter.push).toHaveBeenCalledWith("/sign-in");
		await press("Share");
		expect(share).toHaveBeenCalledWith({
			message:
				"Arcade Club daily Sudoku, Tue 8 Dec\nSolved in 6:12 · 1-day streak",
		});
		await press("Last 30 days");
		expect(mockRouter.dismissTo).toHaveBeenCalledWith("/sudoku/daily");
		await press("Done");
		expect(mockRouter.dismissTo).toHaveBeenCalledWith("/sudoku");
	});

	it("sends an unsolved day to the archive", async () => {
		await renderScreen(<DailyCompletionScreen date={TODAY} />);
		expect(screen.getByText("Sent to /sudoku/daily")).toBeTruthy();
	});
});

describe("the archive", () => {
	beforeEach(() => {
		solveGuestDaily(solved(YESTERDAY, { hints: 1 }));
	});

	it("lists the last 30 days with today chosen", async () => {
		await renderScreen(<DailyArchiveScreen />);
		const days = screen.getAllByTestId(/^sudoku-daily-\d/);
		expect(days).toHaveLength(30);
		for (const day of days) {
			expect(day).toHaveStyle({ minWidth: 44, minHeight: 44 });
		}
		expect(days[0].props.accessibilityLabel).toBe(
			"Mon 9 Nov, Easy, not played",
		);
		expect(
			screen.getByRole("button", {
				name: "today, Tue 8 Dec, Medium, not solved yet",
				selected: true,
			}),
		).toBeTruthy();
		expect(
			screen.getByText("Today’s puzzle counts toward your streak."),
		).toBeTruthy();
	});

	it("fits Sunday under its weekday at 320 points", async () => {
		const window = Dimensions.get("window");
		const display = Dimensions.get("screen");
		Dimensions.set({ window: { ...window, width: 320 }, screen: display });
		try {
			await renderScreen(<DailyArchiveScreen />);
			const sunday = screen.getByTestId("sudoku-daily-2026-12-06");
			const row = StyleSheet.flatten(sunday.parent?.props.style);
			const heading = screen.getByRole("header");
			const card = StyleSheet.flatten(heading.parent?.props.style);
			const inset =
				metrics.screenGutter +
				card.marginHorizontal +
				card.borderWidth +
				card.paddingHorizontal;
			expect(
				2 * inset + 7 * metrics.hitTarget + 6 * (row.gap ?? 0),
			).toBeLessThanOrEqual(320);
			const weekday = screen.getByText("W", { includeHiddenElements: true });
			expect(weekday.parent?.props.style).toEqual(row);
			const column = { flex: 1, minWidth: metrics.hitTarget };
			expect(weekday).toHaveStyle(column);
			const lastWeek = screen.getByTestId(`sudoku-daily-${TODAY}`).parent;
			expect(lastWeek?.children).toHaveLength(7);
			for (const slot of lastWeek?.children ?? []) {
				expect(slot).toHaveStyle(column);
			}
			await fireEvent.press(sunday);
			expect(sunday.props.accessibilityState.selected).toBe(true);
		} finally {
			await act(() => Dimensions.set({ window, screen: display }));
		}
	});

	it("replays a solved day as an ordinary puzzle", async () => {
		await renderScreen(<DailyArchiveScreen />);
		await press("Mon 7 Dec, Easy, solved");
		expect(screen.getByText("Solved in 6:12 · 1 hint")).toBeTruthy();
		await press("Play again");
		expect(onlySave(null)?.daily).toBeUndefined();
		expect(Object.keys(readGuestDays())).toEqual([YESTERDAY]);
	});

	it("starts a missed day, then continues it", async () => {
		await renderScreen(<DailyArchiveScreen />);
		await press("Sat 5 Dec, Expert, not played");
		expect(screen.getByText("Not played yet")).toBeTruthy();
		await press("Play");
		const save = onlySave(null);
		expect(save?.daily?.date).toBe("2026-12-05");
		await act(async () =>
			writeSudokuSave({ ...(save as GridSave), elapsedSeconds: 65 }),
		);
		expect(
			screen.getByRole("button", { name: "Sat 5 Dec, Expert, in progress" }),
		).toBeTruthy();
		expect(screen.getByText("In progress · 1:05")).toBeTruthy();
	});
});

describe("solving a daily", () => {
	const fresh = () => {
		const save = createDailySave(TODAY, { replay: false });
		const solution = save.solution ?? "";
		const last = save.board.givens.indexOf("0");
		const digits = [...solution]
			.map((digit, cell) =>
				cell === last || save.board.givens[cell] !== "0" ? "0" : digit,
			)
			.join("");
		return {
			save: {
				...save,
				elapsedSeconds: 90,
				board: { ...save.board, digits },
			},
			last,
			digit: solution[last],
		};
	};

	async function solve({ save, last, digit }: ReturnType<typeof fresh>) {
		const view = await renderScreen(<SudokuPlayScreen id={save.id} />);
		const row = Math.floor(last / 9) + 1;
		await fireEvent.press(
			screen.getByLabelText(
				new RegExp(`^Row ${row}, column ${(last % 9) + 1}(,|$)`),
			),
		);
		await fireEvent.press(
			screen.getByRole("button", { name: new RegExp(`^${digit}(,|$)`) }),
		);
		return view;
	}

	it("records a guest's day and opens its result", async () => {
		const puzzle = fresh();
		writeSudokuSave(puzzle.save);
		startGuestDaily(TODAY, puzzle.save.id);
		const view = await solve(puzzle);
		expect(readGuestDays()[TODAY]).toMatchObject({
			seconds: 90,
			mistakes: 0,
			hints: 0,
			counted: true,
		});
		expect(mockRouter.replace).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);

		// The solved board opened from the list stays a board.
		await view.unmount();
		mockRouter.replace.mockClear();
		await renderScreen(<SudokuPlayScreen id={puzzle.save.id} />);
		expect(mockRouter.replace).not.toHaveBeenCalled();
	});

	it("leaves an account's day to the sync", async () => {
		signIn(null);
		const puzzle = fresh();
		writeSudokuSave({ ...puzzle.save, cloud: { userId: ME, synced: false } });
		const view = await solve(puzzle);
		expect(readGuestDays()).toEqual({});
		expect(mockRouter.replace).toHaveBeenCalledWith(`/sudoku/daily/${TODAY}`);
		await view.unmount();
		// Its streak is right before the server has answered.
		await renderScreen(<DailyCompletionScreen date={TODAY} />);
		expect(
			within(screen.getByLabelText("Time: 1:30")).getByText("1:30"),
		).toBeTruthy();
		expect(screen.getByText("1-day streak")).toBeTruthy();
	});
});
