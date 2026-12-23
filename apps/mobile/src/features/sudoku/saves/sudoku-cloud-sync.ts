/**
 * Sends a signed-in player's puzzles to their account through the same
 * `api.sudoku` functions the web uses, and turns an account session into a
 * save the game screens can open.
 *
 * The phone stays the place a move lands: the game screens write the save
 * store at once, and this module sends what the server has not confirmed,
 * one save at a time, oldest first. While the phone is offline the Convex
 * client holds a sent mutation until the connection returns, so a run simply
 * waits; the next run picks up whatever was written meanwhile.
 *
 * `create` is not idempotent on the server, so the phone makes it so: before
 * sending it, the save records when (`createStartedAt`); the answer stores
 * the session id. A run that finds a start time but no id (the app was
 * closed before the answer came back) first looks for that session in the
 * account (same title, created since, same givens) and only creates one when
 * there is none.
 *
 * Each save names the server version its board builds on (`baseUpdatedAt`).
 * When another device has saved a newer board, the server refuses it and the
 * phone takes the server's board instead; a solved board stands. So that a
 * save whose answer got lost is not mistaken for another device's, the link
 * keeps the board being sent until its answer is stored.
 *
 * A daily goes to the account's one session for its date
 * (`sudokuDaily.start`, safe to repeat), so a daily started offline here and
 * played on the web too ends up as one board. Days solved as a guest are
 * merged first, so the streak is right before any board is sent.
 */
