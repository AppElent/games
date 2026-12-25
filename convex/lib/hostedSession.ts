import {
	type AuthPolicy,
	GAME_SESSION_POLICY,
	type GameType,
	guestsCanHost,
	type JoinMode,
	type SessionGameType,
} from "@arcadeclub/core/games";
import { MAX_TITLE_LENGTH, trimToLength } from "@arcadeclub/core/sessions";
import { type ObjectType, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getOptionalUserId } from "./auth";
import { makeJoinCode, makeShareToken } from "./codes";
import { gameError } from "./errors";
import { insertParticipant, requireGuestProof } from "./gameSession";
import { requireGuestRoomAllowed } from "./guestRooms";

/** What every game's `create` takes besides its own settings. */
export const hostedSessionArgs = {
	title: v.string(),
	displayName: v.string(),
	guestId: v.optional(v.string()),
};

/** What every game's `create` returns: who you are and how others get in. */
export const createdSessionValidator = v.object({
	sessionId: v.id("gameSessions"),
	participantId: v.id("sessionParticipants"),
	joinCode: v.optional(v.string()),
	shareToken: v.optional(v.string()),
});

type HostedArgs = ObjectType<typeof hostedSessionArgs>;

type HostedSession = {
	session: Doc<"gameSessions">;
	participantId: Id<"sessionParticipants">;
};

/** Inserts a session and its host, so a game can do so within its own mutation. */
export async function createHostedSession(
	ctx: MutationCtx,
	args: HostedArgs & {
		gameType: GameType;
		joinMode: JoinMode;
		authPolicy: AuthPolicy;
	},
): Promise<HostedSession> {
	const userId = await getOptionalUserId(ctx);
	if (args.authPolicy === "signedInRequired" && !userId) {
		throw gameError("signInToHost");
	}
	// A guest hosts a solo session (sudoku), or a room of a game that lets
	// guests host, within the guest limits (APP-1285).
	const guestRoomOf =
		args.joinMode !== "solo" && !userId ? args.guestId : undefined;
	if (
		args.joinMode !== "solo" &&
		!userId &&
		!(args.joinMode === "room" && guestsCanHost(args.gameType))
	) {
		throw gameError("signInToHost");
	}
	requireGuestProof(userId, args.guestId);
	if (guestRoomOf !== undefined) {
		await requireGuestRoomAllowed(ctx, guestRoomOf, Date.now());
	}

	let joinCode: string | undefined;
	if (args.joinMode === "room") {
		for (let attempt = 0; attempt < 8; attempt += 1) {
			const candidate = makeJoinCode();
			const existing = await ctx.db
				.query("gameSessions")
				.withIndex("by_joinCode", (q) => q.eq("joinCode", candidate))
				.unique();
			if (!existing) {
				joinCode = candidate;
				break;
			}
		}
		if (!joinCode) {
			throw gameError("joinCodeFailed");
		}
	}

	const shareToken =
		args.joinMode === "challenge" ? makeShareToken() : undefined;
	const sessionId = await ctx.db.insert("gameSessions", {
		gameType: args.gameType,
		status: "lobby",
		joinMode: args.joinMode,
		authPolicy: args.authPolicy,
		title: trimToLength(args.title, MAX_TITLE_LENGTH),
		hostUserId: userId,
		joinCode,
		shareToken,
	});

	const participantId = await insertParticipant(ctx, {
		sessionId,
		userId,
		guestId: args.guestId,
		displayName: args.displayName,
		role: "host",
		seat: "host",
	});

	await ctx.db.patch(sessionId, { hostParticipantId: participantId });
	if (guestRoomOf !== undefined) {
		await ctx.db.insert("guestRooms", {
			guestId: guestRoomOf,
			sessionId,
			opened: true,
		});
	}
	const session = await ctx.db.get(sessionId);
	if (!session) {
		throw gameError("sessionNotFound");
	}
	return { session, participantId };
}

/** Hosts a game under its `GAME_SESSION_POLICY`; a card table picks its join mode. */
export function hostGame(
	ctx: MutationCtx,
	gameType: SessionGameType,
	args: HostedArgs,
	joinMode: JoinMode = GAME_SESSION_POLICY[gameType].joinMode,
) {
	return createHostedSession(ctx, {
		gameType,
		joinMode,
		authPolicy: GAME_SESSION_POLICY[gameType].authPolicy,
		title: args.title,
		displayName: args.displayName,
		guestId: args.guestId,
	});
}

/** A new session as every game's `create` returns it. */
export function createdSession({ session, participantId }: HostedSession) {
	return {
		sessionId: session._id,
		participantId,
		joinCode: session.joinCode,
		shareToken: session.shareToken,
	};
}
