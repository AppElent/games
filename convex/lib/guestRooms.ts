/**
 * The guest limits (APP-1285, designs/guest-hosting/APP-1285-data-model.md):
 * one open room per guest and a cap on new guest rooms per hour. A guest id
 * never leaves the server.
 */
import { guestsCanHost } from "@arcadeclub/core/games";
import {
	GUEST_ROOM_CAP_WINDOW_MS,
	GUEST_ROOMS_PER_HOUR,
} from "@arcadeclub/core/guest-hosting";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { gameError } from "./errors";

type ReadCtx = QueryCtx | MutationCtx;

function isOpen(session: Doc<"gameSessions">) {
	return session.status === "lobby" || session.status === "active";
}

/**
 * The guest id of whoever hosts the session now, when that is a guest and
 * not an account: the host seat, not the creator, so handing over hosting or
 * signing in moves the limits with it.
 */
export async function guestHostOf(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
): Promise<string | undefined> {
	if (!session.hostParticipantId) return undefined;
	const host = await ctx.db.get(session.hostParticipantId);
	return host && !host.userId ? host.guestId : undefined;
}

/** Whether this guest hosts this session, open, right now. */
export async function isOpenGuestRoomOf(
	ctx: ReadCtx,
	session: Doc<"gameSessions"> | null,
	guestId: string,
) {
	return (
		session !== null &&
		isOpen(session) &&
		(await guestHostOf(ctx, session)) === guestId
	);
}

/**
 * While the cap is full, when the oldest room of the window leaves it: then a
 * guest may host again. Null while the cap has room.
 */
export async function guestHostingFullUntil(ctx: ReadCtx, now: number) {
	const recent = await ctx.db
		.query("guestRooms")
		.withIndex("by_opened", (q) =>
			q.eq("opened", true).gt("_creationTime", now - GUEST_ROOM_CAP_WINDOW_MS),
		)
		.order("desc")
		.take(GUEST_ROOMS_PER_HOUR);
	const oldest = recent.at(-1);
	if (recent.length < GUEST_ROOMS_PER_HOUR || !oldest) return null;
	// Whole milliseconds: `_creationTime` has fractions, client clocks do not.
	return Math.ceil(oldest._creationTime + GUEST_ROOM_CAP_WINDOW_MS);
}

/**
 * Seats of a guest read for the one-room check, newest first. An open room
 * is recent, so older seats never hide one; the bound keeps the read small.
 */
export const GUEST_SEATS_CHECKED = 500;

/**
 * The open room of a guest game this guest hosts, other than `except`; null
 * when none. It reads the guest's host seats, not `guestRooms`, so a room
 * handed to the guest before guest hosting shipped counts too.
 */
export async function findOpenGuestRoom(
	ctx: ReadCtx,
	guestId: string,
	except?: Doc<"gameSessions">["_id"],
) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_guest", (q) => q.eq("guestId", guestId))
		.order("desc")
		.take(GUEST_SEATS_CHECKED);
	for (const seat of seats) {
		if (seat.userId || seat.sessionId === except) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (
			session &&
			isOpen(session) &&
			session.hostParticipantId === seat._id &&
			guestsCanHost(session.gameType)
		) {
			return { session, seat };
		}
	}
	return null;
}

/** Refuses a guest who already hosts an open room other than `except`. */
async function requireNoOtherOpenRoom(
	ctx: MutationCtx,
	guestId: string,
	except?: Doc<"gameSessions">["_id"],
) {
	if (await findOpenGuestRoom(ctx, guestId, except)) {
		throw gameError("guestRoomOpen");
	}
}

/** Refuses a guest who already hosts an open room, and any guest at the cap. */
export async function requireGuestRoomAllowed(
	ctx: MutationCtx,
	guestId: string,
	now: number,
) {
	await requireNoOtherOpenRoom(ctx, guestId);
	if ((await guestHostingFullUntil(ctx, now)) !== null) {
		throw gameError("guestHostingFull");
	}
}

/**
 * After hosting moved to a guest, or a finished guest room reopened for Play
 * again: the room is that guest's one open room, and tracked again so it
 * idles out. The room is not new, so the hourly cap neither refuses nor
 * counts it. Nothing for an account host, or a game guests never host.
 */
export async function trackGuestHost(
	ctx: MutationCtx,
	session: Doc<"gameSessions">,
) {
	if (!guestsCanHost(session.gameType)) return;
	const guestId = await guestHostOf(ctx, session);
	if (guestId === undefined) return;
	await requireNoOtherOpenRoom(ctx, guestId, session._id);
	const rows = await ctx.db
		.query("guestRooms")
		.withIndex("by_guest", (q) => q.eq("guestId", guestId))
		.collect();
	if (!rows.some((row) => row.sessionId === session._id)) {
		await ctx.db.insert("guestRooms", {
			guestId,
			sessionId: session._id,
			opened: false,
		});
	}
}
