import { guestsCanHost } from "@arcadeclub/core/games";
import {
	type MigrationFunctionReference,
	Migrations,
} from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { guestHostOf, isTracked } from "./lib/guestRooms";
import schema from "./schema";

export const migrations = new Migrations<DataModel, typeof schema>(
	components.migrations,
	{ schema },
);

/**
 * APP-2218: tracks every open room of a guest game whose host seat is a
 * guest's but has no `guestRooms` row, such as a Music Timeline room handed
 * to a guest before guest hosting shipped (APP-1285). Tracked, it counts
 * once toward its guest's one room and the sweep closes it after six idle
 * hours. `opened: false`, so the hourly cap never counts it. Every write path
 * already tracks new guest hosts, so a second run changes nothing. Retire it,
 * with `findUntrackedRoom` in lib/guestRooms.ts, once every deployment's run
 * shows it complete.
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

// Every migration a deploy runs, in order: the deploy runs `runAll`, then
// waits on `status` until each one is complete (`docs/standards/convex.md`
// § Migrations).
const series: MigrationFunctionReference[] = [
	internal.migrations.trackHandedGuestRooms,
];

export const runAll = migrations.runner(series);

export const status = internalQuery({
	args: {},
	handler: (ctx) => migrations.getStatus(ctx, { migrations: series }),
});
