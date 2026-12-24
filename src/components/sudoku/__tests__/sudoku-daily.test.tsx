// @vitest-environment jsdom
import { digitsToString } from "@arcadeclub/core/puzzle";
import {
	dailyPuzzle,
	dailySolution,
	type GuestDays,
} from "@arcadeclub/core/sudoku-daily";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { name: string; args: Record<string, unknown> };

const convex = vi.hoisted(() => ({
	signedIn: false,
	userId: "user_sam",
	history: null as unknown,
	bundle: null as unknown,
	calls: [] as { name: string; args: Record<string, unknown> }[],
	answers: {} as Record<string, (args: Record<string, unknown>) => unknown>,
	ask(name: string, args: Record<string, unknown>) {
		convex.calls.push({ name, args });
		return Promise.resolve().then(() => convex.answers[name]?.(args) ?? null);
	},
}));
const navigate = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("convex/react", () => {
	type Ref = Parameters<typeof getFunctionName>[0];
	const client = {
		mutation: (ref: Ref, args: Call["args"]) =>
			convex.ask(getFunctionName(ref), args),
		query: (ref: Ref, args: Call["args"]) =>
			convex.ask(getFunctionName(ref), args),
	};
	return {
		useConvexAuth: () => ({
			isLoading: false,
			isAuthenticated: convex.signedIn,
		}),
		useConvex: () => client,
		useQuery: (ref: Ref, args: unknown) => {
			if (args === "skip") return undefined;
			const name = getFunctionName(ref);
			if (name === "sudokuDaily:history") return convex.history;
			if (name === "sudoku:getBundle") return convex.bundle;
			return undefined;
		},
		useMutation: (ref: Ref) => (args: Call["args"]) =>
			convex.ask(getFunctionName(ref), args),
	};
});
vi.mock("@clerk/react", () => ({
	useAuth: () => ({
		isSignedIn: convex.signedIn,
		getToken: async () => "test-token",
	}),
	useUser: () => ({
		user: convex.signedIn ? { id: convex.userId, firstName: "Sam" } : null,
	}),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
		<a href={to} className={props.className}>
			{children}
		</a>
	),
	Navigate: ({ to, params }: { to: string; params?: object }) => (
		<p>
			Sent to {to}
			{params ? ` ${JSON.stringify(params)}` : ""}
		</p>
	),
	createFileRoute: () => (options: object) => ({
		options,
		useParams: () => ({ sessionId: "guest" }),
	}),
	useNavigate: () => navigate,
	useRouterState: () => "/sudoku/daily/2026-12-08",
}));
vi.mock("#/components/games/FullscreenGamePage", () => ({
	FullscreenGamePage: ({ children }: { children: ReactNode }) => children,
}));

import {
	forgetLocalBoards,
	moveLocalBoard,
	reloadLocalDailies,
	solveLocalDaily,
} from "#/lib/games/sudoku-daily-local";
import { rememberLocalSudokuSession } from "#/lib/games/sudoku-local";
import { LocaleProvider } from "#/lib/i18n";
import { Route as SessionRoute } from "#/routes/sudoku/$sessionId";
import type { Id } from "../../../../convex/_generated/dataModel";
import { DailyArchivePage } from "../daily/DailyArchivePage";
import { DailyCard } from "../daily/DailyCard";
import { DailyCompletionPage } from "../daily/DailyCompletionPage";
import { useDailyPlay } from "../daily/use-daily-play";
import { GuestDailiesMove } from "../daily/use-sudoku-daily";
import { SoloPuzzle } from "../SoloPuzzle";
import { SudokuNewPage } from "../SudokuNewPage";
import type { PuzzleStateDoc } from "../useSoloPuzzleSession";

const TODAY = "2026-12-08";
const YESTERDAY = "2026-12-07";
const DAYS_KEY = "arcade-club.sudoku.daily";

const show = (page: ReactNode) =>
	render(<LocaleProvider initialLocale="en">{page}</LocaleProvider>);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const named = (name: string) =>
	convex.calls.filter((call) => call.name === name).map((call) => call.args);

function guestPlayed(days: GuestDays) {
	localStorage.setItem(DAYS_KEY, JSON.stringify(days));
	reloadLocalDailies();
}

const solved = (over: object = {}) => ({
	solvedAt: 1,
	seconds: 372,
	mistakes: 2,
	hints: 0,
	counted: true,
	...over,
});

const SESSION = "s1" as Id<"gameSessions">;
const givens = dailyPuzzle(TODAY)?.givens ?? "";
const solution = digitsToString(dailySolution(givens) ?? []);
const last = givens.indexOf("0");

/** Today's board with only its first empty cell left to fill. */
function boardState(sessionId: string) {
	const masks = new Array(81).fill(0);
	return {
		sessionId,
		status: "active",
		givens,
		digits: `${solution.slice(0, last)}0${solution.slice(last + 1)}`,
		cornerNotes: masks,
		centerNotes: masks,
		colors: masks,
		autoCleanup: false,
		elapsedSeconds: 90,
		mistakes: 1,
		hints: 1,
		createdAt: 1,
		updatedAt: 1,
	} as unknown as PuzzleStateDoc;
}

/** Places `digit` in the one empty cell. */
function place(digit: string) {
	const row = Math.floor(last / 9) + 1;
	fireEvent.click(
		screen.getByRole("button", {
			name: new RegExp(`^Row ${row}, column ${(last % 9) + 1}(,|$)`),
		}),
	);
	fireEvent.keyDown(window, { key: digit });
}
const right = solution[last] ?? "";
const wrong = right === "1" ? "2" : "1";

