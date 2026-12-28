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
 * The most `guestRooms` rows one guest may hold. A new row past it is refused
 * (`requireRowRoom`), so the one-room check reading this many reads them all.
 * The sweep deletes a closed room's row an hour after it closes, so only a
 * script handing rooms to one guest over and over comes near it, and it waits
 * an hour.
 */
export const GUEST_ROWS_MAX = 100;

function guestRows(ctx: ReadCtx, guestId: string) {
	return ctx.db
		.query("guestRooms")
		.withIndex("by_guest_session", (q) => q.eq("guestId", guestId))
		.take(GUEST_ROWS_MAX);
}

/** Refuses another row for a guest already holding `GUEST_ROWS_MAX`. */
async function requireRowRoom(ctx: MutationCtx, guestId: string) {
	if ((await guestRows(ctx, guestId)).length >= GUEST_ROWS_MAX) {
		throw gameError("guestHostingFull");
	}
}

/**
 * The open room of a guest game this guest hosts, other than `except`, with
 * its host seat; null when none. Every way a guest becomes a host tracks the
 * room in `guestRooms`, and a guest holds at most `GUEST_ROWS_MAX` rows, so
 * the guest's rows find it.
 */
export async function findOpenGuestRoom(
	ctx: ReadCtx,
	guestId: string,
	except?: Doc<"gameSessions">["_id"],
) {
	for (const row of await guestRows(ctx, guestId)) {
		if (row.sessionId === except) continue;
		const room = await openRoomOf(ctx, row.sessionId, guestId);
		if (room) return room;
	}
	return findUntrackedRoom(ctx, guestId, except);
}

async function openRoomOf(
	ctx: ReadCtx,
	sessionId: Doc<"gameSessions">["_id"],
	guestId: string,
) {
	const session = await ctx.db.get(sessionId);
	if (
		session?.hostParticipantId &&
		guestsCanHost(session.gameType) &&
		(await isOpenGuestRoomOf(ctx, session, guestId))
	) {
		return { session, hostParticipantId: session.hostParticipantId };
	}
	return null;
}

/**
 * Seats read for a room handed to a guest before guest hosting shipped, newest
 * first: an open room is recent, so older seats never hide one.
 */
const UNTRACKED_SEATS_CHECKED = 500;

/**
 * A room handed to this guest before guest hosting shipped has no row until
 * the `trackHandedGuestRooms` migration reaches it, which runs after the new
 * functions are live; the guest's host seats find it meanwhile. Removed with
 * that migration, once every deployment's run shows it `success`.
 */
async function findUntrackedRoom(
	ctx: ReadCtx,
	guestId: string,
	except?: Doc<"gameSessions">["_id"],
) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_guest", (q) => q.eq("guestId", guestId))
		.order("desc")
		.take(UNTRACKED_SEATS_CHECKED);
	for (const seat of seats) {
		if (seat.userId || seat.sessionId === except) continue;
		const room = await openRoomOf(ctx, seat.sessionId, guestId);
		if (room?.hostParticipantId === seat._id) return room;
	}
	return null;
}

/** Whether `guestRooms` already tracks this guest hosting this room. */
export async function isTracked(
	ctx: ReadCtx,
	guestId: string,
	sessionId: Doc<"gameSessions">["_id"],
) {
	const row = await ctx.db
		.query("guestRooms")
		.withIndex("by_guest_session", (q) =>
			q.eq("guestId", guestId).eq("sessionId", sessionId),
		)
		.first();
	return row !== null;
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
	await requireRowRoom(ctx, guestId);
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
	if (!(await isTracked(ctx, guestId, session._id))) {
		await requireRowRoom(ctx, guestId);
		await ctx.db.insert("guestRooms", {
			guestId,
			sessionId: session._id,
			opened: false,
		});
	}
}
