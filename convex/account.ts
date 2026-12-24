import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import {
	DELETION_BATCH,
	deleteAccountData,
	deleteOwnDataBatch,
} from "./lib/accountDeletion";
import { exportPage } from "./lib/accountExport";
import { requireUserId } from "./lib/auth";

const exportCursor = v.object({
	source: v.number(),
	page: v.union(v.string(), v.null()),
});

/**
 * One page of the signed-in account's data (see `lib/accountExport.ts`).
 * Clients start with a null cursor and repeat with `next` until it is null
 * (`@arcadeclub/core/account-export`).
 */
export const exportMyData = query({
	args: { cursor: v.union(exportCursor, v.null()) },
	returns: v.object({
		tables: v.record(v.string(), v.array(v.any())),
		next: v.union(exportCursor, v.null()),
	}),
	handler: async (ctx, { cursor }) => {
		const userId = await requireUserId(ctx);
		return await exportPage(ctx, userId, cursor);
	},
});

/**
 * Deletes one batch of the signed-in account's data (`deleteOwnDataBatch`).
 * Clients repeat it until `done`, then, when the person deletes the whole
 * AppElent account, the Clerk user; deleting only Arcade Club's data keeps
 * the login. An interrupted run resumes. `expectedSubject` is the account
 * the client means to delete, so an account switch mid-run deletes nothing.
 */
export const deleteMyData = mutation({
	args: { expectedSubject: v.string() },
	returns: v.object({ done: v.boolean() }),
	handler: async (ctx, { expectedSubject }) => ({
		done: await deleteOwnDataBatch(ctx, expectedSubject),
	}),
});

/**
 * The same purge for a Clerk user that no longer exists, from the
 * `user.deleted` webhook (`http.ts`): one batch, then the rest scheduled
 * until `done`. Nobody can play as a deleted user, so an open game does not
 * hold it back. Idempotent: a user with nothing left is done at once.
 */
export const purgeDeletedUser = internalMutation({
	args: { userId: v.string() },
	returns: v.object({ done: v.boolean() }),
	handler: async (ctx, { userId }): Promise<{ done: boolean }> => {
		const done = await deleteAccountData(ctx, userId, DELETION_BATCH, {
			kind: "login",
			now: Date.now(),
		});
		if (!done) {
			await ctx.scheduler.runAfter(0, internal.account.purgeDeletedUser, {
				userId,
			});
		}
		return { done };
	},
});