/** Just what the pages use: Node's own `localStorage` has no file here. */
function memoryStorage() {
	const entries = new Map<string, string>();
	return {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => entries.set(key, value),
		removeItem: (key: string) => entries.delete(key),
	};
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 8, 12));
	vi.stubGlobal("localStorage", memoryStorage());
	reloadLocalDailies();
	convex.signedIn = false;
	convex.userId = "user_sam";
	convex.history = null;
	convex.bundle = null;
	convex.calls.length = 0;
	convex.answers = {};
	navigate.mockClear();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});
it("keeps another tab's copies and never writes a forgotten board back", () => {
	const key = "arcade-club.sudoku.daily-boards";
	const first = { date: TODAY, userId: "first", sessionId: "one" };
	const other = {
		date: TODAY,
		userId: "other",
		sessionId: "two",
		copied: { from: 2, to: 3 },
	};
	moveLocalBoard("guest", first);
	// A tab without a mounted daily page misses the storage event.
	localStorage.setItem(key, JSON.stringify({ guest: first, second: other }));
	forgetLocalBoards("first");
	expect(JSON.parse(localStorage.getItem(key) ?? "null")).toEqual({
		second: other,
	});
	moveLocalBoard("third", { ...other, sessionId: "three" });
	expect(JSON.parse(localStorage.getItem(key) ?? "null")).toEqual({
		second: other,
		third: { ...other, sessionId: "three" },
	});
});

describe("the daily card", () => {
	it.each(["focus", "visibilitychange"])(
		"plays the new daily after midnight on %s",
		async (event) => {
			convex.answers["sudoku:create"] = () => ({
				sessionId: "s1",
				participantId: "p1",
			});
			show(<DailyCard />);
			expect(
				screen.getByRole("heading", { name: "Tue 8 Dec · Medium" }),
			).toBeTruthy();

			vi.setSystemTime(new Date(2026, 11, 9, 0, 1));
			act(() => {
				const target = event === "focus" ? window : document;
				target.dispatchEvent(new Event(event));
			});

			expect(
				screen.getByRole("heading", { name: "Wed 9 Dec · Medium" }),
			).toBeTruthy();
			fireEvent.click(button("Play"));
			await waitFor(() => expect(navigate).toHaveBeenCalled());
			expect(named("sudoku:create")[0]).toMatchObject({
				givens: dailyPuzzle("2026-12-09")?.givens,
			});
			expect(JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")).toEqual({
				"2026-12-09": { counted: false, saveId: "s1" },
			});
		},
	);

	it("offers today's puzzle to a new player", () => {
		show(<DailyCard />);
		expect(
			screen.getByRole("heading", { name: "Tue 8 Dec · Medium" }),
		).toBeTruthy();
		expect(screen.getByText("No streak yet")).toBeTruthy();
		expect(screen.queryByText(/^Best/)).toBeNull();
		expect(
			within(screen.getByRole("list", { name: "Last 7 days" })).getAllByRole(
				"listitem",
			),
		).toHaveLength(7);
		expect(button("Play")).toBeTruthy();
	});

	it("starts a guest's daily as a session this browser remembers", async () => {
		convex.answers["sudoku:create"] = () => ({
			sessionId: "s1",
			participantId: "p1",
		});
		show(<DailyCard />);
		fireEvent.click(button("Play"));
		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith({
				to: "/sudoku/$sessionId",
				params: { sessionId: "s1" },
			}),
		);
		expect(named("sudoku:create")[0]).toMatchObject({
			title: "Daily puzzle · Tue 8 Dec",
			difficulty: "medium",
			givens: dailyPuzzle(TODAY)?.givens,
		});
		expect(JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")).toEqual({
			[TODAY]: { counted: false, saveId: "s1" },
		});
	});

	it("starts an account's daily on the server", async () => {
		convex.signedIn = true;
		convex.answers["sudokuDaily:start"] = () => ({ sessionId: "s2" });
		show(<DailyCard />);
		fireEvent.click(button("Play"));
		await waitFor(() => expect(navigate).toHaveBeenCalled());
		expect(named("sudokuDaily:start")).toEqual([
			{
				expectedSubject: "user_sam",
				date: TODAY,
				title: "Daily puzzle · Tue 8 Dec",
				displayName: "Sam",
			},
		]);
		expect(named("sudoku:create")).toEqual([]);
		expect(localStorage.getItem(DAYS_KEY)).toBeNull();
	});

	it("continues a guest's board at its time", async () => {
		guestPlayed({
			[YESTERDAY]: solved(),
			[TODAY]: { counted: false, saveId: "s1" },
		});
		convex.bundle = { state: { status: "paused", elapsedSeconds: 134 } };
		show(<DailyCard />);
		expect(
			screen.getByText("You’re 2:14 in. Finish today to make it 2."),
		).toBeTruthy();
		fireEvent.click(button("Continue · 2:14"));
		expect(navigate).toHaveBeenCalledWith({
			to: "/sudoku/$sessionId",
			params: { sessionId: "s1" },
		});
	});

	it("offers a fresh start when a guest's board is gone", () => {
		guestPlayed({ [TODAY]: { counted: false, saveId: "s1" } });
		show(<DailyCard />);
		expect(button("Play")).toBeTruthy();
	});

	it("shows an account's streak, best and solve, also one made on the phone", () => {
		convex.signedIn = true;
		convex.history = {
			days: [{ date: TODAY, ...solved(), streak: 5 }],
			current: 5,
			best: 9,
			bestBefore: 9,
		};
		show(<DailyCard />);
		expect(screen.getByText("5-day streak")).toBeTruthy();
		expect(screen.getByText("Best 9")).toBeTruthy();
		fireEvent.click(button("See result"));
		expect(navigate).toHaveBeenCalledWith({
			to: "/sudoku/daily/$date",
			params: { date: TODAY },
		});
	});

	it("shows nothing once the stock has run out", () => {
		vi.setSystemTime(new Date(2099, 0, 1, 12));
		const { container } = show(<DailyCard />);
		expect(container.textContent).toBe("");
	});
});

