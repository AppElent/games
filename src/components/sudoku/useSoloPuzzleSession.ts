import { formatElapsed, playedSeconds } from "@arcadeclub/core/elapsed";
import { gameErrorData } from "@arcadeclub/core/errors";
import { digitsToString } from "@arcadeclub/core/puzzle";
import type { SudokuBoardState } from "@arcadeclub/core/sudoku-board";
import { useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { getOrCreateGuestIdentity } from "#/lib/games/sessions";
import type { AccountBoard } from "#/lib/games/sudoku-daily-local";
import { rememberFinished } from "#/lib/games/welcome";
import { reportHostOnlyRejection } from "#/lib/observability/convex";
import { playCue } from "#/lib/sound";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { usePagePause } from "./use-page-pause";

/** The stored puzzle, minus the solution the server never sends. */
export type PuzzleStateDoc = NonNullable<
	FunctionReturnType<typeof api.sudoku.getBundle>
>["state"];

/** What a debounced save writes, besides the session and the clock. */
export type PuzzleProgress = Omit<
	FunctionArgs<typeof api.sudoku.saveProgress>,
	"sessionId" | "guestId" | "elapsedSeconds" | "baseUpdatedAt"
>;

/** Another session takes over from this one while its board is open. */
export type PuzzleMove = {
	sessionId: Id<"gameSessions">;
	/**
	 * The versions at the copy: of this board, and of the other after it. None
	 * when the other had a board of its own, which stands.
	 */
	copied?: AccountBoard["copied"];
	/** A rejected handover may have saved counts without advancing the guest version. */
	retry: boolean;
	/**
	 * Only leave on true. A declined write keeps this tab's edit playable.
	 * The owner hides the board meanwhile, which stops its effects, so the
	 * owner calls `pause` when the player leaves the page before `sent` settles.
	 * After that it does nothing.
	 */
	leave: (sent: Promise<boolean>, pause: (unloading: boolean) => void) => void;
};

const SAVE_DEBOUNCE_MS = 1200;
/**
 * How often a running puzzle folds its clock on the server (`keepClock`).
 * Well under the five minutes a phone folds when it opens the session, so
 * the phone never takes the clock lower than the time played here.
 */
export const KEEP_CLOCK_MS = 60_000;

type PuzzleClock = { elapsedMs: number; since: number | null };

// Timers can be throttled while hidden. Count wall time since the last
// heartbeat, bounded like the server fold so a sleeping laptop adds no hours.
function elapsedMs(clock: PuzzleClock, now: number) {
	if (clock.since === null) return clock.elapsedMs;
	return (
		clock.elapsedMs +
		Math.min(2 * KEEP_CLOCK_MS, Math.max(0, now - clock.since))
	);
}

function clockSeconds(clock: PuzzleClock) {
	return Math.floor(elapsedMs(clock, Date.now()) / 1000);
}

/**
 * A solo puzzle saves, pauses and completes on a best-effort basis: a failed
 * write is dropped and the board keeps going. This is the one place that
 * decides so. The one failure worth a signal is `hostOnly`: the caller no
 * longer owns the puzzle (a guest id the browser could not keep), so every
 * later save is refused too. It is reported once, not dropped.
 */
export function bestEffort(write: Promise<unknown>, operation: string) {
	write.catch((error: unknown) => {
		if (gameErrorData(error)?.code === "hostOnly") {
			reportHostOnlyRejection(operation);
		}
	});
}

/**
 * The session and this browser's guest id, which proves a guest's puzzle is
 * theirs on every write. A signed-in host's account proves it instead.
 */
export function puzzleWrite(sessionId: Id<"gameSessions">) {
	return { sessionId, guestId: getOrCreateGuestIdentity().id };
}

/** A Sudoku board as `sudoku.saveProgress` stores it. */
export function sudokuProgress(
	board: SudokuBoardState,
	autoCleanup: boolean,
): PuzzleProgress {
	return {
		digits: digitsToString(board.digits),
		cornerNotes: board.corner,
		centerNotes: board.center,
		colors: board.colors,
		autoCleanup,
	};
}

/** A stored board as a save writes it. */
export function storedProgress(state: PuzzleStateDoc): PuzzleProgress {
	const { digits, cornerNotes, centerNotes, colors } = state;
	const { autoCleanup, mistakes, hints } = state;
	return {
		...{ digits, cornerNotes, centerNotes, colors },
		...{ autoCleanup, mistakes, hints },
	};
}

/**
 * A binary grid through the same mutation: it has no notes or colours, so
 * those masks are sent empty.
 */
export function binaryProgress(
	entries: number[],
	cellCount: number,
): PuzzleProgress {
	return {
		digits: digitsToString(entries),
		cornerNotes: new Array(cellCount).fill(0),
		centerNotes: new Array(cellCount).fill(0),
		colors: new Array(cellCount).fill(0),
	};
}

/**
 * The session around a solo puzzle board: status, the running clock, a
 * debounced progress save, pause and completion. Sudoku and Binary share it;
 * each keeps its own board and input model.
 *
 * Each save names the version its board builds on. When another device has
 * saved a newer board, the server refuses the save and `onStale` runs: the
 * owner reloads the board from the stored puzzle (`SoloPuzzle`).
 *
 * On a `move` the board hands over what was played since the copy, saved or
 * not: the copy was made elsewhere while the player may have played on here.
 */
export function useSoloPuzzleSession(
	sessionId: Id<"gameSessions">,
	state: PuzzleStateDoc,
	onStale: () => void,
	move?: PuzzleMove,
) {
	const saveProgress = useMutation(api.sudoku.saveProgress);
	const setPaused = useMutation(api.sudoku.setPaused);
	const complete = useMutation(api.sudoku.complete);
	const keepClock = useMutation(api.sudoku.keepClock);
	const [status, setStatus] = useState(state.status);
	const [elapsed, setElapsed] = useState(() =>
		playedSeconds(state, Date.now()),
	);

	const clock = useRef<PuzzleClock>({ elapsedMs: elapsed * 1000, since: null });
	const statusRef = useRef(status);
	statusRef.current = status;

	// Keep fractional seconds across heartbeats and freeze at the event,
	// before a queued mutation or a token refresh can add network delay.
	const syncClock = useCallback((running: boolean) => {
		const now = Date.now();
		const ms = elapsedMs(clock.current, now);
		clock.current = { elapsedMs: ms, since: running ? now : null };
		const seconds = Math.floor(ms / 1000);
		setElapsed(seconds);
		return seconds;
	}, []);

	const sendHeartbeat = useEffectEvent(() => {
		if (statusRef.current !== "active") return;
		bestEffort(
			keepClock({ ...puzzleWrite(sessionId), elapsedSeconds: syncClock(true) }),
			"sudoku:keepClock",
		);
	});

	useEffect(() => {
		if (status !== "active") return;
		clock.current.since ??= Date.now();
		const timer = setInterval(
			() => setElapsed(clockSeconds(clock.current)),
			1000,
		);
		const heartbeat = setInterval(sendHeartbeat, KEEP_CLOCK_MS);
		return () => {
			clearInterval(timer);
			clearInterval(heartbeat);
		};
	}, [status]);

	const saveTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const mounted = useRef(false);
	const reloading = useRef(false);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			clearTimeout(saveTimeout.current);
		};
	}, []);

	// The version the board here builds on: the one it was loaded from, then
	// the one each save answers with. Saves go one at a time, because a save
	// sent before the last one's answer would name an outdated version.
	const baseUpdatedAt = useRef(state.updatedAt);
	const saving = useRef<Promise<void> | null>(null);
	const latest = useRef<PuzzleProgress | null>(null);
	const savedProgress = useRef<PuzzleProgress | null>(null);
	const queued = useRef<PuzzleProgress | null>(null);

	// Activity preserves this tab after a rejection. Guard each handover
	// separately so the owner can return without losing local history.
	const moved = useRef<PuzzleMove | null>(null);
	// The handover that is pending or went through. The effects here pause
	// nothing then: while it is pending the owner does (`PuzzleMove.leave`),
	// and once it is turned down this board is the one being played again.
	const leavingFor = useRef<PuzzleMove | null>(null);
	const send = useCallback(
		(progress: PuzzleProgress) => {
			if (statusRef.current === "completed") {
				return;
			}
			if (saving.current) {
				queued.current = progress;
				return;
			}

			const write = async () => {
				try {
					const { saved, updatedAt } = await saveProgress({
						...puzzleWrite(sessionId),
						...progress,
						baseUpdatedAt: baseUpdatedAt.current,
						elapsedSeconds: clockSeconds(clock.current),
					});
					if (saved) {
						baseUpdatedAt.current = updatedAt;
						savedProgress.current = progress;
						return;
					}
					queued.current = null;
					clearTimeout(saveTimeout.current);
					// A board solved meanwhile stands: `complete` decides.
					if (
						!moved.current &&
						mounted.current &&
						statusRef.current !== "completed"
					) {
						reloading.current = true;
						onStale();
					}
				} finally {
					saving.current = null;
					const next = queued.current;
					queued.current = null;
					if (next) {
						send(next);
					}
				}
			};
			saving.current = write();
			bestEffort(saving.current, "sudoku:saveProgress");
		},
		[saveProgress, sessionId, onStale],
	);

	const pagePause = usePagePause();
	const changePause = useCallback(
		(paused: boolean, write: typeof pagePause) => {
			statusRef.current = paused ? "paused" : "active";
			setStatus(statusRef.current);
			const seconds = syncClock(!paused);
			bestEffort(
				write({
					...puzzleWrite(sessionId),
					paused,
					elapsedSeconds: paused ? seconds : undefined,
				}),
				"sudoku:setPaused",
			);
		},
		[sessionId, syncClock],
	);

	useEffect(() => {
		// A board solved here has recorded its own solve.
		if (!move || moved.current === move || statusRef.current === "completed")
			return;
		moved.current = move;
		leavingFor.current = move;
		clearTimeout(saveTimeout.current);
		const { copied } = move;
		const handOver = async () => {
			if (!copied) return true;
			// Finish any guest write in flight, then flush the debounce to the
			// guest first. A reconnect under another account can reject the copy.
			queued.current = null;
			await saving.current;
			const local = latest.current;
			const newest = Math.max(copied.from, state.updatedAt);
			if (local && local !== savedProgress.current) {
				// Neither a newer guest snapshot nor a declined flush contains
				// this tab's pending edit. Keep its history for Undo and Redo.
				if (baseUpdatedAt.current < newest) return false;
				send(local);
				await saving.current;
				if (savedProgress.current !== local) return false;
			}
			// This tab may still show an older board than another tab copied.
			// A hint or an undone mistake can increase counts without changing
			// the board version. An equal version is safe to send in that case.
			const handoffCounts =
				state.updatedAt === copied.from &&
				(move.retry ||
					(state.hints ?? 0) > (copied.hints ?? 0) ||
					(state.mistakes ?? 0) > (copied.mistakes ?? 0));
			let progress = savedProgress.current;
			if (!progress || baseUpdatedAt.current < newest) {
				if (state.updatedAt <= copied.from && !handoffCounts) return true;
				progress = storedProgress(state);
				if (handoffCounts) {
					progress.countsOnly = true;
					delete progress.autoCleanup;
				}
			}
			const { saved } = await saveProgress({
				...puzzleWrite(move.sessionId),
				...progress,
				baseUpdatedAt: copied.to,
				elapsedSeconds: progress.countsOnly
					? state.elapsedSeconds
					: clockSeconds(clock.current),
			});
			// A reopened guest link has no local edit to recover. If the
			// account advanced past that stored snapshot, open it as usual.
			return saved || progress !== savedProgress.current;
		};
		const sent = handOver();
		bestEffort(sent, "sudoku:saveProgress");
		// Before `leave`, so an owner that navigates on success pauses nothing.
		let pending = true;
		const settled = () => {
			pending = false;
		};
		sent.then(settled, settled);
		move.leave(sent, (unloading) => {
			if (pending && statusRef.current === "active") {
				changePause(true, unloading ? pagePause : setPaused);
			}
		});
		// After `leave`, so the owner shows the board again first.
		const keep = () => {
			if (leavingFor.current === move) leavingFor.current = null;
		};
		sent.then((left) => {
			if (!left) keep();
		}, keep);
	}, [move, saveProgress, send, state, changePause, pagePause, setPaused]);

	/** Saves `progress` once input has been quiet for a moment. */
	const scheduleSave = useCallback(
		(progress: PuzzleProgress) => {
			latest.current = progress;
			clearTimeout(saveTimeout.current);
			saveTimeout.current = setTimeout(() => send(progress), SAVE_DEBOUNCE_MS);
		},
		[send],
	);

	/**
	 * Stops the clock, plays the win and records the solved grid instead of a pending save.
	 * A daily also passes its last `progress`, whose mistakes and hints the
	 * server reads off the board as it records the solve, and the player's
	 * date (`solvedOn`). Convex runs a client's mutations in the order sent.
	 */
	const finish = useCallback(
		(
			digits: number[],
			daily?: { progress: PuzzleProgress; solvedOn: string },
		) => {
			clearTimeout(saveTimeout.current);
			queued.current = null;
			statusRef.current = "completed";
			setStatus("completed");
			playCue("gameWon");
			rememberFinished([sessionId]);
			const seconds = syncClock(false);
			if (daily) {
				bestEffort(
					saveProgress({
						...puzzleWrite(sessionId),
						...daily.progress,
						elapsedSeconds: seconds,
					}),
					"sudoku:saveProgress",
				);
			}
			const recorded = complete({
				...puzzleWrite(sessionId),
				digits: digitsToString(digits),
				elapsedSeconds: seconds,
				solvedOn: daily?.solvedOn,
			});
			bestEffort(recorded, "sudoku:complete");
			return { seconds, recorded };
		},
		[complete, saveProgress, sessionId, syncClock],
	);

	const togglePause = useCallback(() => {
		if (statusRef.current === "completed") {
			return;
		}
		changePause(statusRef.current === "active", setPaused);
	}, [changePause, setPaused]);

	// A page can enter the back/forward cache without unmounting. Pause
	// immediately there, but keep running when the tab is only hidden.
	const pauseOnLeave = useEffectEvent((unloading: boolean) => {
		if (
			statusRef.current === "active" &&
			!reloading.current &&
			!leavingFor.current
		) {
			changePause(true, unloading ? pagePause : setPaused);
		}
	});
	// A layout effect is cleaned up in the commit that hides or removes the
	// board, so a handover settling right after cannot look like leaving.
	useLayoutEffect(() => {
		const onPageHide = () => pauseOnLeave(true);
		window.addEventListener("pagehide", onPageHide);
		return () => {
			window.removeEventListener("pagehide", onPageHide);
			// Hidden for a handover, which may be turned down at any moment.
			if (leavingFor.current) return;
			// StrictMode sets the same board up again in this turn.
			queueMicrotask(() => {
				if (!mounted.current) pauseOnLeave(false);
			});
		};
	}, []);

	/** Read at event time, so a handler never acts on a stale status. */
	const isActive = useCallback(() => statusRef.current === "active", []);

	return {
		status,
		elapsed,
		elapsedLabel: formatElapsed(elapsed),
		isActive,
		scheduleSave,
		finish,
		togglePause,
	};
}
