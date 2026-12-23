import { playedSeconds } from "@arcadeclub/core/elapsed";
import {
	type DailyHistory,
	dailyPuzzle,
	EMPTY_HISTORY,
	type GuestDays,
	guestHistory,
	guestSolves,
	historyWith,
	isDailyOffered,
	localDailyDate,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import {
	type DailyCopy,
	dailyBoardTitle,
} from "@arcadeclub/core/sudoku-daily-view";
import { useNavigate } from "@tanstack/react-router";
import {
	type ConvexReactClient,
	useConvex,
	useConvexAuth,
	useMutation,
	useQuery,
} from "convex/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getOrCreateGuestIdentity, useGuestId } from "#/lib/games/sessions";
import {
	clearLocalDailies,
	moveLocalBoard,
	startLocalDaily,
	useLocalDailies,
} from "#/lib/games/sudoku-daily-local";
import { autoSessionTitle } from "#/lib/games/sudoku-local";
import { createSudokuSession } from "#/lib/games/sudoku-session";
import {
	useAccountId,
	useAccountName,
	useHostSession,
} from "#/lib/games/use-host-session";
import { useI18n } from "#/lib/i18n";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { storedProgress } from "../useSoloPuzzleSession";

type SessionId = Id<"gameSessions">;

export function useDailyCopy(): DailyCopy {
	const { locale, messages } = useI18n();
	return useMemo(
		() => ({ sudoku: messages.games.sudoku, locale }),
		[locale, messages],
	);
}

/**
 * The player's date, or null until the browser has told it. Midnight passes
 * on an open page, so coming back to it looks again.
 */
function useLocalDate() {
	const [today, setToday] = useState<string | null>(null);
	useEffect(() => {
		const look = () => setToday(localDailyDate());
		look();
		window.addEventListener("focus", look);
		document.addEventListener("visibilitychange", look);
		return () => {
			window.removeEventListener("focus", look);
			document.removeEventListener("visibilitychange", look);
		};
	}, []);
	return today;
}

/**
 * The player's dailies: the account's when signed in, else this browser's.
 * Days played here as a guest show up in the account's at once, while
 * `useMoveGuestDailies` is still sending them. Null while either is unknown.
 */
export function useSudokuDaily() {
	const today = useLocalDate();
	const { isLoading, isAuthenticated } = useConvexAuth();
	const { days } = useLocalDailies();
	const server = useQuery(
		api.sudokuDaily.history,
		isAuthenticated && today ? { today } : "skip",
	);
	useMoveGuestDailies(isAuthenticated);

	return useMemo(() => {
		if (!today || isLoading || (isAuthenticated && server === undefined)) {
			return null;
		}
		const history: DailyHistory = isAuthenticated
			? historyWith(server ?? EMPTY_HISTORY, guestSolves(days), today)
			: guestHistory(days, today);
		/** The unfinished board of `date`: its session, and its time if known. */
		const boardOf = (
			date: string,
		): { sessionId: SessionId; seconds?: number } | null => {
			if (isAuthenticated) {
				return server?.days.find((day) => day.date === date)?.playing ?? null;
			}
			const day = days[date];
			return day?.saveId && day.solvedAt === undefined
				? { sessionId: day.saveId as SessionId }
				: null;
		};
		return { today, signedIn: isAuthenticated, history, boardOf };
	}, [today, isLoading, isAuthenticated, server, days]);
}

export type SudokuDaily = NonNullable<ReturnType<typeof useSudokuDaily>>;

/**
 * The board in play for `date` with the time on it: null without one,
 * undefined while a guest's is being read. A guest's board that is gone, or
 * finished without this browser knowing, is none.
 */
export function useDailyBoard(daily: SudokuDaily, date: string) {
	const board = daily.boardOf(date);
	const guestId = useGuestId();
	const asking = board !== null && board.seconds === undefined;
	const bundle = useQuery(
		api.sudoku.getBundle,
		asking && guestId ? { sessionId: board.sessionId, guestId } : "skip",
	);
	if (!board) return null;
	if (board.seconds !== undefined) {
		return { sessionId: board.sessionId, seconds: board.seconds };
	}
	if (bundle === undefined) return undefined;
	if (bundle === null || bundle.state.status === "completed") return null;
	return {
		sessionId: board.sessionId,
		seconds: playedSeconds(bundle.state, Date.now()),
	};
}

/** Opens a daily's board: the one in play, a new one, or a replay. */
export function usePlayDaily(signedIn: boolean) {
	const copy = useDailyCopy();
	const navigate = useNavigate();
	const create = useMutation(api.sudoku.create);
	const start = useMutation(api.sudokuDaily.start);
	const open = useCallback(
		({ sessionId }: { sessionId: SessionId }) =>
			navigate({ to: "/sudoku/$sessionId", params: { sessionId } }),
		[navigate],
	);
	const { busy, error, host } = useHostSession("sudoku", { open });
	const userId = useAccountId();

	const play = useCallback(
		(date: string, { replay = false } = {}) =>
			host(async ({ displayName, guestId }) => {
				const title = dailyBoardTitle(copy, date);
				if (signedIn && !replay) {
					if (!userId) throw new Error("No account to start a daily for");
					return start({ expectedSubject: userId, date, title, displayName });
				}
				const puzzle = dailyPuzzle(date);
				if (!puzzle) throw new Error(`No daily Sudoku for ${date}`);
				const created = await createSudokuSession(create, {
					// A replay is an ordinary puzzle, also by name: its solve
					// records no day.
					title: replay
						? autoSessionTitle(puzzle.difficulty, "generated")
						: title,
					displayName,
					guestId,
					source: "generated",
					difficulty: puzzle.difficulty,
					givens: puzzle.givens,
					...(!replay && { guestDaily: date }),
				});
				if (!replay) startLocalDaily(date, created.sessionId);
				return created;
			}, copy.sudoku.newGame.couldNotStart),
		[host, copy, signedIn, userId, start, create],
	);
	return { busy, error, play, open };
}

/** The one move under way, so two screens never send the days twice. */
let moving: Promise<void> | null = null;

/**
 * Sends a guest's dailies to the account on every page, next to the guest
 * claim, so a streak never lags behind the games the claim moved.
 */
export function GuestDailiesMove() {
	const { isAuthenticated } = useConvexAuth();
	useMoveGuestDailies(isAuthenticated);
	return null;
}

/**
 * Moves the days a guest played in this browser to the account they signed in
 * with, then clears them here. A move that fails keeps what it did not send,
 * and the next page tries again; the server ignores a day it already
 * has. Days played while one runs go with the next.
 */
function useMoveGuestDailies(signedIn: boolean) {
	const convex = useConvex();
	const copy = useDailyCopy();
	const userId = useAccountId();
	const displayName = useAccountName();
	const { days } = useLocalDailies();
	const [moves, setMoves] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a finished move looks again for days played meanwhile.
	useEffect(() => {
		if (
			!signedIn ||
			!userId ||
			!displayName ||
			!Object.keys(days).length ||
			moving
		) {
			return;
		}
		moving = moveGuestDailies(convex, days, {
			userId,
			displayName,
			titleOf: (date) => dailyBoardTitle(copy, date),
		});
		moving.then(
			() => {
				moving = null;
				setMoves((count) => count + 1);
			},
			() => {
				moving = null;
			},
		);
	}, [signedIn, userId, displayName, days, convex, copy, moves]);
}

type Account = {
	userId: string;
	displayName: string;
	titleOf: (date: string) => string;
};

/**
 * Every call names the account, so the server refuses it once the player
 * switched to another one. What was sent is cleared at once: those days are in
 * this account, and must not go to the next one too.
 */
async function moveGuestDailies(
	convex: ConvexReactClient,
	days: GuestDays,
	account: Account,
) {
	const solves = guestSolves(days);
	if (solves.length) {
		await convex.mutation(api.sudokuDaily.mergeGuestDays, {
			expectedSubject: account.userId,
			days: solves,
		});
		const solved = Object.entries(days).filter(
			([, day]) => day.solvedAt !== undefined,
		);
		clearLocalDailies(Object.fromEntries(solved), true);
	}
	for (const [date, day] of Object.entries(days)) {
		if (
			day.saveId &&
			day.solvedAt === undefined &&
			isDailyOffered(date, utcDailyDate(Date.now()))
		) {
			await moveBoard(convex, date, day.saveId as SessionId, account);
		}
	}
	clearLocalDailies(days, false);
}

/**
 * Copies a guest's unfinished board into the account's daily of that date,
 * which is the one to play from then on (`useAccountBoard`).
 */
async function moveBoard(
	convex: ConvexReactClient,
	date: string,
	sessionId: SessionId,
	{ userId, displayName, titleOf }: Account,
) {
	const bundle = await convex.query(api.sudoku.getBundle, {
		sessionId,
		guestId: getOrCreateGuestIdentity().id,
	});
	if (!bundle || bundle.state.status === "completed") return;
	const started = await convex.mutation(api.sudokuDaily.start, {
		expectedSubject: userId,
		date,
		title: titleOf(date),
		displayName,
	});
	const { state } = bundle;
	// Refused when the account already plays this day elsewhere.
	const { saved, updatedAt } = await convex.mutation(api.sudoku.saveProgress, {
		sessionId: started.sessionId,
		baseUpdatedAt: started.createdAt,
		...storedProgress(state),
		elapsedSeconds: playedSeconds(state, Date.now()),
	});
	moveLocalBoard(sessionId, {
		date,
		sessionId: started.sessionId,
		userId,
		...(saved && {
			copied: {
				from: state.updatedAt,
				to: updatedAt,
				hints: state.hints,
				mistakes: state.mistakes,
			},
		}),
	});
}