describe("signing in with guest days", () => {
	const history = {
		days: [{ date: YESTERDAY, ...solved(), streak: 3 }],
		current: 3,
		best: 3,
		bestBefore: 3,
	};

	it("moves them to the account and says so once", async () => {
		guestPlayed({ [YESTERDAY]: solved() });
		convex.signedIn = true;
		convex.history = history;
		show(<DailyCard />);
		expect(await screen.findByText("Streak kept")).toBeTruthy();
		expect(
			screen.getByText(
				"Your days in this browser are now in your account. Streak: 3 days.",
			),
		).toBeTruthy();
		expect(named("sudokuDaily:mergeGuestDays")).toEqual([
			{
				expectedSubject: "user_sam",
				days: [{ date: YESTERDAY, ...solved() }],
			},
		]);
		expect(localStorage.getItem(DAYS_KEY)).toBeNull();

		fireEvent.click(button("OK"));
		expect(screen.queryByText("Streak kept")).toBeNull();
		cleanup();
		show(<DailyCard />);
		expect(screen.queryByText("Streak kept")).toBeNull();
	});

	it("moves them from any page, not only a daily screen", async () => {
		guestPlayed({ [YESTERDAY]: solved() });
		convex.signedIn = true;
		convex.history = history;
		show(<GuestDailiesMove />);
		await waitFor(() =>
			expect(named("sudokuDaily:mergeGuestDays")).toEqual([
				{
					expectedSubject: "user_sam",
					days: [{ date: YESTERDAY, ...solved() }],
				},
			]),
		);
		await act(async () => {});
		expect(localStorage.getItem(DAYS_KEY)).toBeNull();
	});

	it("keeps them when the move fails", async () => {
		guestPlayed({ [YESTERDAY]: solved() });
		convex.signedIn = true;
		convex.history = history;
		convex.answers["sudokuDaily:mergeGuestDays"] = () => {
			throw new Error("offline");
		};
		show(<DailyCard />);
		await waitFor(() =>
			expect(named("sudokuDaily:mergeGuestDays")).toHaveLength(1),
		);
		await act(async () => {});
		expect(localStorage.getItem(DAYS_KEY)).not.toBeNull();
		expect(screen.queryByText("Streak kept")).toBeNull();
	});

	it("keeps an unfinished board that fails to move, not the days that moved", async () => {
		guestPlayed({
			[YESTERDAY]: solved(),
			[TODAY]: { counted: false, saveId: "guest" },
		});
		convex.signedIn = true;
		convex.history = history;
		convex.answers["sudoku:getBundle"] = () => {
			throw new Error("offline");
		};
		show(<DailyCard />);
		await waitFor(() => expect(named("sudoku:getBundle")).not.toHaveLength(0));
		await act(async () => {});
		expect(JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")).toEqual({
			[TODAY]: { counted: false, saveId: "guest" },
		});
		expect(screen.getByText("Streak kept")).toBeTruthy();
	});

	it("sends a day solved during the move right after it", async () => {
		guestPlayed({ [YESTERDAY]: solved() });
		convex.signedIn = true;
		convex.history = history;
		convex.answers["sudokuDaily:mergeGuestDays"] = () => {
			if (named("sudokuDaily:mergeGuestDays").length === 1) {
				solveLocalDaily({ date: TODAY, ...solved() });
			}
		};
		show(<DailyCard />);
		await waitFor(() =>
			expect(named("sudokuDaily:mergeGuestDays")).toHaveLength(2),
		);
		expect(named("sudokuDaily:mergeGuestDays")[1]).toMatchObject({
			days: [{ date: TODAY }],
		});
		await waitFor(() => expect(localStorage.getItem(DAYS_KEY)).toBeNull());
	});

	it("copies an unfinished guest board into the account's daily", async () => {
		guestPlayed({ [TODAY]: { counted: false, saveId: "guest" } });
		convex.signedIn = true;
		convex.answers["sudoku:getBundle"] = () => ({
			state: {
				status: "paused",
				digits: "1",
				elapsedSeconds: 60,
				mistakes: 1,
				hints: 2,
			},
		});
		convex.answers["sudokuDaily:start"] = () => ({
			sessionId: "mine",
			createdAt: 7,
		});
		show(<DailyCard />);
		await waitFor(() => expect(named("sudoku:saveProgress")).toHaveLength(1));
		expect(named("sudoku:saveProgress")[0]).toMatchObject({
			sessionId: "mine",
			baseUpdatedAt: 7,
			digits: "1",
			elapsedSeconds: 60,
			mistakes: 1,
			hints: 2,
		});
		expect(named("sudokuDaily:start")[0]).toMatchObject({
			expectedSubject: "user_sam",
		});
		expect(screen.queryByText("Streak kept")).toBeNull();
	});

	describe("the guest's board that was copied", () => {
		const Page = SessionRoute.options.component as ComponentType;
		const toMine = 'Sent to /sudoku/$sessionId {"sessionId":"mine"}';
		const board = {
			session: { _id: "guest", title: "Guest board" },
			daily: null,
			state: boardState("guest"),
		};

		beforeEach(() => {
			guestPlayed({ [TODAY]: { counted: false, saveId: "guest" } });
			convex.bundle = board;
			convex.answers["sudoku:getBundle"] = () => board;
			convex.answers["sudokuDaily:start"] = () => ({
				sessionId: "mine",
				createdAt: 7,
			});
			convex.answers["sudoku:saveProgress"] = () => ({
				saved: true,
				updatedAt: 8,
			});
		});

		async function move() {
			convex.signedIn = true;
			show(<DailyCard />);
			await waitFor(() => expect(localStorage.getItem(DAYS_KEY)).toBeNull());
		}

		const opened = {
			to: "/sudoku/$sessionId",
			params: { sessionId: "mine" },
			replace: true,
		};

		it("gives way to the account's, from a link or after a reload", async () => {
			await move();
			cleanup();
			reloadLocalDailies();
			show(<Page />);
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			expect(named("sudoku:saveProgress")).toHaveLength(1);
			cleanup();
			convex.bundle = null;
			show(<Page />);
			expect(screen.getByText(toMine)).toBeTruthy();
		});

		it("keeps a guest hint saved after the copy across a reload", async () => {
			convex.answers["sudoku:getBundle"] = () => ({
				...board,
				state: { ...board.state, hints: 0 },
			});
			await move();
			cleanup();
			// The guest tab saved its first hint without changing the board version.
			convex.bundle = {
				...board,
				state: { ...board.state, lastResumedAt: Date.now() - 30_000 },
			};
			reloadLocalDailies();
			show(<Page />);
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			const handoff = named("sudoku:saveProgress")[1];
			expect(handoff).toMatchObject({
				countsOnly: true,
				sessionId: "mine",
				baseUpdatedAt: 8,
				digits: board.state.digits,
				hints: 1,
				elapsedSeconds: 90,
			});
			expect(handoff.autoCleanup).toBeUndefined();

			cleanup();
			convex.history = {
				days: [
					{
						date: TODAY,
						...solved({
							hints: handoff.hints,
							seconds: handoff.elapsedSeconds,
						}),
						streak: 1,
					},
				],
				current: 1,
				best: 1,
				bestBefore: 0,
			};
			show(<DailyCompletionPage date={TODAY} />);
			expect(screen.getByText(/1:30.*with hints/)).toBeTruthy();
		});

		it("brings along what another tab saved after the copy", async () => {
			await move();
			cleanup();
			convex.bundle = {
				...board,
				state: { ...board.state, digits: solution, updatedAt: 5 },
			};
			show(<Page />);
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			expect(named("sudoku:saveProgress")[1]).toMatchObject({
				sessionId: "mine",
				baseUpdatedAt: 8,
				digits: solution,
			});
		});

		it("opens the newer account from an old guest link when only a stored snapshot was declined", async () => {
			await move();
			cleanup();
			convex.bundle = {
				...board,
				state: { ...board.state, digits: solution, updatedAt: 5 },
			};
			convex.answers["sudoku:saveProgress"] = () => ({
				saved: false,
				updatedAt: 20,
			});
			show(<Page />);
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			expect(named("sudoku:saveProgress")[1]).toMatchObject({
				sessionId: "mine",
				baseUpdatedAt: 8,
				digits: solution,
			});
		});

		it("does not overwrite a newer copy with this tab's earlier save", async () => {
			show(<Page />);
			convex.answers["sudoku:saveProgress"] = ({ sessionId }) => ({
				saved: true,
				updatedAt: sessionId === "guest" ? 2 : 8,
			});
			place(wrong);
			await waitFor(
				() => expect(named("sudoku:saveProgress")).toHaveLength(1),
				{ timeout: 3000 },
			);
			// A second tab saved version 3 before sign-in read the guest board.
			convex.answers["sudoku:getBundle"] = () => ({
				...board,
				state: { ...board.state, updatedAt: 3, digits: solution },
			});
			await move();
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			expect(
				named("sudoku:saveProgress")
					.filter((a) => a.sessionId === "mine")
					.map((a) => a.digits),
			).toEqual([solution]);
		});

		function edit(index: number, digit: string) {
			const tab = within(show(<Page />).container);
			const name = new RegExp(
				`^Row ${Math.floor(index / 9) + 1}, column ${(index % 9) + 1}(,|$)`,
			);
			const cell = () => tab.getByRole("button", { name });
			fireEvent.click(cell());
			fireEvent.click(
				tab.getByRole("button", { name: new RegExp(`^${digit}`) }),
			);
			expect(cell().textContent).toBe(digit);
			return { tab, cell, digit };
		}

		it.each([
			{ first: 0, sameCell: false },
			{ first: 1, sameCell: false },
			{ first: 0, sameCell: true },
			{ first: 1, sameCell: true },
		])(
			"keeps the losing tab playable (first $first, same cell $sameCell)",
			async ({ first, sameCell }) => {
				const other = sameCell ? last : givens.indexOf("0", last + 1);
				const tabs = [edit(last, wrong), edit(other, "3")];
				const pending: Array<(saved: boolean) => void> = [];
				convex.answers["sudoku:saveProgress"] = ({
					sessionId,
					baseUpdatedAt,
				}) => {
					if (sessionId === "guest") {
						return new Promise((resolve) => {
							pending.push((saved) => resolve({ saved, updatedAt: 2 }));
						});
					}
					return { saved: true, updatedAt: baseUpdatedAt === 7 ? 8 : 9 };
				};
				await move();
				await waitFor(() => expect(pending).toHaveLength(2));
				const writes = named("sudoku:saveProgress").filter(
					(a) => a.sessionId === "guest",
				);
				expect(writes.map((a) => a.baseUpdatedAt)).toEqual([1, 1]);
				await act(async () => pending[first](true));
				expect(navigate).toHaveBeenCalledWith(opened);
				await act(async () => pending[1 - first](false));
				expect(navigate).toHaveBeenCalledTimes(1);
				expect(
					named("sudoku:saveProgress")
						.filter((a) => a.sessionId === "mine")
						.map((a) => a.digits),
				).toEqual([board.state.digits, writes[first].digits]);
				const loser = tabs[1 - first];
				expect(loser.cell().textContent).toBe(loser.digit);
				fireEvent.click(loser.tab.getByRole("button", { name: "Undo" }));
				expect(loser.cell().textContent).not.toBe(loser.digit);
				fireEvent.click(loser.tab.getByRole("button", { name: "Redo" }));
				expect(loser.cell().textContent).toBe(loser.digit);
			},
		);

		it.each(["declined", "rejected"])(
			"retains the pending digit when the account write is %s",
			async (outcome) => {
				const { cell } = edit(last, wrong);
				let finishWrite = () => {};
				convex.answers["sudoku:saveProgress"] = ({
					sessionId,
					baseUpdatedAt,
				}) => {
					if (baseUpdatedAt === 7) return { saved: true, updatedAt: 8 };
					if (sessionId === "guest") return { saved: true, updatedAt: 2 };
					return new Promise((resolve, reject) => {
						finishWrite = () => {
							if (outcome === "rejected") reject(new Error("offline"));
							else resolve({ saved: false, updatedAt: 9 });
						};
					});
				};
				await move();
				await waitFor(() =>
					expect(named("sudoku:saveProgress")).toHaveLength(3),
				);
				expect(screen.getByText("Loading puzzle...")).toBeTruthy();
				await act(async () => finishWrite());
				expect(navigate).not.toHaveBeenCalled();
				expect(cell().textContent).toBe(wrong);
			},
		);

		describe("the clock when the player leaves", () => {
			const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
				Response.json({ status: "success", value: null, logLines: [] }),
			);
			beforeEach(() => {
				fetch.mockClear();
				vi.stubGlobal("fetch", fetch);
				vi.stubEnv("VITE_CONVEX_URL", "https://test-123.convex.cloud");
			});
			afterEach(() => vi.unstubAllEnvs());

			/** Signs in with an unsent digit and holds the account write open. */
			async function handOver() {
				const board = edit(last, wrong);
				let settle = (_outcome: string) => {};
				convex.answers["sudoku:saveProgress"] = (args) => {
					if (args.baseUpdatedAt === 7) return { saved: true, updatedAt: 8 };
					if (args.sessionId === "guest") return { saved: true, updatedAt: 2 };
					return new Promise((resolve, reject) => {
						settle = (outcome) => {
							if (outcome === "rejected") reject(new Error("offline"));
							else resolve({ saved: outcome === "saved", updatedAt: 9 });
						};
					});
				};
				await move();
				await waitFor(() =>
					expect(named("sudoku:saveProgress")).toHaveLength(3),
				);
				return { ...board, settle: (outcome: string) => settle(outcome) };
			}
			const later = (seconds: number) =>
				vi.setSystemTime(Date.now() + seconds * 1000);

			it.each(["declined", "rejected"])(
				"pauses the kept guest board once on pagehide after a %s transfer",
				async (outcome) => {
					const { tab, cell, settle } = await handOver();
					await act(async () => settle(outcome));
					expect(named("sudoku:setPaused")).toHaveLength(0);
					later(12);
					await act(async () => {
						fireEvent(window, new Event("pagehide"));
					});
					expect(fetch).toHaveBeenCalledTimes(1);
					expect(
						JSON.parse(String(fetch.mock.calls[0]?.[1].body)),
					).toMatchObject({
						path: "sudoku:setPaused",
						args: [{ sessionId: "guest", paused: true, elapsedSeconds: 102 }],
					});
					// Back from the browser cache: time away is not play.
					later(60);
					fireEvent.click(tab.getByRole("button", { name: "Resume" }));
					expect(tab.getByText("1:42")).toBeTruthy();
					expect(cell().textContent).toBe(wrong);
					fireEvent.click(tab.getByRole("button", { name: "Undo" }));
					expect(cell().textContent).not.toBe(wrong);
				},
			);

			it.each(["declined", "rejected"])(
				"pauses the kept guest board once on navigation after a %s transfer",
				async (outcome) => {
					const { settle } = await handOver();
					await act(async () => settle(outcome));
					later(12);
					cleanup();
					await act(async () => {});
					expect(named("sudoku:setPaused")).toEqual([
						expect.objectContaining({
							sessionId: "guest",
							paused: true,
							elapsedSeconds: 102,
						}),
					]);
					expect(fetch).not.toHaveBeenCalled();
				},
			);

			describe("while the transfer is pending", () => {
				it.each(["declined", "rejected"])(
					"pauses the guest board once on pagehide, before a %s transfer",
					async (outcome) => {
						const { tab, cell, settle } = await handOver();
						later(12);
						await act(async () => {
							fireEvent(window, new Event("pagehide"));
						});
						expect(fetch).toHaveBeenCalledTimes(1);
						expect(
							JSON.parse(String(fetch.mock.calls[0]?.[1].body)),
						).toMatchObject({
							path: "sudoku:setPaused",
							args: [{ sessionId: "guest", paused: true, elapsedSeconds: 102 }],
						});
						// Back from the browser cache: time away is not play.
						later(60);
						await act(async () => settle(outcome));
						fireEvent.click(tab.getByRole("button", { name: "Resume" }));
						expect(tab.getByText("1:42")).toBeTruthy();
						expect(cell().textContent).toBe(wrong);
						expect(fetch).toHaveBeenCalledTimes(1);
					},
				);

				it.each(["declined", "rejected"])(
					"pauses the guest board once on navigation, before a %s transfer",
					async (outcome) => {
						const { settle } = await handOver();
						later(12);
						cleanup();
						await act(async () => {});
						const paused = [
							expect.objectContaining({
								sessionId: "guest",
								paused: true,
								elapsedSeconds: 102,
							}),
						];
						expect(named("sudoku:setPaused")).toEqual(paused);
						later(60);
						await act(async () => settle(outcome));
						expect(named("sudoku:setPaused")).toEqual(paused);
						expect(fetch).not.toHaveBeenCalled();
					},
				);

				it("leaves the account board alone when the transfer then succeeds", async () => {
					const { settle } = await handOver();
					await act(async () => {
						fireEvent(window, new Event("pagehide"));
					});
					await act(async () => settle("saved"));
					expect(navigate).toHaveBeenCalledWith(opened);
					cleanup();
					await act(async () => {});
					expect(named("sudoku:setPaused")).toHaveLength(0);
					expect(fetch).toHaveBeenCalledTimes(1);
					expect(String(fetch.mock.calls[0]?.[1].body)).not.toContain("mine");
				});

				it("stays on the page the player chose when the transfer then succeeds", async () => {
					const { settle } = await handOver();
					cleanup();
					await act(async () => settle("saved"));
					expect(navigate).not.toHaveBeenCalled();
					// The old guest board still leads to the account's later.
					convex.answers["sudoku:saveProgress"] = () => ({
						saved: true,
						updatedAt: 10,
					});
					show(<Page />);
					await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
				});
			});

			/**
			 * Opens the copied guest's link on a slow device, outside `act`: React
			 * yields between a commit and its passive effects there.
			 */
			async function openSlowly(check: () => Promise<void>) {
				let now = performance.now();
				const clock = vi.spyOn(performance, "now").mockImplementation(() => {
					now += 10;
					return now;
				});
				vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
				const page = document.body.appendChild(document.createElement("div"));
				const root = createRoot(page);
				try {
					root.render(
						<LocaleProvider initialLocale="en">
							<Page />
						</LocaleProvider>,
					);
					await check();
					await new Promise((resolve) => setTimeout(resolve, 20));
					expect(named("sudoku:setPaused")).toHaveLength(0);
				} finally {
					root.unmount();
					page.remove();
					clock.mockRestore();
				}
			}

			it("keeps playing when the transfer fails as soon as the board hides", async () => {
				await move();
				cleanup();
				convex.bundle = {
					...board,
					state: { ...board.state, digits: solution, updatedAt: 5 },
				};
				convex.answers["sudoku:saveProgress"] = () =>
					new Promise((_, reject) => {
						const observer = new MutationObserver(() => {
							if (!screen.queryByText("Loading puzzle...")) return;
							observer.disconnect();
							reject(new Error("offline"));
						});
						observer.observe(document.body, { childList: true, subtree: true });
					});
				await openSlowly(async () => {
					await vi.waitFor(() =>
						expect(named("sudoku:saveProgress")).toHaveLength(2),
					);
					await vi.waitFor(() => expect(button("Pause")).toBeTruthy());
				});
			});

			it("pauses nothing when the transfer succeeds before the board hides", async () => {
				await move();
				cleanup();
				await openSlowly(() =>
					vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(opened)),
				);
			});

			it("pauses nothing when the transfer succeeds", async () => {
				const { settle } = await handOver();
				await act(async () => settle("saved"));
				expect(navigate).toHaveBeenCalledWith(opened);
				fireEvent(window, new Event("pagehide"));
				cleanup();
				await act(async () => {});
				expect(named("sudoku:setPaused")).toHaveLength(0);
				expect(fetch).not.toHaveBeenCalled();
			});
		});

		it.each(["digit", "hint"])(
			"retries the pending guest %s only when the original account returns",
			async (edit) => {
				const hint = edit === "hint";
				const progress = hint
					? { digits: board.state.digits, hints: 2 }
					: {
							digits: `${solution.slice(0, last)}${wrong}${solution.slice(last + 1)}`,
							mistakes: 2,
						};
				const saves = () =>
					named("sudoku:saveProgress").filter((a) => a.sessionId === "mine");
				const { rerender } = show(<Page />);
				const switchTo = (userId: string) => {
					convex.userId = userId;
					rerender(
						<LocaleProvider initialLocale="en">
							<Page />
						</LocaleProvider>,
					);
				};
				let reject = () => {};
				convex.answers["sudoku:saveProgress"] = (args) => {
					if (args.baseUpdatedAt === 7) {
						if (hint) fireEvent.click(button("Hint"));
						else place(wrong);
						return { saved: true, updatedAt: 8 };
					}
					if (args.sessionId === "guest")
						return { saved: true, updatedAt: hint ? 1 : 2 };
					return new Promise((_, fail) => {
						reject = () => fail(new Error("hostOnly"));
					});
				};
				await move();
				await waitFor(() => expect(saves()).toHaveLength(2));
				convex.bundle = {
					...board,
					state: { ...board.state, ...progress, updatedAt: hint ? 1 : 2 },
				};
				switchTo("user_other");
				await act(async () => reject());
				expect(named("sudoku:saveProgress")).toContainEqual(
					expect.objectContaining({
						sessionId: "guest",
						baseUpdatedAt: 1,
						...progress,
					}),
				);
				expect(navigate).not.toHaveBeenCalled();
				expect(button(/^Row 1, column 1(,|$)/)).toBeTruthy();

				switchTo("user_other");
				expect(saves()).toHaveLength(2);

				switchTo("user_sam");
				await waitFor(() => expect(saves()).toHaveLength(3));
				expect(saves()[2]).toMatchObject({ ...progress, baseUpdatedAt: 8 });
				// A second rejection while still signed in must not start a loop.
				await act(async () => reject());
				switchTo("user_sam");
				expect(button(/^Row 1, column 1(,|$)/)).toBeTruthy();
				expect(saves()).toHaveLength(3);
				expect(navigate).not.toHaveBeenCalled();

				switchTo("user_other");
				convex.answers["sudoku:saveProgress"] = () => ({
					saved: true,
					updatedAt: 9,
				});
				switchTo("user_sam");
				await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
				expect(saves()).toHaveLength(4);
				expect(saves()[3]).toMatchObject({ ...progress, baseUpdatedAt: 8 });
			},
		);

		it("hands over a hint even when the digits keep their version", async () => {
			show(<Page />);
			convex.answers["sudoku:saveProgress"] = (args) => {
				if (args.baseUpdatedAt === 7) {
					fireEvent.click(button("Hint"));
					return { saved: true, updatedAt: 8 };
				}
				// Convex only advances the version for a changed board.
				return { saved: true, updatedAt: args.baseUpdatedAt };
			};
			await move();
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			expect(named("sudoku:saveProgress")).toContainEqual(
				expect.objectContaining({
					sessionId: "mine",
					baseUpdatedAt: 8,
					hints: 2,
					digits: board.state.digits,
				}),
			);
		});

		it("gives way while it is open, once its last digits are there", async () => {
			// This open tab is behind the 90-second board read for the copy.
			convex.bundle = {
				...board,
				state: { ...board.state, elapsedSeconds: 60 },
			};
			show(<Page />);
			let arrive = () => {};
			convex.answers["sudoku:saveProgress"] = (args) => {
				if (args.baseUpdatedAt === 7) {
					// Played on after the copy was read, and not saved yet.
					place(wrong);
					return { saved: true, updatedAt: 8 };
				}
				if (args.sessionId === "guest") return { saved: true, updatedAt: 2 };
				return new Promise((resolve) => {
					arrive = () => resolve({ saved: true, updatedAt: 9 });
				});
			};
			await move();
			await waitFor(() => expect(named("sudoku:saveProgress")).toHaveLength(3));
			expect(named("sudoku:saveProgress")[0]).toMatchObject({
				sessionId: "mine",
				elapsedSeconds: 90,
			});
			expect(named("sudoku:saveProgress")[2]).toMatchObject({
				sessionId: "mine",
				baseUpdatedAt: 8,
				elapsedSeconds: 60,
				digits: `${solution.slice(0, last)}${wrong}${solution.slice(last + 1)}`,
				mistakes: 2,
			});
			expect(navigate).not.toHaveBeenCalled();
			expect(screen.getByText("Loading puzzle...")).toBeTruthy();
			await act(async () => arrive());
			expect(navigate).toHaveBeenCalledWith(opened);
		});

		it("gives way too when the account already played the day", async () => {
			show(<Page />);
			convex.answers["sudoku:saveProgress"] = () => {
				place(wrong);
				return { saved: false, updatedAt: 20 };
			};
			await move();
			await waitFor(() => expect(navigate).toHaveBeenCalledWith(opened));
			// Its own board stands: nothing from here goes over it.
			expect(named("sudoku:saveProgress")).toHaveLength(1);
			expect(named("sudoku:setPaused")).toHaveLength(0);
		});

		it("stays an ordinary puzzle for anyone else", async () => {
			await move();
			cleanup();
			convex.userId = "user_other";
			show(<Page />);
			await act(async () => {});
			expect(navigate).not.toHaveBeenCalled();
			expect(button(/^Row 1, column 1(,|$)/)).toBeTruthy();
			cleanup();
			convex.signedIn = false;
			show(<Page />);
			await act(async () => {});
			expect(navigate).not.toHaveBeenCalled();
			expect(button(/^Row 1, column 1(,|$)/)).toBeTruthy();
		});

		it("still counts in a tab that doesn't know of the sign-in", async () => {
			await move();
			cleanup();
			convex.signedIn = false;
			show(<Page />);
			place(right);
			expect(JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")).toMatchObject({
				[TODAY]: { counted: true, seconds: 90 },
			});
			cleanup();
			convex.signedIn = true;
			show(<DailyCard />);
			await waitFor(() =>
				expect(named("sudokuDaily:mergeGuestDays")).toHaveLength(1),
			);
		});

		it("leaves the list of puzzles", async () => {
			rememberLocalSudokuSession({
				sessionId: "guest",
				title: "Guest board",
				source: "generated",
				createdAt: 1,
			});
			show(<SudokuNewPage />);
			expect(screen.getByText("Guest board")).toBeTruthy();
			cleanup();
			convex.signedIn = true;
			show(<SudokuNewPage />);
			await waitFor(() => expect(screen.queryByText("Guest board")).toBeNull());
		});
	});
});

