/**
 * The record recent players read (APP-2153): when a game finishes, one
 * `playedGames` row per account that played it, with the seats that played
 * and the finish time. Reading by finish time finds the latest game however
 * many seats were taken since, and Play again, which reopens the session,
 * leaves the record of the game it finished alone.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { playedSeats } from "../profile";

/**
 * Records a finished session for each account that played it. Only a game
 * at least two accounts played has anyone to list, so solo games and games
 * with guests alone write nothing. Finishing the same session again (a
 * rematch) moves each player's row to the new finish; a player who sat the
 * rematch out keeps the earlier one. Safe to run twice.
 */
export async function recordPlayedGame(
	ctx: MutationCtx,
	sessionId: Id<"gameSessions">,
) {
	const session = await ctx.db.get(sessionId);
	if (session?.status !== "completed" || session.endedAt === undefined) return;
	const played = await playedSeats(ctx, session);
	const accounts = new Map<string, Id<"sessionParticipants">>();
	for (const seat of played) {
		if (seat.userId && !accounts.has(seat.userId))
			accounts.set(seat.userId, seat._id);
	}
	if (accounts.size < 2) return;
	const players = played.map((seat) => seat._id);
	const existing = await ctx.db
		.query("playedGames")
		.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
		.collect();
	const rows = new Map(existing.map((row) => [row.userId, row]));
	for (const [userId, seatId] of accounts) {
		const fields = {
			userId,
			sessionId,
			seatId,
			players,
			endedAt: session.endedAt,
		};
		const row = rows.get(userId);
		if (row) await ctx.db.replace(row._id, fields);
		else await ctx.db.insert("playedGames", fields);
	}
}
