/**
 * Backfills the deploy runs after `convex deploy` (docs/standards/convex.md,
 * Migrations): `runAll` starts the series, `status` reports it.
 */
import { guestsCanHost } from "@arcadeclub/core/games";
import {
	type MigrationFunctionReference,
	Migrations,
} from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";
import { guestHostOf, isTracked } from "./lib/guestRooms";
import { recordPlayedGame } from "./lib/playedGames";
import schema from "./schema";

export const migrations = new Migrations(components.migrations, { schema });

// APP-2153: records every game finished before `finishSession` wrote
// `playedGames`, so recent players stay the same on deploy. Retired with the
// next one by APP-2299, once every deployment's run shows them complete.
export const backfillPlayedGames = migrations.define({
	table: "gameSessions",
	// Each session reads its seats and game state.
	batchSize: 20,
	migrateOne: async (ctx, session) => {
		if (session.status === "completed")
			await recordPlayedGame(ctx, session._id);
	},
});

// APP-2153: deletes invites to rooms that ended before ending a room
// deleted them, so they no longer crowd out open ones. Retired by APP-2299.
export const deleteEndedRoomInvites = migrations.define({
	table: "roomInvites",
	migrateOne: async (ctx, invite) => {
		const session = await ctx.db.get(invite.sessionId);
		if (session?.status !== "lobby" && session?.status !== "active")
			await ctx.db.delete(invite._id);
	},
});

/**
 * APP-2218: tracks every open room of a guest game whose host seat is a
 * guest's but has no `guestRooms` row, such as a Music Timeline room handed
 * to a guest before guest hosting shipped (APP-1285). Tracked, it counts
 * once toward its guest's one room and the sweep closes it after six idle
 * hours. `opened: false`, so the hourly cap never counts it. Every write path
 * already tracks new guest hosts, so a second run changes nothing. Retire it,
 * with `findUntrackedRoom` in lib/guestRooms.ts, once every deployment's run
 * shows it complete (APP-2294).
 */
export const trackHandedGuestRooms = migrations.define({
	table: "gameSessions",
	migrateOne: async (ctx, session) => {
		if (
			!guestsCanHost(session.gameType) ||
			(session.status !== "lobby" && session.status !== "active")
		) {
			return;
		}
		const guestId = await guestHostOf(ctx, session);
		if (guestId === undefined) return;
		if (await isTracked(ctx, guestId, session._id)) return;
		await ctx.db.insert("guestRooms", {
			guestId,
			sessionId: session._id,
			opened: false,
		});
	},
});

const series: MigrationFunctionReference[] = [
	internal.migrations.backfillPlayedGames,
	internal.migrations.deleteEndedRoomInvites,
	internal.migrations.trackHandedGuestRooms,
];

export const runAll = migrations.runner(series);

export const status = internalQuery({
	args: {},
	handler: async (ctx) =>
		await migrations.getStatus(ctx, { migrations: series }),
});