describe("the completion", () => {
	const account = (over: object = {}, totals: object = {}) => {
		convex.signedIn = true;
		convex.history = {
			days: [{ date: TODAY, ...solved(over), streak: 5 }],
			current: 5,
			best: 9,
			bestBefore: 9,
			...totals,
		};
	};

	it("shows time, mistakes, hints, streak and best", () => {
		account({ hints: 1 });
		show(<DailyCompletionPage date={TODAY} />);
		expect(screen.getByRole("heading", { name: "Daily solved" })).toBeTruthy();
		for (const [label, value] of [
			["Time", "6:12"],
			["Mistakes", "2"],
			["Hints", "1"],
		]) {
			expect(screen.getByText(label).nextSibling?.textContent).toBe(value);
		}
		expect(screen.getByText("5-day streak")).toBeTruthy();
		expect(screen.getByText("Best 9")).toBeTruthy();
		expect(screen.getByText(/with hints/)).toBeTruthy();
		expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
	});

	it("marks a new best", () => {
		account({}, { best: 5, bestBefore: 4 });
		show(<DailyCompletionPage date={TODAY} />);
		expect(screen.getByText("New best")).toBeTruthy();
	});

	it("says an archive solve leaves the streak alone", () => {
		convex.signedIn = true;
		convex.history = {
			days: [
				{ date: YESTERDAY, ...solved(), streak: 4 },
				{ date: "2026-12-02", ...solved({ counted: false }) },
			],
			current: 4,
			best: 9,
			bestBefore: 9,
		};
		show(<DailyCompletionPage date="2026-12-02" />);
		expect(screen.getByText("Your streak stays at 4 days")).toBeTruthy();
		expect(screen.queryByText(/-day streak/)).toBeNull();
	});

	it("asks a guest to sign in, and to come back here", () => {
		guestPlayed({ [TODAY]: solved() });
		show(<DailyCompletionPage date={TODAY} />);
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toContain(encodeURIComponent(`/sudoku/daily/${TODAY}`));
	});

	it.each([
		["Copied. No digits, so no spoilers.", () => Promise.resolve()],
		[
			"Couldn’t copy. Select the text instead.",
			() => Promise.reject(new Error("denied")),
		],
	])("copies the text: %s", async (toast, writeText) => {
		const write = vi.fn(writeText);
		vi.stubGlobal("navigator", { clipboard: { writeText: write } });
		account();
		show(<DailyCompletionPage date={TODAY} />);
		fireEvent.click(button("Copy"));
		expect(await screen.findByText(toast)).toBeTruthy();
		expect(write).toHaveBeenCalledWith(
			"Arcade Club daily Sudoku, Tue 8 Dec\nSolved in 6:12 · 5-day streak",
		);
	});

	it("sends an unsolved day to the archive", () => {
		show(<DailyCompletionPage date={TODAY} />);
		expect(screen.getByText("Sent to /sudoku/daily")).toBeTruthy();
	});
});

