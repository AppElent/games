import type { GameErrorCode } from "@arcadeclub/core/errors";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { gameError } from "./errors";

type Ctx = MutationCtx | QueryCtx;

export async function getOptionalUserId(ctx: Ctx) {
	const identity = await ctx.auth.getUserIdentity();
	return identity?.subject;
}

export async function requireUserId(ctx: Ctx) {
	const userId = await getOptionalUserId(ctx);
	if (!userId) {
		throw gameError("signInRequired");
	}
	return userId;
}

/**
 * The caller, refused unless they are the account the client meant. A Convex
 * client resends a held mutation under whoever is signed in when it
 * reconnects, so one that hands over device data names its account.
 */
export async function requireExpectedUserId(ctx: Ctx, expectedSubject: string) {
	const userId = await requireUserId(ctx);
	if (userId !== expectedSubject) throw gameError("accountChanged");
	return userId;
}

/** A row this user owns. Someone else's looks exactly like a missing one. */
export function requireOwned<Row extends { ownerUserId?: string }>(
	row: Row | null,
	ownerUserId: string,
	notFound: GameErrorCode,
) {
	if (!row || row.ownerUserId !== ownerUserId) {
		throw gameError(notFound);
	}
	return row;
}
