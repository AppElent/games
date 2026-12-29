/**
 * A signed-in player's Sudoku input settings, kept on the account so they
 * follow the player to every device (APP-2196). Guests keep theirs on the
 * device only. The device side of the sync is `@arcadeclub/core/sudoku-input-sync`.
 */
import type { SudokuInputSettings } from "@arcadeclub/core/sudoku-input";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
	type MutationCtx,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getOptionalUserId, requireExpectedUserId } from "./lib/auth";
import { sudokuInputSettingsValidator } from "./schema";

function rowOf(ctx: QueryCtx | MutationCtx, userId: string) {
	return ctx.db
		.query("sudokuInputSettings")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.unique();
}

function settingsOf(row: Doc<"sudokuInputSettings">): SudokuInputSettings {
	const { tapCycle, cornerLayout, hintsUpTo, showHintLevel } = row;
	return {
		tapCycle: {
			corner: tapCycle.corner,
			center: tapCycle.center,
			color: tapCycle.color,
		},
		cornerLayout,
		hintsUpTo,
		showHintLevel,
	};
}

/** The caller's settings; null for a guest or an account that saved none. */
export const inputSettings = query({
	args: {},
	returns: v.union(v.null(), sudokuInputSettingsValidator),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const row = await rowOf(ctx, userId);
		return row ? settingsOf(row) : null;
	},
});

/**
 * At sign-in: keeps this device's settings when the account has none yet,
 * and returns the account's settings, which the device then uses.
 */
export const claimInputSettings = mutation({
	args: {
		settings: sudokuInputSettingsValidator,
		expectedSubject: v.string(),
	},
	returns: sudokuInputSettingsValidator,
	handler: async (ctx, { settings, expectedSubject }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		const row = await rowOf(ctx, userId);
		if (row) return settingsOf(row);
		await ctx.db.insert("sudokuInputSettings", {
			userId,
			...settings,
			updatedAt: Date.now(),
		});
		return settings;
	},
});

/** Replaces the caller's settings with a change made on one of their devices. */
export const setInputSettings = mutation({
	args: {
		settings: sudokuInputSettingsValidator,
		expectedSubject: v.string(),
	},
	returns: v.null(),
	handler: async (ctx, { settings, expectedSubject }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		const row = await rowOf(ctx, userId);
		const now = Date.now();
		if (row) await ctx.db.patch(row._id, { ...settings, updatedAt: now });
		else
			await ctx.db.insert("sudokuInputSettings", {
				userId,
				...settings,
				updatedAt: now,
			});
		return null;
	},
});