import { playedSeconds } from "@arcadeclub/core/elapsed";
import type { SESSION_STATUSES } from "@arcadeclub/core/sessions";
import {
	guestSolves,
	isDailyOffered,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import type { api, Id } from "../../../convex/api";
import { clearGuestDays, readGuestDays } from "../daily/daily-store";
import {
	adoptGuestSaves,
	type CloudLink,
	deleteSudokuSave,
	findSudokuSaveBySession,
	hasUnsentChanges,
	hideSudokuSession,
	isSudokuSaveOpen,
	listSudokuSaves,
	markSynced,
	readSudokuSave,
	type SudokuSave,
	storeSyncedSave,
	updateCloudLink,
} from "./sudoku-save-store";

type SudokuApi = typeof api.sudoku;
type SessionStatus = (typeof SESSION_STATUSES)[number];
type SessionId = Id<"gameSessions">;

export type CloudBundle = NonNullable<
	FunctionReturnType<SudokuApi["getBundle"]>
>;

/** One of the account's sudoku sessions, as the list query returns it. */
export type AccountSession = {
	sessionId: SessionId;
	title: string;
	status: SessionStatus;
	createdAt: number;
};

/** The account's sudoku sessions from `sessions.listParticipation`. */
export function sudokuSessionsOf(
	rows: {
		session: {
			_id: AccountSession["sessionId"];
			gameType: string;
			title: string;
			status: AccountSession["status"];
			_creationTime: number;
		};
	}[],
): AccountSession[] {
	return rows
		.filter(
			({ session }) =>
				session.gameType === "sudoku" && session.status !== "cancelled",
		)
		.map(({ session }) => ({
			sessionId: session._id,
			title: session.title,
			status: session.status,
			createdAt: session._creationTime,
		}));
}

/** The server calls a run makes; the hook binds them to the Convex client. */
export type SudokuCloud = {
	create(
		args: FunctionArgs<SudokuApi["create"]>,
	): Promise<{ sessionId: SessionId; updatedAt: number }>;
	/** The account's daily session; `updatedAt` is its empty board's version. */
	startDaily(
		args: FunctionArgs<typeof api.sudokuDaily.start>,
	): Promise<{ sessionId: SessionId; updatedAt: number }>;
	mergeGuestDays(
		args: FunctionArgs<typeof api.sudokuDaily.mergeGuestDays>,
	): Promise<unknown>;
	saveProgress(
		args: FunctionArgs<SudokuApi["saveProgress"]>,
	): Promise<FunctionReturnType<SudokuApi["saveProgress"]>>;
	setPaused(args: FunctionArgs<SudokuApi["setPaused"]>): Promise<unknown>;
	complete(args: FunctionArgs<SudokuApi["complete"]>): Promise<unknown>;
	listSessions(): Promise<AccountSession[]>;
	getBundle(sessionId: SessionId): Promise<CloudBundle | null>;
};

export type SyncAccount = {
	userId: string;
	displayName: string;
	/** The title a new session gets. */
	titleOf(save: SudokuSave): string;
	/** False once the player signed out or switched accounts mid-run. */
	isCurrent(): boolean;
};

/** How far the phone's clock may run ahead of the server's. */
const CLOCK_SKEW_MS = 10 * 60_000;
/** The server's answer when a session no longer exists. */
const GONE = new Set(["gameNotFound", "sessionNotFound"]);

const asSessionId = (id: string) => id as SessionId;

function givensOf(save: SudokuSave) {
	return save.variant === "binary" ? save.givens : save.board.givens;
}

function digitsOf(save: SudokuSave) {
	return save.variant === "binary" ? save.entries : save.board.digits;
}

/**
 * The puzzle as `sudoku.create` stores it. The player's digits go with the
 * first progress save instead: `create` rejects a grid with a conflict, and
 * a player's wrong digit must not keep a puzzle off their account.
 */
export function createArgs(
	save: SudokuSave,
	title: string,
	displayName: string,
): FunctionArgs<SudokuApi["create"]> {
	const common = {
		title,
		displayName,
		source: save.source ?? ("generated" as const),
		difficulty: save.difficulty,
	};
	if (save.variant === "binary") {
		return {
			...common,
			variant: "binary",
			size: save.size,
			givens: save.givens,
		};
	}
	return {
		...common,
		// Classic stays unnamed, like every classic session the web stores.
		...(save.variant === "killer"
			? { variant: "killer" as const, cages: save.cages }
			: {}),
		givens: save.board.givens,
		solution: save.solution,
		autoCleanup: save.autoCleanup,
	};
}

/** The board, notes and clock as `sudoku.saveProgress` stores them. */
export function progressArgs(
	sessionId: SessionId,
	save: SudokuSave,
): FunctionArgs<SudokuApi["saveProgress"]> {
	if (save.variant === "binary") {
		const empty = new Array<number>(save.size * save.size).fill(0);
		return {
			sessionId,
			digits: save.entries,
			cornerNotes: empty,
			centerNotes: empty,
			colors: empty,
			elapsedSeconds: save.elapsedSeconds,
		};
	}
	return {
		sessionId,
		digits: save.board.digits,
		cornerNotes: save.board.corner,
		centerNotes: save.board.center,
		colors: save.board.colors,
		elapsedSeconds: save.elapsedSeconds,
		autoCleanup: save.autoCleanup,
		...(save.daily && {
			mistakes: save.daily.mistakes,
			hints: save.daily.hints,
		}),
	};
}

/**
 * An account session as a save on this phone. The clock folds in the time
 * the session has run since it was last resumed, as the web does
 * (`playedSeconds`). The server never sends a puzzle's source or solution, so
 * a `local` copy of the same puzzle lends its own.
 */
export function saveFromBundle(
	bundle: CloudBundle,
	{
		id,
		userId,
		now,
		local,
	}: { id: string; userId: string; now: number; local?: SudokuSave },
): SudokuSave {
	const { session, state } = bundle;
	const base = {
		id,
		difficulty: state.difficulty,
		updatedAt: state.updatedAt,
		elapsedSeconds: playedSeconds(state, now),
		status: state.status === "completed" ? "completed" : "active",
		cloud: {
			userId,
			sessionId: session._id,
			synced: true,
			title: session.title,
			baseUpdatedAt: state.updatedAt,
			loadedUpdatedAt: state.updatedAt,
		},
	} as const;
	if (state.variant === "binary") {
		return {
			...base,
			variant: "binary",
			size: state.size ?? 0,
			givens: state.givens,
			entries: state.digits,
		};
	}
	return {
		...base,
		variant: state.variant === "killer" ? "killer" : "classic",
		...(local &&
			local.variant !== "binary" && {
				source: local.source,
				solution: local.solution,
			}),
		...(bundle.daily && {
			daily: {
				date: bundle.daily,
				mistakes: state.mistakes ?? 0,
				hints: state.hints ?? 0,
			},
		}),
		board: {
			givens: state.givens,
			digits: state.digits,
			corner: state.cornerNotes,
			center: state.centerNotes,
			colors: state.colors,
		},
		cages: state.cages,
		autoCleanup: state.autoCleanup,
	};
}

/** A board as `CloudLink.sending` holds it. */
function boardKey(
	board: Pick<
		CloudBundle["state"],
		"digits" | "cornerNotes" | "centerNotes" | "colors"
	>,
) {
	const { digits, cornerNotes, centerNotes, colors } = board;
	return JSON.stringify([digits, cornerNotes, centerNotes, colors]);
}

function errorCode(error: unknown) {
	if (!(error instanceof ConvexError)) return undefined;
	const data = error.data as { code?: unknown } | null;
	return typeof data?.code === "string" ? data.code : undefined;
}

/** Stops a run whose account is no longer the one signed in. */
class AccountChanged extends Error {}

/** The same from this side of the wire, or as the server's refusal. */
function isAccountChange(error: unknown) {
	return (
		error instanceof AccountChanged || errorCode(error) === "accountChanged"
	);
}

/**
 * One pass over `account`'s unsent saves. A save that fails stays unsent and
 * is reported to `onError`; the next run tries it again. Guest saves and days
 * on the phone become the account's first, so they upload once.
 */
export async function syncSudokuSaves(
	account: SyncAccount,
	cloud: SudokuCloud,
	{
		now = Date.now,
		onError = () => {},
	}: { now?: () => number; onError?: (error: unknown) => void } = {},
) {
	adoptGuestSaves(account.userId);
	const guard = () => {
		if (!account.isCurrent()) throw new AccountChanged();
	};
	let sessions: Promise<AccountSession[]> | undefined;
	// A dropped session lists nothing: stop before that empty list reads as
	// "never created" and moves the save's create start time.
	const accountSessions = async () => {
		sessions ??= cloud.listSessions();
		const list = await sessions;
		guard();
		return list;
	};

	/**
	 * The session a create with no answer made, if it reached the server, with
	 * the version it was created at: the phone has saved nothing to it yet.
	 */
	async function findCreated(save: SudokuSave, link: CloudLink) {
		if (link.createStartedAt === undefined) return undefined;
		const since = link.createStartedAt - CLOCK_SKEW_MS;
		for (const candidate of await accountSessions()) {
			if (candidate.createdAt < since || candidate.title !== link.title) {
				continue;
			}
			if (findSudokuSaveBySession(candidate.sessionId)) continue;
			guard();
			const bundle = await cloud.getBundle(candidate.sessionId);
			if (bundle && bundle.state.givens === givensOf(save)) {
				return {
					sessionId: candidate.sessionId,
					updatedAt: bundle.state.createdAt,
				};
			}
		}
		return undefined;
	}

	/** Null when `save` is no daily, or one too old for the server to start. */
	function dailyDate(save: SudokuSave) {
		const date = save.daily?.date;
		return date && isDailyOffered(date, utcDailyDate(now())) ? date : null;
	}

	async function ensureSession(save: SudokuSave, link: CloudLink) {
		if (link.sessionId) return asSessionId(link.sessionId);
		const date = dailyDate(save);
		let session = date ? undefined : await findCreated(save, link);
		if (!session) {
			const title = link.title ?? account.titleOf(save);
			updateCloudLink(save.id, (current) => ({
				...current,
				title,
				createStartedAt: now(),
			}));
			guard();
			const { displayName } = account;
			session = date
				? await cloud.startDaily({
						expectedSubject: account.userId,
						date,
						title,
						displayName,
					})
				: await cloud.create(createArgs(save, title, displayName));
		}
		const { sessionId, updatedAt } = session;
		// The Convex client resends a held create under whoever is signed in
		// when it reconnects, so after an account change the answer may not be
		// this account's session. The save stays unlinked with its start time;
		// the owner's next run finds the session in their account or makes one.
		guard();
		// This phone already holds the account's board of that day: an unfinished
		// second one, started as a guest, gives way to it.
		const held = findSudokuSaveBySession(sessionId);
		if (
			held &&
			readSudokuSave(save.id)?.status !== "completed" &&
			!isSudokuSaveOpen(save.id)
		) {
			deleteSudokuSave(save.id);
			return undefined;
		}
		const linked = updateCloudLink(save.id, (current) => ({
			...current,
			sessionId,
			createStartedAt: undefined,
			baseUpdatedAt: updatedAt,
		}));
		// Deleted while the create was on its way: keep it off the list.
		if (!linked) hideSudokuSession(sessionId);
		return linked ? sessionId : undefined;
	}

	/**
	 * Settles a save whose answer never came back: when the server holds
	 * exactly that board, it arrived, and the phone's board builds on it.
	 */
	async function settleUnanswered(id: string, sessionId: SessionId) {
		const sending = readSudokuSave(id)?.cloud?.sending;
		if (sending === undefined) return;
		guard();
		const bundle = await cloud.getBundle(sessionId);
		guard();
		const arrived = bundle !== null && boardKey(bundle.state) === sending;
		updateCloudLink(id, (current) => ({
			...current,
			baseUpdatedAt: arrived ? bundle.state.updatedAt : current.baseUpdatedAt,
			sending: undefined,
		}));
	}

	/** Replaces the phone's stale copy with the account's newer board. */
	async function takeServerBoard(id: string, sessionId: SessionId) {
		guard();
		const bundle = await cloud.getBundle(sessionId);
		guard();
		const local = readSudokuSave(id);
		// Gone from either side: nothing to replace, or the next run finds out.
		if (!bundle || !local) return;
		// Solved meanwhile: the board stands, and the next run completes it.
		if (local.status === "completed") return;
		storeSyncedSave(
			saveFromBundle(bundle, {
				id,
				userId: account.userId,
				now: now(),
				local,
			}),
		);
	}

	async function send(id: string) {
		const save = readSudokuSave(id);
		if (!save?.cloud || save.cloud.synced) return;
		if (save.cloud.userId !== account.userId) return;
		const sessionId = await ensureSession(save, save.cloud);
		if (!sessionId) return;
		await settleUnanswered(id, sessionId);
		// What was written while the session was being created goes too.
		const latest = readSudokuSave(id);
		if (!latest) return;
		guard();
		const progress = progressArgs(sessionId, latest);
		updateCloudLink(id, (current) => ({
			...current,
			sending: boardKey(progress),
		}));
		// The server reads a daily's mistakes and hints off the board, so a solved
		// one is stored whatever another device saved since.
		const solvedDaily = latest.daily && latest.status === "completed";
		const { saved, updatedAt } = await cloud.saveProgress({
			...progress,
			baseUpdatedAt: solvedDaily ? undefined : latest.cloud?.baseUpdatedAt,
		});
		updateCloudLink(id, (current) => ({
			...current,
			baseUpdatedAt: saved ? updatedAt : current.baseUpdatedAt,
			sending: undefined,
		}));
		if (!saved && latest.status !== "completed") {
			return takeServerBoard(id, sessionId);
		}
		if (latest.status === "completed") {
			await cloud.complete({
				sessionId,
				digits: digitsOf(latest),
				elapsedSeconds: latest.elapsedSeconds,
				solvedOn: latest.daily?.solvedOn,
				// A completed archive board refuses progress. The original solve
				// must carry its own counts even when that write was refused.
				...(latest.daily &&
					latest.daily.solvedOn === latest.daily.date && {
						onDay: {
							expectedSubject: account.userId,
							mistakes: latest.daily.mistakes,
							hints: latest.daily.hints,
						},
					}),
			});
		} else {
			// Nobody plays it on the server between the phone's saves, so its
			// clock stays stopped there; the web resumes it when opened. While
			// the phone plays it, the session runs on: the same puzzle may be
			// played on the web, and pausing would stop that clock. The phone
			// pauses it once it leaves the puzzle (its last write comes after).
			const playingHere = isSudokuSaveOpen(id) && latest.status === "active";
			if (!playingHere) await cloud.setPaused({ sessionId, paused: true });
		}
		markSynced(id, latest.updatedAt);
	}

	/** Sends the days solved as a guest; a failed send keeps them. */
	async function mergeGuestDays() {
		const days = readGuestDays();
		if (Object.keys(days).length === 0) return;
		const solves = guestSolves(days);
		guard();
		// The server refuses another account than this one, so an answer means
		// the days are in it, also when the player switched meanwhile.
		if (solves.length > 0) {
			await cloud.mergeGuestDays({
				expectedSubject: account.userId,
				days: solves,
			});
		}
		// The boards are the account's already (`adoptGuestSaves`).
		clearGuestDays(days, { announce: solves.length > 0 });
	}
	try {
		await mergeGuestDays();
	} catch (error) {
		if (isAccountChange(error)) return;
		onError(error);
	}

	const pending = listSudokuSaves(account.userId)
		.filter(hasUnsentChanges)
		.sort((a, b) => a.updatedAt - b.updatedAt);
	for (const item of pending) {
		try {
			await send(item.id);
		} catch (error) {
			if (isAccountChange(error)) return;
			if (GONE.has(errorCode(error) ?? "")) {
				// The session is gone from the server; the phone's copy makes a
				// new one on the next run rather than losing the puzzle.
				updateCloudLink(item.id, (link) => ({
					...link,
					sessionId: undefined,
					synced: false,
					baseUpdatedAt: undefined,
					sending: undefined,
				}));
			}
			onError(error);
		}
	}
}

/**
 * Runs `run` at most once at a time. A request while it runs queues exactly
 * one more run, so writes made during a run are sent right after it.
 */
export function createSyncRunner(run: () => Promise<void>) {
	let running = false;
	let again = false;
	async function loop() {
		running = true;
		try {
			do {
				again = false;
				await run();
			} while (again);
		} finally {
			running = false;
		}
	}
	return {
		request() {
			if (running) {
				again = true;
				return Promise.resolve();
			}
			return loop();
		},
	};
}
