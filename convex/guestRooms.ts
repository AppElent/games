/**
 * Rooms a guest hosts without an account (APP-1285): whether guests may host
 * right now, and the hourly sweep that closes an idle guest room
 * (designs/guest-hosting/APP-1285-data-model.md).
 */

import { GAME_TYPES, guestsCanHost } from "@arcadeclub/core/games";
import {
	GUEST_ROOM_CAP_WINDOW_MS,
	GUEST_ROOM_IDLE_MS,
} from "@arcadeclub/core/guest-hosting";
import { isUnguessableGuestId } from "@arcadeclub/core/sessions";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, query } from "./_generated/server";
import { lastActivityAt } from "./lib/gameSession";
import {
	findOpenGuestRoom,
	guestHostingFullUntil,
	guestHostOf,
	isOpenGuestRoomOf,
} from "./lib/guestRooms";
import { literals } from "./lib/validators";

/** Rooms the sweep reads per run; it schedules itself for the rest. */
export const EXPIRE_BATCH = 10;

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
 * The open room this guest hosts, so a guest refused a second room
 * (`guestRoomOpen`) can go back to it (APP-2218). Null for anyone else: the
 * guest id is the proof, as for the seat itself.
 */
export const openRoom = query({
	args: { guestId: v.string() },
	returns: v.union(
		v.null(),
		v.object({
			sessionId: v.id("gameSessions"),
			participantId: v.id("sessionParticipants"),
			gameType: literals(GAME_TYPES),
		}),
	),
	handler: async (ctx, { guestId }) => {
		if (!isUnguessableGuestId(guestId)) return null;
		const room = await findOpenGuestRoom(ctx, guestId);
		return room
			? {
					sessionId: room.session._id,
					participantId: room.seat._id,
					gameType: room.session.gameType,
				}
			: null;
	},
});

/** Sessions the one-off `trackHandedRooms` reads per page. */
export const TRACK_BATCH = 100;

/**
 * One-off (APP-2218): tracks every open room of a guest game whose host seat
 * is a guest's but has no `guestRooms` row, such as a Music Timeline room
 * handed to a guest before guest hosting shipped, so the sweep closes it
 * after six idle hours. Not counted toward the cap. Pages through every
 * session and schedules the next page; safe to run again. Run it once on
 * each deployment from the Convex dashboard; delete it once it has run on
 * production.
 */
export const trackHandedRooms = internalMutation({
	args: { paginationOpts: v.optional(paginationOptsValidator) },
	returns: v.object({ tracked: v.number(), done: v.boolean() }),
	handler: async (ctx, { paginationOpts }) => {
		const page = await ctx.db
			.query("gameSessions")
			.paginate(paginationOpts ?? { cursor: null, numItems: TRACK_BATCH });
		if (!page.isDone) {
			await ctx.scheduler.runAfter(0, internal.guestRooms.trackHandedRooms, {
				paginationOpts: {
					cursor: page.continueCursor,
					numItems: TRACK_BATCH,
				},
			});
		}
		let tracked = 0;
		for (const session of page.page) {
			if (
				!guestsCanHost(session.gameType) ||
				(session.status !== "lobby" && session.status !== "active")
			) {
				continue;
			}
			const guestId = await guestHostOf(ctx, session);
			if (guestId === undefined) continue;
			const rows = await ctx.db
				.query("guestRooms")
				.withIndex("by_guest", (q) => q.eq("guestId", guestId))
				.collect();
			if (rows.some((row) => row.sessionId === session._id)) continue;
			await ctx.db.insert("guestRooms", {
				guestId,
				sessionId: session._id,
				opened: false,
			});
			tracked += 1;
		}
		if (tracked > 0) {
			console.log(`trackHandedRooms: tracked ${tracked} guest rooms`);
		}
		return { tracked, done: page.isDone };
	},
});

/**
 * Closes a guest room nobody has played in for `GUEST_ROOM_IDLE_MS`, and
 * deletes the rows of rooms that stopped being their guest's (finished,
 * cancelled, deleted, claimed or handed over) once the cap no longer counts
 * them.
 */
export const expire = internalMutation({
	args: { after: v.optional(v.number()) },
	handler: async (ctx, { after }) => {
		const now = Date.now();
		const rows = await ctx.db
			.query("guestRooms")
			.withIndex("by_creation_time", (q) => q.gt("_creationTime", after ?? 0))
			.take(EXPIRE_BATCH);
		const last = rows.at(-1);
		if (rows.length === EXPIRE_BATCH && last) {
			await ctx.scheduler.runAfter(0, internal.guestRooms.expire, {
				after: last._creationTime,
			});
		}
		for (const row of rows) {
			const session = await ctx.db.get(row.sessionId);
			if (!session || !(await isOpenGuestRoomOf(ctx, session, row.guestId))) {
				if (now - row._creationTime >= GUEST_ROOM_CAP_WINDOW_MS) {
					await ctx.db.delete(row._id);
				}
				continue;
			}
			// The seat seen last is the only one that can be the latest sign
			// of play, however crowded the room.
			const latest = await ctx.db
				.query("sessionParticipants")
				.withIndex("by_session_last_seen", (q) =>
					q.eq("sessionId", session._id),
				)
				.order("desc")
				.first();
			const lastActive = await lastActivityAt(
				ctx,
				session,
				latest ? [latest] : [],
			);
			if (now - lastActive >= GUEST_ROOM_IDLE_MS) {
				// Cancelled, the room refuses joins, starts and moves, leaves
				// every Continue list and never counts as a played game.
				await ctx.db.patch(session._id, {
					status: "cancelled",
					endedAt: now,
					completedReason: "abandoned",
				});
			}
		}
	},
});
