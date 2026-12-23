import { MAX_FOLDED_RUNNING_SECONDS } from "@arcadeclub/core/elapsed";
import { digitsFromString } from "@arcadeclub/core/puzzle";
import { MAX_TITLE_LENGTH, trimToLength } from "@arcadeclub/core/sessions";
import {
	FULL_MASK,
	MAX_LOCAL_PUZZLES,
	type SudokuVariant,
} from "@arcadeclub/core/sudoku";
import { effectiveGrid } from "@arcadeclub/core/sudoku-board";
import { dailyPuzzle, isCount } from "@arcadeclub/core/sudoku-daily";
import {
	isVariantGridString,
	SUDOKU_VARIANT_RULES,
	type VariantShape,
} from "@arcadeclub/core/sudoku-variants";
import { type ObjectType, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { requireExpectedUserId } from "./lib/auth";
import { gameError, rules } from "./lib/errors";
import {
	findGameState,
	finishSession,
	isCaller,
	loadGame,
	loadSession,
	startSession,
} from "./lib/gameSession";
import {
	createdSession,
	createdSessionValidator,
	hostedSessionArgs,
	hostGame,
} from "./lib/hostedSession";
import { dailyOfSession, recordDailySolve } from "./lib/sudokuDaily";
import {
	sessionStatusValidator,
	sudokuCageValidator,
	sudokuDifficultyValidator,
	sudokuSourceValidator,
	sudokuVariantValidator,
} from "./schema";

type Puzzle = VariantShape & { variant?: SudokuVariant };

/** The grid format a stored puzzle checks its strings against. */
function gridOf(puzzle: Puzzle) {
	const variant = puzzle.variant ?? "classic";
	const cells = rules(() => SUDOKU_VARIANT_RULES[variant].cells(puzzle));
	return {
		variant,
		cells,
		assert(value: string) {
			if (!isVariantGridString(variant, puzzle, value)) {
				throw gameError("invalidPuzzleData");
			}
		},
	};
}

function assertMaskArray(values: number[], cells: number) {
	if (
		values.length !== cells ||
		values.some(
			(mask) => !Number.isInteger(mask) || mask < 0 || mask > FULL_MASK,
		)
	) {
		throw gameError("invalidPuzzleData");
	}
}

/** `v.number()` also takes NaN and Infinity, which would stay on the board. */
function assertCounts(...values: (number | undefined)[]) {
	if (values.some((value) => value !== undefined && !isCount(value))) {
		throw gameError("invalidPuzzleData");
	}
}

function mergedGrid(givens: string, digits: string) {
	return effectiveGrid({
		givens: digitsFromString(givens),
		digits: digitsFromString(digits),
	});
}

/** A longer running time is a board that was left open, as the clients read it. */
function foldElapsed(
	state: {
		elapsedSeconds: number;
		lastResumedAt?: number;
	},
	maxSeconds = MAX_FOLDED_RUNNING_SECONDS,
) {
	if (!state.lastResumedAt) {
		return state.elapsedSeconds;
	}
	return (
		state.elapsedSeconds +
		Math.min(
			maxSeconds,
			Math.max(0, Math.round((Date.now() - state.lastResumedAt) / 1000)),
		)
	);
}

/**
 * The most one `keepClock` folds: two of the web's one-minute heartbeats. A
 * longer gap is a tab that was not running (a laptop asleep), not play.
 */
const KEEP_CLOCK_MAX_FOLD_SECONDS = 120;

const puzzleArgs = {
	source: sudokuSourceValidator,
	difficulty: v.optional(sudokuDifficultyValidator),
	variant: v.optional(sudokuVariantValidator),
	cages: v.optional(v.array(sudokuCageValidator)),
	size: v.optional(v.number()),
	givens: v.string(),
	digits: v.optional(v.string()),
	solution: v.optional(v.string()),
	cornerNotes: v.optional(v.array(v.number())),
	centerNotes: v.optional(v.array(v.number())),
	autoCleanup: v.optional(v.boolean()),
};

/**
 * What every read of and write to a puzzle takes: the session, and the guest
 * id that proves a guest's puzzle. A signed-in host's account is their proof.
 */
const puzzleCallArgs = {
	sessionId: v.id("gameSessions"),
	guestId: v.optional(v.string()),
};

/**
 * Whether the caller is a puzzle's host: signed in as the host's account, or,
 * for a puzzle a guest started, holding that guest's id. Reads and writes
 * both ask this, so a puzzle is its host's alone.
 */
async function isPuzzleHost(
	ctx: QueryCtx | MutationCtx,
	session: Doc<"gameSessions">,
	guestId: string | undefined,
) {
	const host = session.hostParticipantId
		? await ctx.db.get(session.hostParticipantId)
		: null;
	if (!host) {
		return false;
	}
	return await isCaller(ctx, host, guestId);
}

/** Anyone but the puzzle's host gets `hostOnly`, whatever its status. */
async function requirePuzzleHost(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	guestId: string | undefined,
) {
	if (!(await isPuzzleHost(ctx, session, guestId))) {
		throw gameError("hostOnly");
	}
}

/** A puzzle has no lobby, so storing it starts its session. */
export async function insertPuzzle(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
	puzzle: ObjectType<typeof puzzleArgs>,
	guestDaily?: string,
) {
	const grid = gridOf(puzzle);
	const { variant, cells } = grid;
	grid.assert(puzzle.givens);
	const digits = puzzle.digits ?? "0".repeat(cells);
	grid.assert(digits);
	if (puzzle.solution) {
		grid.assert(puzzle.solution);
	}
	const variantRules = SUDOKU_VARIANT_RULES[variant];
	const merged = mergedGrid(puzzle.givens, digits);
	if (variantRules.conflicts(merged, puzzle).size > 0) {
		throw gameError("puzzleConflictingDigits");
	}
	const { solution } = puzzle;
	rules(() =>
		variantRules.validate(
			puzzle,
			solution ? digitsFromString(solution) : undefined,
		),
	);
	const cornerNotes = puzzle.cornerNotes ?? new Array(cells).fill(0);
	const centerNotes = puzzle.centerNotes ?? new Array(cells).fill(0);
	assertMaskArray(cornerNotes, cells);
	assertMaskArray(centerNotes, cells);

	const now = Date.now();
	await ctx.db.insert("sudokuStates", {
		sessionId: session._id,
		difficulty: puzzle.difficulty,
		source: puzzle.source,
		status: "active",
		variant: puzzle.variant,
		...variantRules.stored(puzzle),
		givens: puzzle.givens,
		...(guestDaily && { guestDaily }),
		digits,
		solution: puzzle.solution,
		cornerNotes,
		centerNotes,
		colors: new Array(cells).fill(0),
		autoCleanup: puzzle.autoCleanup ?? false,
		elapsedSeconds: 0,
		lastResumedAt: now,
		createdAt: now,
		updatedAt: now,
	});
	await startSession(ctx, session, now);
	return { updatedAt: now };
}

export const create = mutation({
	args: {
		...hostedSessionArgs,
		...puzzleArgs,
		// A guest's daily: its date, which must hold these givens. An
		// account's daily starts with `sudokuDaily.start` instead.
		guestDaily: v.optional(v.string()),
	},
	// `updatedAt` is the first `baseUpdatedAt` for `saveProgress`.
	returns: createdSessionValidator.extend({ updatedAt: v.number() }),
	handler: async (ctx, { guestDaily, ...args }) => {
		if (
			guestDaily !== undefined &&
			dailyPuzzle(guestDaily)?.givens !== args.givens
		) {
			throw gameError("invalidPuzzleData");
		}
		const hosted = await hostGame(ctx, "sudoku", args);
		const { updatedAt } = await insertPuzzle(
			ctx,
			hosted.session,
			args,
			guestDaily,
		);
		return { ...createdSession(hosted), updatedAt };
	},
});

/**
 * A puzzle as its host sees it; null for anyone else, as for a puzzle that
 * does not exist. The solution and the participants never leave the server.
 * `daily` is the date of the account's daily this board belongs to; a guest's
 * device knows its own.
 */
export const getBundle = query({
	args: puzzleCallArgs,
	handler: async (ctx, args) => {
		const session = await ctx.db.get(args.sessionId);
		if (
			session?.gameType !== "sudoku" ||
			!(await isPuzzleHost(ctx, session, args.guestId))
		) {
			return null;
		}
		const state = await findGameState(ctx, "sudoku", session._id);
		if (!state) {
			return null;
		}
		const { solution: _solution, ...safeState } = state;
		const daily = await dailyOfSession(ctx, session._id);
		return {
			session: {
				_id: session._id,
				title: session.title,
				status: session.status,
			},
			state: safeState,
			daily: daily?.date,
		};
	},
});

/**
 * Which of the puzzles a browser remembers are the caller's to resume, without
 * their boards. Any other id is left out, as if it did not exist.
 */
export const ownSessions = query({
	args: {
		// Strings, not ids: a browser's stored list may hold anything.
		sessionIds: v.array(v.string()),
		guestId: v.optional(v.string()),
	},
	returns: v.array(
		v.object({
			_id: v.id("gameSessions"),
			_creationTime: v.number(),
			gameType: v.literal("sudoku"),
			status: sessionStatusValidator,
			title: v.string(),
		}),
	),
	handler: async (ctx, { sessionIds, guestId }) => {
		const own = [];
		for (const stored of new Set(sessionIds.slice(0, MAX_LOCAL_PUZZLES))) {
			const id = ctx.db.normalizeId("gameSessions", stored);
			const session = id && (await ctx.db.get(id));
			if (
				session?.gameType === "sudoku" &&
				(await isPuzzleHost(ctx, session, guestId))
			) {
				const { _id, _creationTime, status, title } = session;
				own.push({
					_id,
					_creationTime,
					gameType: "sudoku" as const,
					status,
					title,
				});
			}
		}
		return own;
	},
});

function higherCount(stored: number | undefined, sent: number | undefined) {
	return sent === undefined ? stored : Math.max(stored ?? 0, sent);
}

type BoardFields = Pick<
	Doc<"sudokuStates">,
	"digits" | "cornerNotes" | "centerNotes" | "colors"
>;

function sameBoard(a: BoardFields, b: BoardFields) {
	const sameMasks = (x: number[], y: number[]) =>
		x.length === y.length && x.every((mask, cell) => mask === y[cell]);
	return (
		a.digits === b.digits &&
		sameMasks(a.cornerNotes, b.cornerNotes) &&
		sameMasks(a.centerNotes, b.centerNotes) &&
		sameMasks(a.colors, b.colors)
	);
}

/**
 * Stores the caller's board. `updatedAt` is the board's version: it moves
 * when the board does, not when only the clock or the pause state changes.
 *
 * `baseUpdatedAt` is the version the caller's board builds on. When the
 * stored board is newer and differs, nothing is written and `saved` is false:
 * the caller takes the stored board instead (`getBundle`). Installed phone
 * builds and open tabs from before the argument send none and are not
 * checked. A completed puzzle also answers `saved: false`. A versioned save
 * may advance the clock but never turn it back, even when the board changes.
 *
 * `mistakes` and `hints` are a daily board's counts so far; they only go up,
 * so a device that counted less never lowers them.
 */
export const saveProgress = mutation({
	args: {
		...puzzleCallArgs,
		baseUpdatedAt: v.optional(v.number()),
		countsOnly: v.optional(v.boolean()),
		digits: v.string(),
		cornerNotes: v.array(v.number()),
		centerNotes: v.array(v.number()),
		colors: v.array(v.number()),
		elapsedSeconds: v.number(),
		autoCleanup: v.optional(v.boolean()),
		mistakes: v.optional(v.number()),
		hints: v.optional(v.number()),
	},
	returns: v.object({ saved: v.boolean(), updatedAt: v.number() }),
	handler: async (ctx, args) => {
		const { session, state } = await loadGame(ctx, "sudoku", args.sessionId);
		await requirePuzzleHost(ctx, session, args.guestId);
		if (state.status === "completed") {
			return { saved: false, updatedAt: state.updatedAt };
		}
		const grid = gridOf(state);
		grid.assert(args.digits);
		assertMaskArray(args.cornerNotes, grid.cells);
		assertMaskArray(args.centerNotes, grid.cells);
		assertMaskArray(args.colors, grid.cells);
		assertCounts(args.elapsedSeconds, args.mistakes, args.hints);
		const changed = !sameBoard(args, state);
		const stale =
			args.baseUpdatedAt !== undefined && state.updatedAt > args.baseUpdatedAt;
		if (changed && (stale || args.countsOnly)) {
			return { saved: false, updatedAt: state.updatedAt };
		}
		const counts = {
			mistakes: higherCount(state.mistakes, args.mistakes),
			hints: higherCount(state.hints, args.hints),
		};
		// A reloaded guest has no clock for the account's ongoing play.
		// Leave both elapsedSeconds and lastResumedAt exactly as they are.
		if (args.countsOnly) {
			await ctx.db.patch(state._id, counts);
			return { saved: true, updatedAt: state.updatedAt };
		}
		// A current version can carry a slower guest tab's clock, or a phone's
		// delayed pause. Keep time already saved, but don't count network delay
		// as play. Only a stale version missed play on a newer board.
		let elapsedSeconds = args.elapsedSeconds;
		if (args.baseUpdatedAt !== undefined) {
			const stored = stale ? foldElapsed(state) : state.elapsedSeconds;
			elapsedSeconds = Math.max(elapsedSeconds, stored);
		}
		// Strictly later, so two saves in one millisecond stay two versions.
		const updatedAt = changed
			? Math.max(Date.now(), state.updatedAt + 1)
			: state.updatedAt;
		await ctx.db.patch(state._id, {
			digits: args.digits,
			cornerNotes: args.cornerNotes,
			centerNotes: args.centerNotes,
			colors: args.colors,
			elapsedSeconds,
			lastResumedAt: state.status === "active" ? Date.now() : undefined,
			autoCleanup: args.autoCleanup ?? state.autoCleanup,
			...counts,
			updatedAt,
		});
		return { saved: true, updatedAt };
	},
});

/** Leaves `updatedAt` alone: the board does not change. */
export const setPaused = mutation({
	args: {
		...puzzleCallArgs,
		paused: v.boolean(),
		elapsedSeconds: v.optional(v.number()),
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		const { session, state } = await loadGame(ctx, "sudoku", args.sessionId);
		await requirePuzzleHost(ctx, session, args.guestId);
		if (state.status === "completed") {
			return null;
		}
		if (args.paused) {
			assertCounts(args.elapsedSeconds);
			await ctx.db.patch(state._id, {
				status: "paused",
				elapsedSeconds:
					args.elapsedSeconds === undefined
						? foldElapsed(state)
						: Math.max(state.elapsedSeconds, args.elapsedSeconds),
				lastResumedAt: undefined,
			});
		} else {
			await ctx.db.patch(state._id, {
				status: "active",
				lastResumedAt: Date.now(),
			});
		}
		return null;
	},
});

/**
 * A same-board save can reset lastResumedAt between web heartbeats. The
 * tab reports its total, so overlapping play counts once and a queued
 * heartbeat adds no network delay. Older tabs still use the bounded fold.
 * A phone may have paused the board meanwhile. Keep the time without
 * restarting it or changing its version.
 */
export const keepClock = mutation({
	args: { ...puzzleCallArgs, elapsedSeconds: v.optional(v.number()) },
	returns: v.null(),
	handler: async (ctx, args) => {
		const { session, state } = await loadGame(ctx, "sudoku", args.sessionId);
		await requirePuzzleHost(ctx, session, args.guestId);
		if (state.status === "completed") return null;
		assertCounts(args.elapsedSeconds);
		if (state.status === "paused") {
			if (
				args.elapsedSeconds !== undefined &&
				args.elapsedSeconds > state.elapsedSeconds
			) {
				await ctx.db.patch(state._id, { elapsedSeconds: args.elapsedSeconds });
			}
			return null;
		}
		await ctx.db.patch(state._id, {
			elapsedSeconds:
				args.elapsedSeconds === undefined
					? foldElapsed(state, KEEP_CLOCK_MAX_FOLD_SECONDS)
					: Math.max(state.elapsedSeconds, args.elapsedSeconds),
			lastResumedAt: Date.now(),
		});
		return null;
	},
});

/**
 * Finishes a solved puzzle. `solvedOn` is the player's local date at the
 * solve, which decides whether a daily counts for the streak.
 */
export const complete = mutation({
	args: {
		...puzzleCallArgs,
		digits: v.string(),
		elapsedSeconds: v.number(),
		solvedOn: v.optional(v.string()),
		onDay: v.optional(
			v.object({
				expectedSubject: v.string(),
				mistakes: v.number(),
				hints: v.number(),
			}),
		),
	},
	handler: async (ctx, args) => {
		const { session, state } = await loadGame(ctx, "sudoku", args.sessionId);
		await requirePuzzleHost(ctx, session, args.guestId);
		if (state.status === "completed" && !args.onDay) {
			return { completed: true };
		}
		const grid = gridOf(state);
		grid.assert(args.digits);
		assertCounts(args.elapsedSeconds, args.onDay?.mistakes, args.onDay?.hints);
		if (
			!SUDOKU_VARIANT_RULES[grid.variant].solved(
				mergedGrid(state.givens, args.digits),
				state,
			)
		) {
			throw gameError("gridNotSolved");
		}
		const now = Date.now();
		if (state.status !== "completed") {
			await finishSession(
				ctx,
				state,
				{
					status: "completed",
					digits: args.digits,
					elapsedSeconds: args.elapsedSeconds,
					lastResumedAt: undefined,
					updatedAt: Math.max(now, state.updatedAt + 1),
				},
				{ now, winners: [] },
			);
		}
		await recordDailySolve(ctx, state, {
			onDay: args.onDay && {
				userId: await requireExpectedUserId(ctx, args.onDay.expectedSubject),
				mistakes: args.onDay.mistakes,
				hints: args.onDay.hints,
			},
			solvedOn: args.solvedOn,
			seconds: args.elapsedSeconds,
			now,
		});
		return { completed: true };
	},
});

export const rename = mutation({
	args: {
		...puzzleCallArgs,
		title: v.string(),
	},
	handler: async (ctx, args) => {
		const session = await loadSession(
			ctx,
			"sudoku",
			args.sessionId,
			"sessionNotFound",
		);
		await requirePuzzleHost(ctx, session, args.guestId);
		const title = trimToLength(args.title, MAX_TITLE_LENGTH);
		if (!title) {
			throw gameError("titleEmpty");
		}
		await ctx.db.patch(args.sessionId, { title });
	},
});