describe("the archive", () => {
	beforeEach(() => {
		convex.signedIn = true;
		convex.history = {
			days: [
				{ date: YESTERDAY, ...solved({ hints: 1 }), streak: 1 },
				{
					date: "2026-12-06",
					counted: false,
					playing: { sessionId: "open", seconds: 65 },
				},
			],
			current: 1,
			best: 1,
			bestBefore: 1,
		};
	});

	it("lists the last 30 days with today chosen", () => {
		show(<DailyArchivePage />);
		const days = screen
			.getAllByRole("button")
			.filter((day) => day.hasAttribute("aria-pressed"));
		expect(days).toHaveLength(30);
		expect(days[0]?.getAttribute("aria-label")).toBe(
			"Mon 9 Nov, Easy, not played",
		);
		const today = button("today, Tue 8 Dec, Medium, not solved yet");
		expect(today.getAttribute("aria-pressed")).toBe("true");
		expect(
			screen.getByText("Today’s puzzle counts toward your streak."),
		).toBeTruthy();
	});

	it("replays a solved day as an ordinary puzzle", async () => {
		convex.answers["sudoku:create"] = () => ({ sessionId: "again" });
		show(<DailyArchivePage />);
		fireEvent.click(button("Mon 7 Dec, Easy, solved"));
		expect(screen.getByText("Solved in 6:12 · 1 hint")).toBeTruthy();
		fireEvent.click(button("Play again"));
		await waitFor(() => expect(named("sudoku:create")).toHaveLength(1));
		expect(named("sudoku:create")[0]?.title).not.toContain("Daily puzzle");
		expect(named("sudokuDaily:start")).toEqual([]);
	});

	it("continues a day in progress", () => {
		show(<DailyArchivePage />);
		fireEvent.click(button("Sun 6 Dec, Expert, in progress"));
		expect(screen.getByText("In progress · 1:05")).toBeTruthy();
		fireEvent.click(button("Continue · 1:05"));
		expect(navigate).toHaveBeenCalledWith({
			to: "/sudoku/$sessionId",
			params: { sessionId: "open" },
		});
	});

	it("starts a missed day", async () => {
		convex.answers["sudokuDaily:start"] = () => ({ sessionId: "missed" });
		show(<DailyArchivePage />);
		fireEvent.click(button("Sat 5 Dec, Expert, not played"));
		expect(screen.getByText("Not played yet")).toBeTruthy();
		fireEvent.click(button("Play"));
		await waitFor(() =>
			expect(named("sudokuDaily:start")[0]).toMatchObject({
				date: "2026-12-05",
			}),
		);
	});
});

