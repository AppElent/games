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

const accountValidator = v.object({
	settings: sudokuInputSettingsValidator,
	revision: v.number(),
});

function accountOf(row: Doc<"sudokuInputSettings">) {
	return { settings: settingsOf(row), revision: row.revision };
}

/** The caller's settings; null for a guest or an account that saved none. */
export const inputSettings = query({
	args: {},
	returns: v.union(v.null(), accountValidator),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const row = await rowOf(ctx, userId);
		return row ? accountOf(row) : null;
	},
});

function tokenOf(row: Doc<"sudokuInputSettings">) {
	return row.token === undefined ? {} : { token: row.token };
}

/**
 * At sign-in: keeps this device's settings, with the claim's `token`, when
 * the account has none yet, and returns the account's settings, which the
 * device then uses, with the token of the claim or change saved last, so a
 * device whose claim answer was lost recognises its own claim (APP-2341).
 * Builds from before that send no token.
 */
export const claimInputSettings = mutation({
	args: {
		settings: sudokuInputSettingsValidator,
		token: v.optional(v.string()),
		expectedSubject: v.string(),
	},
	returns: v.object({
		settings: sudokuInputSettingsValidator,
		revision: v.number(),
		token: v.optional(v.string()),
	}),
	handler: async (ctx, { settings, token, expectedSubject }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		const row = await rowOf(ctx, userId);
		if (row) return { ...accountOf(row), ...tokenOf(row) };
		const now = Date.now();
		await ctx.db.insert("sudokuInputSettings", {
			userId,
			...settings,
			revision: now,
			...(token === undefined ? {} : { token }),
			updatedAt: now,
		});
		return {
			settings,
			revision: now,
			...(token === undefined ? {} : { token }),
		};
	},
});

/**
 * Saves a change made on one of the caller's devices on revision `base`,
 * unless another change was saved since: then the account's settings stand
 * (`applied: false`), with the token of the change saved last, so a device
 * whose answer was lost can tell it was its own. That also keeps a change
 * sent again after its answer was lost from undoing a later one.
 */
export const setInputSettings = mutation({
	args: {
		settings: sudokuInputSettingsValidator,
		base: v.number(),
		token: v.string(),
		expectedSubject: v.string(),
	},
	returns: v.object({
		applied: v.boolean(),
		settings: sudokuInputSettingsValidator,
		revision: v.number(),
		token: v.optional(v.string()),
	}),
	handler: async (ctx, { settings, base, token, expectedSubject }) => {
		const userId = await requireExpectedUserId(ctx, expectedSubject);
		const row = await rowOf(ctx, userId);
		const now = Date.now();
		if (!row) {
			// None saved (or deleted since): nothing to lose.
			await ctx.db.insert("sudokuInputSettings", {
				userId,
				...settings,
				revision: now,
				token,
				updatedAt: now,
			});
			return { applied: true, settings, revision: now, token };
		}
		if (row.revision !== base) {
			return { applied: false, ...accountOf(row), ...tokenOf(row) };
		}
		const revision = row.revision + 1;
		await ctx.db.patch(row._id, {
			...settings,
			revision,
			token,
			updatedAt: now,
		});
		return { applied: true, settings, revision, token };
	},
});
