import {
	addDays,
	type DailySolve,
	streakAfter,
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

/**
 * Records the solve of a daily's session; any other session has no daily row.
 * The first solve stands, so a day already solved is left as it is.
 */
export async function recordDailySolve(
	ctx: MutationCtx,
	state: Pick<Doc<"sudokuStates">, "sessionId" | "mistakes" | "hints">,
	solve: { solvedOn: string | undefined; seconds: number; now: number },
) {
	const row = await dailyOfSession(ctx, state.sessionId);
	if (!row || row.solvedAt !== undefined) return;
	// An installed build from before dailies can finish one from its list. It
	// sends no date, and the server's is the closest there is.
	const solvedOn = solve.solvedOn ?? utcDailyDate(solve.now);
	const counted = solvedOn === row.date;
	await ctx.db.patch(row._id, {
		solvedAt: solve.now,
		seconds: solve.seconds,
		mistakes: state.mistakes ?? 0,
		hints: state.hints ?? 0,
		counted,
		updatedAt: solve.now,
	});
	if (counted) await restreak(ctx, row.userId, row.date, row.date);
}

/** Stores a guest's solve on its date's row. */
export async function mergeSolve(
	ctx: MutationCtx,
	userId: string,
	row: Doc<"sudokuDailyResults"> | null,
	{ date, ...solve }: DailySolve,
	now: number,
) {
	const merged = { ...solve, mergedAt: now, updatedAt: now };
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