function Board({ accountDate }: { accountDate: string | null }) {
	const daily = useDailyPlay(SESSION, accountDate);
	return (
		<SoloPuzzle
			sessionId={SESSION}
			title="Daily"
			state={boardState(SESSION)}
			daily={daily}
		/>
	);
}

describe("solving a daily", () => {
	it("records a guest's solve in this browser and shows its result", () => {
		guestPlayed({ [TODAY]: { counted: false, saveId: SESSION } });
		show(<Board accountDate={null} />);
		place(wrong);
		place(right);
		expect(JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")[TODAY]).toEqual({
			solvedAt: expect.any(Number),
			seconds: 90,
			mistakes: 2,
			hints: 1,
			counted: true,
			saveId: SESSION,
		});
		expect(navigate).toHaveBeenCalledWith({
			to: "/sudoku/daily/$date",
			params: { date: TODAY },
			replace: true,
		});
	});

	it("doesn't count a solve made after midnight", () => {
		guestPlayed({ [TODAY]: { counted: false, saveId: SESSION } });
		show(<Board accountDate={null} />);
		vi.setSystemTime(new Date(2026, 11, 9, 0, 1));
		place(right);
		expect(
			JSON.parse(localStorage.getItem(DAYS_KEY) ?? "")[TODAY].counted,
		).toBe(false);
	});

	it("sends an account's counts before the solve, then shows its result", async () => {
		convex.signedIn = true;
		show(<Board accountDate={TODAY} />);
		place(wrong);
		place(right);
		expect(convex.calls.map((call) => call.name)).toEqual([
			"sudoku:saveProgress",
			"sudoku:complete",
		]);
		expect(named("sudoku:saveProgress")[0]).toMatchObject({
			mistakes: 2,
			hints: 1,
			digits: solution,
		});
		expect(named("sudoku:complete")[0]).toMatchObject({ solvedOn: TODAY });
		await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
		expect(localStorage.getItem(DAYS_KEY)).toBeNull();
	});

	it("leaves the solved board when the account's solve isn't recorded", async () => {
		convex.signedIn = true;
		convex.answers["sudoku:complete"] = () => Promise.reject(new Error("no"));
		show(<Board accountDate={TODAY} />);
		place(right);
		await act(async () => {});
		expect(navigate).not.toHaveBeenCalled();
	});

	it("counts nothing on a replay", () => {
		show(<Board accountDate={null} />);
		place(wrong);
		place(right);
		expect(named("sudoku:complete")[0]?.solvedOn).toBeUndefined();
		expect(named("sudoku:saveProgress")).toEqual([]);
		expect(navigate).not.toHaveBeenCalled();
	});
});
