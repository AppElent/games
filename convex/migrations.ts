/**
 * Backfills the deploy runs after `convex deploy` (docs/standards/convex.md,
 * Migrations): `runAll` starts the series, `status` reports it.
 */
import {
	type MigrationFunctionReference,
	Migrations,
} from "@convex-dev/migrations";
import { components, internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";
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

const series: MigrationFunctionReference[] = [
	internal.migrations.backfillPlayedGames,
	internal.migrations.deleteEndedRoomInvites,
];

export const runAll = migrations.runner(series);

export const status = internalQuery({
	args: {},
	handler: async (ctx) =>
		await migrations.getStatus(ctx, { migrations: series }),
});
