import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { isUnguessableGuestId } from "@arcadeclub/core/sessions";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type ReadCtx = QueryCtx | MutationCtx;

/** Whose profile: an account, or a guest by their device id. */
export type ProfileOwner = { userId: string } | { guestId: string };

/**
 * The profile of an account or a guest, or null. A guessable guest id finds
 * nothing, so nobody can read or write another guest's profile by trying ids.
 */
export async function findProfile(
	ctx: ReadCtx,
	owner: ProfileOwner,
): Promise<Doc<"playerProfiles"> | null> {
	if ("userId" in owner) {
		return await ctx.db
			.query("playerProfiles")
			.withIndex("by_user", (q) => q.eq("userId", owner.userId))
			.unique();
	}
	if (!isUnguessableGuestId(owner.guestId)) return null;
	return await ctx.db
		.query("playerProfiles")
		.withIndex("by_guest", (q) => q.eq("guestId", owner.guestId))
		.unique();
}

/** The owner a new seat copies its avatar from, if it has one. */
export function seatOwner(
	userId: string | undefined,
	guestId: string | undefined,
): ProfileOwner | null {
	if (userId) return { userId };
	return guestId ? { guestId } : null;
}

/** What a seat copies from a profile: both fields, absent when unset. */
export function avatarFields(
	profile: Pick<Doc<"playerProfiles">, "avatar" | "hue"> | null,
): { avatar?: AvatarMotif; hue?: PlayerHue } {
	return { avatar: profile?.avatar, hue: profile?.hue };
}
