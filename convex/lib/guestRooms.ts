/**
 * The guest limits (APP-1285, designs/guest-hosting/APP-1285-data-model.md):
 * one open room per guest and a cap on new guest rooms per hour. A guest id
 * never leaves the server.
 */
import {
	GUEST_ROOM_CAP_WINDOW_MS,
	GUEST_ROOMS_PER_HOUR,
} from "@arcadeclub/core/guest-hosting";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { gameError } from "./errors";

type ReadCtx = QueryCtx | MutationCtx;

/** A room still played as a guest's: open, and not claimed by an account. */
export function isOpenGuestRoom(session: Doc<"gameSessions"> | null) {
	return (
		session !== null &&
		(session.status === "lobby" || session.status === "active") &&
		session.hostUserId === undefined
	);
}

/**
 * While the cap is full, when the oldest room of the window leaves it: then a
 * guest may host again. Null while the cap has room.
 */
export async function guestHostingFullUntil(ctx: ReadCtx, now: number) {
	const recent = await ctx.db
		.query("guestRooms")
		.withIndex("by_creation_time", (q) =>
			q.gt("_creationTime", now - GUEST_ROOM_CAP_WINDOW_MS),
		)
		.order("desc")
		.take(GUEST_ROOMS_PER_HOUR);
	const oldest = recent.at(-1);
	if (recent.length < GUEST_ROOMS_PER_HOUR || !oldest) return null;
	// Whole milliseconds: `_creationTime` has fractions, client clocks do not.
	return Math.ceil(oldest._creationTime + GUEST_ROOM_CAP_WINDOW_MS);
}

/** Refuses a guest who already hosts an open room, and any guest at the cap. */
export async function requireGuestRoomAllowed(
	ctx: MutationCtx,
	guestId: string,
	now: number,
) {
	const rooms = await ctx.db
		.query("guestRooms")
		.withIndex("by_guest", (q) => q.eq("guestId", guestId))
		.collect();
	for (const room of rooms) {
		if (isOpenGuestRoom(await ctx.db.get(room.sessionId))) {
			throw gameError("guestRoomOpen");
		}
	}
	if ((await guestHostingFullUntil(ctx, now)) !== null) {
		throw gameError("guestHostingFull");
	}
}
