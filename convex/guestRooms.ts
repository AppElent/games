/**
 * Rooms a guest hosts without an account (APP-1285): whether guests may host
 * right now, and the hourly sweep that closes an idle guest room
 * (designs/guest-hosting/APP-1285-data-model.md).
 */
import {
	GUEST_ROOM_CAP_WINDOW_MS,
	GUEST_ROOM_IDLE_MS,
} from "@arcadeclub/core/guest-hosting";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, query } from "./_generated/server";
import { lastActivityAt, listParticipants } from "./lib/gameSession";
import { guestHostingFullUntil, isOpenGuestRoom } from "./lib/guestRooms";

/** Rows the sweep reads per run; it schedules itself for the rest. */
export const EXPIRE_BATCH = 100;

/**
 * Whether a guest may host now: `fullUntil` is null while they may, else the
 * time they may again. The client compares it with its own clock, so the
 * landing page opens again on time without this query rerunning.
 */
export const hosting = query({
	args: {},
	returns: v.object({ fullUntil: v.union(v.number(), v.null()) }),
	handler: async (ctx) => ({
		fullUntil: await guestHostingFullUntil(ctx, Date.now()),
	}),
});

/**
 * Closes a guest room nobody has played in for `GUEST_ROOM_IDLE_MS`, and
 * deletes the rows of rooms that stopped being a guest's (finished, cancelled
 * or claimed by an account) once the cap no longer counts them.
 */
export const expire = internalMutation({
	args: { after: v.optional(v.number()) },
	handler: async (ctx, { after }) => {
		const now = Date.now();
		const rows = await ctx.db
			.query("guestRooms")
			.withIndex("by_creation_time", (q) => q.gt("_creationTime", after ?? 0))
			.take(EXPIRE_BATCH);
		for (const row of rows) {
			const session = await ctx.db.get(row.sessionId);
			if (!session) {
				await ctx.db.delete(row._id);
				continue;
			}
			if (!isOpenGuestRoom(session)) {
				if (now - row._creationTime >= GUEST_ROOM_CAP_WINDOW_MS) {
					await ctx.db.delete(row._id);
				}
				continue;
			}
			const seats = await listParticipants(ctx, session._id);
			const last = await lastActivityAt(ctx, session, seats);
			if (now - last >= GUEST_ROOM_IDLE_MS) {
				// Cancelled, the room refuses joins and starts, leaves every
				// Continue list and never counts as a played game.
				await ctx.db.patch(session._id, {
					status: "cancelled",
					endedAt: now,
					completedReason: "abandoned",
				});
			}
		}
		const last = rows.at(-1);
		if (rows.length === EXPIRE_BATCH && last) {
			await ctx.scheduler.runAfter(0, internal.guestRooms.expire, {
				after: last._creationTime,
			});
		}
	},
});
