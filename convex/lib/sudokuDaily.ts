import {
	addDays,
	DAILY_ARCHIVE_DAYS,
	type DailySolve,
	dailyPuzzle,
	streakAfter,
	takesSolve,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/** The player's row for one date, if they started or merged it. */
export async function dailyRow(
	ctx: QueryCtx | MutationCtx,
	userId: string,
	date: string,
) {
	return await ctx.db
		.query("sudokuDailyResults")
		.withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
		.unique();
}

/** The daily a session holds the board of, if it is one. */
export async function dailyOfSession(
	ctx: QueryCtx | MutationCtx,
	sessionId: Id<"gameSessions">,
) {
	return await ctx.db
		.query("sudokuDailyResults")
		.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
		.unique();
}

/**
 * Whether a puzzle is one of the dailies a board can still be open on: the
 * archive and tomorrow, which the earliest time zone already plays.
 */
export function isOpenDailyPuzzle(givens: string, now: number) {
	const tomorrow = addDays(utcDailyDate(now), 1);
	for (let back = 0; back <= DAILY_ARCHIVE_DAYS + 1; back += 1) {
		if (dailyPuzzle(addDays(tomorrow, -back))?.givens === givens) return true;
	}
	return false;
}

/**
 * Recomputes `streak` after the solves on `from` through `through` changed:
 * from the first of them forward, until the run past the last one ends.
 */
export async function restreak(
	ctx: MutationCtx,
	userId: string,
	from: string,
	through: string,
) {
	let previous: Pick<
		Doc<"sudokuDailyResults">,
		"date" | "counted" | "streak"
	> | null = await dailyRow(ctx, userId, addDays(from, -1));
	const rows = ctx.db
		.query("sudokuDailyResults")
		.withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", from));
	for await (const row of rows) {
		const consecutive = previous?.date === addDays(row.date, -1);
		if (row.date > through && !(consecutive && previous?.counted)) break;
		const streak = row.counted
			? streakAfter(consecutive ? previous : null)
			: undefined;
		if (streak !== row.streak) {
			await ctx.db.patch(row._id, { streak });
		}
		previous = { date: row.date, counted: row.counted, streak };
	}
}

/** A completed session stays finished even when an earlier solve wins the day. */
export async function recordDailySolve(
	ctx: MutationCtx,
	state: Doc<"sudokuStates">,
	{
		solvedOn,
		seconds,
		now,
		onDay,
	}: {
		solvedOn: string | undefined;
		seconds: number;
		now: number;
		onDay?: { userId: string; mistakes: number; hints: number };
	},
) {
	let row = await dailyOfSession(ctx, state.sessionId);
	let userId: string;
	let date: string;
	if (row) {
		userId = row.userId;
		date = row.date;
	} else {
		// Past the archive the phone uploads an ordinary completed board.
		// The phone can cross midnight first, so don't recheck archive age.
		// Only credit an explicit solve matching that day's Classic puzzle.
		if (
			!onDay ||
			!solvedOn ||
			solvedOn > addDays(utcDailyDate(now), 1) ||
			(state.variant ?? "classic") !== "classic" ||
			dailyPuzzle(solvedOn)?.givens !== state.givens
		) {
			return;
		}
		userId = onDay.userId;
		date = solvedOn;
		row = await dailyRow(ctx, userId, date);
	}
	// Older builds may omit the local date or send counts only on the board.
	const counted = (solvedOn ?? utcDailyDate(now)) === date;
	if (!takesSolve(row, { counted })) return;
	await storeSolve(
		ctx,
		userId,
		row,
		{
			date,
			solvedAt: now,
			seconds,
			mistakes: onDay?.mistakes ?? state.mistakes ?? 0,
			hints: onDay?.hints ?? state.hints ?? 0,
			counted,
			mergedAt: undefined,
		},
		now,
	);
	if (counted) await restreak(ctx, userId, date, date);
}

/** Store a winning solve without replacing an existing session link. */
export async function storeSolve(
	ctx: MutationCtx,
	userId: string,
	row: Doc<"sudokuDailyResults"> | null,
	{ date, ...solve }: DailySolve & { mergedAt?: number },
	now: number,
) {
	const merged = { ...solve, updatedAt: now };
	if (row) {
		await ctx.db.patch(row._id, merged);
		return;
	}
	await ctx.db.insert("sudokuDailyResults", {
		userId,
		date,
		startedAt: now,
		...merged,
	});
}
