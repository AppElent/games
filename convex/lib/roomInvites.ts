/**
 * Room invites live only as long as their room (APP-2153): ending a room
 * deletes its invites, dismissed ones too, so the recipient's list reads
 * only invites to rooms that can still be joined.
 */
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Invites one call deletes; a room with more goes on in a scheduled call. */
export const INVITES_DELETED_PER_CALL = 100;

/**
 * How long an invite to a room that never ends (a lobby left open) is kept,
 * dismissed or not.
 */
export const INVITE_RETENTION_MS = 30 * 24 * 60 * 60_000;

/**
 * Deletes a room's invites as it finishes, is cancelled or idles out: those
 * sent by `before` (now, unless a scheduled call carries on), so an
 * invite sent after Play again reopened the room outlives the cleanup of
 * the game before it.
 */
export async function deleteRoomInvites(
	ctx: MutationCtx,
	sessionId: Id<"gameSessions">,
	before = Date.now(),
) {
	const invites = await ctx.db
		.query("roomInvites")
		.withIndex("by_session_to", (q) => q.eq("sessionId", sessionId))
		.filter((q) => q.lte(q.field("_creationTime"), before))
		.take(INVITES_DELETED_PER_CALL);
	for (const invite of invites) await ctx.db.delete(invite._id);
	if (invites.length === INVITES_DELETED_PER_CALL) {
		await ctx.scheduler.runAfter(0, internal.friends.deleteRoomInvites, {
			sessionId,
			before,
		});
	}
}
